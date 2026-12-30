/**
 * Escrituras en el navegador que nunca lanzan error.
 * Si el cupo se llena, se liberan copias que se pueden volver a descargar.
 */

type Reclaimer = () => void;
const reclaimers: Reclaimer[] = [];

export function onStorageFull(fn: Reclaimer) {
  reclaimers.push(fn);
}

function trySet(store: Storage, key: string, value: string): boolean {
  try {
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function freeCaches(keep: string) {
  // Copias de propuestas: el original vive en el servidor.
  const proposals = "genera-os-epc-proposals";
  if (keep !== proposals) {
    try {
      const map = JSON.parse(localStorage.getItem(proposals) || "{}") as Record<string, unknown>;
      localStorage.removeItem(proposals);
      if (map.preview) trySet(localStorage, proposals, JSON.stringify({ preview: map.preview }));
    } catch {
      /* sin acceso */
    }
  }
  for (const fn of reclaimers) {
    try {
      fn();
    } catch {
      /* sigue con la siguiente */
    }
  }
}

export function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeGetJson<T>(key: string, fallback: T): T {
  const raw = safeGet(key);
  if (!raw) return fallback;
  try {
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function safeRemove(key: string) {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    /* sin acceso */
  }
}

/** Devuelve false si no cupo ni después de liberar espacio. */
export function safeSet(key: string, value: string, opts?: { reclaim?: boolean }): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (trySet(localStorage, key, value)) return true;
    if (opts?.reclaim === false) return false;
    freeCaches(key);
    return trySet(localStorage, key, value);
  } catch {
    return false;
  }
}

export function sessionGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

export function sessionSet(key: string, value: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return trySet(sessionStorage, key, value);
  } catch {
    return false;
  }
}

export function sessionRemove(key: string) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* sin acceso */
  }
}

/* ---------- Imágenes pesadas en IndexedDB ---------- */

const mediaMemory = new Map<string, string>();
let dbPromise: Promise<IDBDatabase | null> | null = null;

function mediaDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open("genera-media", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("media");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export function mediaCached(key: string): string | undefined {
  return mediaMemory.get(key);
}

export async function mediaPut(key: string, value: string): Promise<boolean> {
  if (mediaMemory.get(key) === value) return true;
  const db = await mediaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction("media", "readwrite");
      tx.objectStore("media").put(value, key);
      tx.oncomplete = () => {
        mediaMemory.set(key, value);
        resolve(true);
      };
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function mediaGet(key: string): Promise<string | undefined> {
  const hit = mediaMemory.get(key);
  if (hit) return hit;
  const db = await mediaDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = db.transaction("media", "readonly").objectStore("media").get(key);
      req.onsuccess = () => {
        const value = typeof req.result === "string" ? req.result : undefined;
        if (value) mediaMemory.set(key, value);
        resolve(value);
      };
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}
