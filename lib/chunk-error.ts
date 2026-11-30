/** ¿El error viene de una versión nueva publicada mientras la pantalla seguía abierta? */
export function isStaleDeployError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  const text = `${e?.name ?? ""} ${e?.message ?? ""}`;
  return /ChunkLoadError|Loading chunk|Loading CSS chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    text
  );
}

const RELOAD_KEY = "genera:stale-reload-at";

/** Recarga una sola vez (cada 30 s como máximo) para tomar la versión nueva. */
export function reloadForNewVersion(): boolean {
  if (typeof window === "undefined") return false;
  const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
  if (Date.now() - last < 30_000) return false;
  sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  window.location.reload();
  return true;
}
