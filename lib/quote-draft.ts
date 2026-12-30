import { withoutBillPhotos } from "@/lib/quote-media";
import {
  safeGet,
  safeGetJson,
  safeRemove,
  safeSet,
  sessionGet,
  sessionRemove,
  sessionSet,
} from "@/lib/safe-storage";
import { stashBillPhotos, type SavedQuote } from "@/lib/saved-quotes";

/**
 * Borradores automáticos del cotizador, uno por cotización. Solo existen
 * mientras hay cambios sin guardar. No reemplazan "Guardar cotización".
 */
const KEY = "genera.cotizador.drafts.v2";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_DRAFTS = 12;
const LEGACY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type QuoteDraftDesk = "epc" | "servicios" | "equipos" | "kits";

const LEGACY_KEYS: [QuoteDraftDesk, string][] = [
  ["epc", "genera.cotizador.draft.v1"],
  ["servicios", "genera.cotizador.servicios.draft.v1"],
  ["equipos", "genera.cotizador.equipos.draft.v1"],
];

export interface QuoteDraft {
  desk: QuoteDraftDesk;
  savedAt: string;
  step: number | null;
  /** Versión guardada sobre la que se empezó a editar. null = cotización nueva. */
  base: string | null;
  quote: SavedQuote;
  extra?: unknown;
}

type DraftMap = Record<string, QuoteDraft>;

function parse(raw: string | null): DraftMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as DraftMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function readAll(): DraftMap {
  const all = { ...parse(safeGet(KEY)) };
  for (const [id, draft] of Object.entries(parse(sessionGet(KEY)))) {
    if (!all[id] || Date.parse(draft.savedAt) > Date.parse(all[id].savedAt)) all[id] = draft;
  }
  for (const [desk, key] of LEGACY_KEYS) {
    const old = safeGetJson<{ savedAt: string; step: number | null; quote: SavedQuote } | null>(
      key,
      null
    );
    if (!old) continue;
    safeRemove(key);
    if (old.quote?.id && !all[old.quote.id] && Date.now() - Date.parse(old.savedAt) < LEGACY_MAX_AGE_MS) {
      all[old.quote.id] = { desk, savedAt: old.savedAt, step: old.step ?? null, base: null, quote: old.quote };
      writeAll(all);
    }
  }
  return all;
}

function writeAll(all: DraftMap): boolean {
  const kept = Object.values(all)
    .filter((d) => d?.quote?.id && Date.now() - Date.parse(d.savedAt) < MAX_AGE_MS)
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))
    .slice(0, MAX_DRAFTS);
  if (!kept.length) {
    safeRemove(KEY);
    sessionRemove(KEY);
    return true;
  }
  const raw = JSON.stringify(Object.fromEntries(kept.map((d) => [d.quote.id, d])));
  if (safeSet(KEY, raw)) {
    sessionRemove(KEY);
    return true;
  }
  // Sin cupo en disco: al menos sobrevive a una recarga de esta pestaña.
  return sessionSet(KEY, raw);
}

function slim(quote: SavedQuote): SavedQuote {
  void stashBillPhotos(quote);
  const light = withoutBillPhotos(quote);
  return {
    ...light,
    siteImageDataUrl: (light.siteImageDataUrl || "").length > 200_000 ? undefined : light.siteImageDataUrl,
    partnerLogoDataUrl:
      (light.partnerLogoDataUrl || "").length > 200_000 ? undefined : light.partnerLogoDataUrl,
    clientParty: light.clientParty ? { ...light.clientParty, photos: [] } : light.clientParty,
  };
}

export function saveQuoteDraft(draft: Omit<QuoteDraft, "savedAt">): boolean {
  if (typeof window === "undefined" || !draft.quote?.id) return false;
  try {
    const all = readAll();
    all[draft.quote.id] = { ...draft, savedAt: new Date().toISOString(), quote: slim(draft.quote) };
    return writeAll(all);
  } catch {
    return false;
  }
}

export function listQuoteDrafts(desk: QuoteDraftDesk): QuoteDraft[] {
  if (typeof window === "undefined") return [];
  return Object.values(readAll())
    .filter((d) => d?.desk === desk && d.quote?.id && Date.now() - Date.parse(d.savedAt) < MAX_AGE_MS)
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
}

export function loadQuoteDraft(id: string): QuoteDraft | null {
  if (typeof window === "undefined" || !id) return null;
  const draft = readAll()[id];
  if (!draft?.quote?.id || Date.now() - Date.parse(draft.savedAt) > MAX_AGE_MS) return null;
  return draft;
}

export function clearQuoteDraft(id: string): void {
  if (typeof window === "undefined" || !id) return;
  const all = readAll();
  if (!all[id]) return;
  delete all[id];
  writeAll(all);
}

/** Huella del contenido, sin datos que cambian solos. */
export function quoteFingerprint(quote: SavedQuote, extra?: unknown): string {
  const {
    savedAt: _s,
    savedBy: _b,
    savedByName: _n,
    channel: _c,
    partnerCompanyName: _p,
    partnerLogoDataUrl: _l,
    equipmentIds: _e,
    catalogItems: _i,
    rev: _r,
    ...rest
  } = quote;
  void [_s, _b, _n, _c, _p, _l, _e, _i, _r];
  return JSON.stringify([rest, extra ?? null], (key, value) =>
    key === "dataUrl" && typeof value === "string" ? (value ? 1 : 0) : value
  );
}
