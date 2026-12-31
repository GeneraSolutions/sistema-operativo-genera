import {
  absorbRemoteQuotes,
  getSavedQuote,
  isQuoteCachedOnDisk,
  loadPendingQuotes,
  replaceCachedQuote,
  restoreBillPhotos,
  saveQuoteSnapshot,
  setPendingQuote,
  type DeletedQuoteMark,
  type SavedQuote,
} from "@/lib/saved-quotes";

export type QuoteSaveResult =
  | { status: "saved"; quote: SavedQuote }
  /** Quedó en este equipo y se sube sola cuando vuelva la conexión. */
  | { status: "pending"; quote: SavedQuote; reason: string }
  | { status: "conflict"; quote: SavedQuote; remote: SavedQuote }
  | { status: "failed"; quote: SavedQuote; reason: string };

async function request(url: string, init?: RequestInit, ms = 25_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { cache: "no-store", ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function post(body: unknown, url = "/api/archivo") {
  return request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

type Upload =
  | { status: "saved"; quote: SavedQuote }
  | { status: "conflict"; remote: SavedQuote }
  | { status: "deleted" }
  | { status: "error"; reason: string };

async function upload(quote: SavedQuote, base: string | null, force = false): Promise<Upload> {
  try {
    const full = await restoreBillPhotos(quote);
    const res = await post({ quote: full, sync: { base, force } });
    const data = (await res.json().catch(() => null)) as { quote?: SavedQuote } | null;
    if (res.ok && data?.quote?.id) return { status: "saved", quote: data.quote };
    if (res.status === 409 && data?.quote?.id) return { status: "conflict", remote: data.quote };
    if (res.status === 410) return { status: "deleted" };
    if (res.status === 401) return { status: "error", reason: "Su sesión venció. Vuelva a iniciar sesión." };
    if (res.status === 403) return { status: "error", reason: "Su usuario no tiene permiso para guardar esta cotización." };
    if (res.status === 413) return { status: "error", reason: "Las fotos de la cotización pesan demasiado." };
    return { status: "error", reason: "El servidor no respondió." };
  } catch {
    return { status: "error", reason: "No hay conexión con el servidor." };
  }
}

/** Guarda en este equipo y en el servidor. Nunca lanza error. */
export async function saveQuoteEverywhere(
  quote: SavedQuote,
  base: string | null,
  opts?: { force?: boolean }
): Promise<QuoteSaveResult> {
  const previous = getSavedQuote(quote.id);
  const pending = loadPendingQuotes()[quote.id];
  // Si hay un guardado anterior sin subir, la base real es la de ese guardado.
  const realBase = pending ? pending.base : base;
  const floor = Math.max(Date.parse(previous?.savedAt || "") || 0, Date.parse(realBase || "") || 0);
  const local = saveQuoteSnapshot({
    ...quote,
    rev: 2,
    saveId: crypto.randomUUID(),
    savedAt: new Date(Math.max(Date.now(), floor + 1)).toISOString(),
  });
  const queued = setPendingQuote(local.id, { base: realBase, savedAt: local.savedAt });
  const onDisk = queued && isQuoteCachedOnDisk(local);

  let result = await upload(local, realBase, opts?.force);
  if (result.status === "error") {
    await new Promise((r) => setTimeout(r, 800));
    result = await upload(local, realBase, opts?.force);
  }
  if (result.status === "saved") {
    settle(local, result.quote);
    return { status: "saved", quote: result.quote };
  }
  if (result.status === "conflict") {
    setPendingQuote(local.id, null);
    replaceCachedQuote(result.remote);
    return { status: "conflict", quote: local, remote: result.remote };
  }
  if (result.status === "deleted") {
    setPendingQuote(local.id, null);
    return { status: "failed", quote: local, reason: "Esta cotización fue eliminada en otro equipo." };
  }
  return onDisk
    ? { status: "pending", quote: local, reason: result.reason }
    : { status: "failed", quote: local, reason: result.reason };
}

function settle(local: SavedQuote, remote: SavedQuote) {
  const pending = loadPendingQuotes()[local.id];
  if (pending && pending.savedAt !== local.savedAt) {
    // Mientras subía se hizo otro guardado: ese parte de esta versión.
    setPendingQuote(local.id, { ...pending, base: remote.savedAt });
    return;
  }
  setPendingQuote(local.id, null);
  replaceCachedQuote(remote);
}

async function flushPending() {
  for (const [id, pending] of Object.entries(loadPendingQuotes())) {
    const local = getSavedQuote(id);
    if (!local) {
      setPendingQuote(id, null);
      continue;
    }
    const result = await upload(local, pending.base);
    if (result.status === "saved") settle(local, result.quote);
    else if (result.status === "deleted") setPendingQuote(id, null);
    else if (result.status === "conflict") {
      // Otro equipo guardó mientras tanto: se conservan las dos.
      const copy: SavedQuote = {
        ...local,
        id: crypto.randomUUID(),
        saveId: crypto.randomUUID(),
        name: `${local.name} (copia sin sincronizar)`,
        commercialProposalId: undefined,
        quoteNumber: undefined,
      };
      const saved = await upload(copy, null);
      if (saved.status === "saved") {
        setPendingQuote(id, null);
        replaceCachedQuote(result.remote);
        replaceCachedQuote(saved.quote);
      }
    } else break;
  }
}

type RemoteList = { quotes?: SavedQuote[]; deletedQuotes?: DeletedQuoteMark[] };

/** Recibe una lista del servidor. Con `uploadLegacy` sube copias antiguas que faltan allí. */
async function reconcileQuotes(data: RemoteList, uploadLegacy: boolean): Promise<SavedQuote[]> {
  const remote = Array.isArray(data.quotes) ? data.quotes : [];
  const merged = absorbRemoteQuotes(remote, data.deletedQuotes ?? []);
  if (!uploadLegacy) return merged;
  const byId = new Map(remote.map((q) => [q.id, q]));
  const pending = loadPendingQuotes();
  // Copias anteriores a este sistema que nunca llegaron al servidor.
  const missing = merged.filter((q) => {
    if (pending[q.id] || q.rev === 2) return false;
    const there = byId.get(q.id);
    return !there || Date.parse(q.savedAt) > Date.parse(there.savedAt);
  });
  for (const quote of missing.slice(0, 10)) {
    try {
      const res = await post({ quotes: [await restoreBillPhotos(quote)] }, "/api/archivo?only=quotes");
      if (!res.ok) break;
    } catch {
      break;
    }
  }
  return merged;
}

let inflight: Promise<SavedQuote[] | null> | null = null;

/** Devuelve la lista al día, o null si no hubo conexión. */
export function syncQuotes(opts?: { uploadLegacy?: boolean }): Promise<SavedQuote[] | null> {
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      await flushPending();
      const res = await request("/api/archivo?only=quotes");
      if (!res.ok) return null;
      const data = (await res.json()) as RemoteList;
      if (!Array.isArray(data.quotes)) return null;
      return await reconcileQuotes(data, Boolean(opts?.uploadLegacy));
    } catch {
      return null;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

/** Versión vigente de una cotización. `online` es false si no se pudo consultar. */
export async function fetchFreshQuote(
  id: string,
  ms = 12_000
): Promise<{ quote: SavedQuote | null; online: boolean }> {
  const local = getSavedQuote(id);
  try {
    if (loadPendingQuotes()[id]) await flushPending();
    const res = await request(`/api/archivo?quote=${encodeURIComponent(id)}`, undefined, ms);
    if (!res.ok) throw new Error(String(res.status));
    const data = (await res.json()) as { quote?: SavedQuote | null };
    if (data.quote?.id) absorbRemoteQuotes([data.quote]);
    const best = getSavedQuote(id) ?? data.quote ?? null;
    return { quote: best ? await restoreBillPhotos(best) : null, online: true };
  } catch {
    return { quote: local ? await restoreBillPhotos(local) : null, online: false };
  }
}
