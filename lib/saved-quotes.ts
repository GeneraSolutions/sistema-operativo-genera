import {
  compactClientParty,
  type ClientIdType,
  type ClientParty,
} from "@/lib/client-party";
import type { EnergyBill } from "@/lib/energy-bill";
import type { AddonState } from "@/lib/eng-labor-addons";
import type {
  MountPreference,
  QuoteEquipmentSelection,
  QuoteLineInput,
  QuoteQuantities,
} from "@/lib/quote-engine";
import type { ContractEdits } from "@/lib/contract-edits";
import type { SystemWarranties } from "@/lib/warranties";
import type {
  ParticularTerm,
  PaymentKind,
  ProposalKind,
  ProposalToggles,
} from "@/types/proposal";
import type { AliadoTripId } from "@/lib/aliado-install";
import type { ColombiaTaxConfig } from "@/lib/colombia-tax";
import type { InventoryItem } from "@/types/inventory";
import {
  fillBillPhotos,
  fillBillPhotosFrom,
  hasMissingBillPhotos,
  withoutBillPhotos,
} from "@/lib/quote-media";
import {
  mediaCached,
  mediaGet,
  mediaPut,
  onStorageFull,
  safeGet,
  safeGetJson,
  safeSet,
  sessionGet,
  sessionRemove,
  sessionSet,
} from "@/lib/safe-storage";

export interface SavedQuote {
  id: string;
  name: string;
  savedAt: string;
  /** 2 = guardada completa; al unir copias no se rellenan campos vaciados. */
  rev?: 2;
  /** Identifica un guardado concreto, para reintentarlo sin duplicar. */
  saveId?: string;
  /** Impuestos y prestaciones propios de esta cotización. */
  taxConfig?: ColombiaTaxConfig;
  /** Fichas de los equipos usados, por si otro equipo no los tiene en su catálogo. */
  catalogItems?: InventoryItem[];
  kind?: ProposalKind;
  /** Texto libre del alcance (servicios / instalación / otros). */
  serviceDescription?: string;
  /** Tamaño escrito del kit, por ejemplo «2,5 kW» o «8 kW». */
  kitSizeLabel?: string;
  /** Equipos de un hogar que el kit puede alimentar. */
  kitLoads?: { id: string; label: string; qty: number; watts: number; peakWatts?: number }[];
  clientName: string;
  clientCity: string;
  clientEmail?: string;
  clientPhone?: string;
  clientAddress?: string;
  clientNit?: string;
  clientDv?: string;
  clientIdType?: ClientIdType;
  clientParty?: ClientParty;
  systemKwp: number;
  peakSunHours: number;
  energyTariff: number;
  includeBattery: boolean;
  batteryKwh: number;
  mount: MountPreference;
  softCostPercent: number;
  overheadPercent?: number;
  includeTransport?: boolean;
  transportCostCOP?: number;
  engineeringSaleCOP?: number;
  engineeringCostCOP?: number;
  technicians?: number;
  dailyWageCOP?: number;
  laborSaleCOP?: number;
  laborMarginPercent?: number;
  targetNetProfitCOP?: number;
  clientWithholds?: boolean;
  clientGranContribuyente?: boolean;
  chargeIva: boolean;
  applyLey1715: boolean;
  monthlyConsumption: number;
  executionDays: number;
  validUntilDays?: number;
  issuedAt?: string;
  /** Consecutivo de la propuesta, por ejemplo 2026-001. No se reutiliza ni se cambia. */
  quoteNumber?: string;
  siteImageDataUrl?: string;
  logoHeight?: number;
  advancePercent: number;
  paymentKind?: PaymentKind;
  twoStartPercent?: number;
  threeStartPercent?: number;
  threeEquipmentPercent?: number;
  financedPercent?: number;
  financedMonths?: number;
  financedEaPercent?: number;
  ppaYears?: number;
  ppaPricePerKWhCOP?: number;
  siteLat?: number;
  siteLon?: number;
  equipmentIds: {
    panel?: string;
    inverter?: string;
    battery?: string;
    structure?: string;
    cabling?: string;
    protectionDc?: string;
    protectionAc?: string;
  };
  qty: QuoteQuantities;
  quoteLines?: QuoteLineInput[];
  /** Once true, kWp/panel suggestions no longer overwrite edited quantities. */
  qtyLocked?: boolean;
  savedBy?: string;
  savedByName?: string;
  engAddons?: AddonState[];
  toggles: ProposalToggles;
  warranties?: SystemWarranties;
  particularTerms?: ParticularTerm[];
  contractEdits?: ContractEdits;
  bonusIds?: string[];
  /** Último enlace generado. Cada generación queda fija; guardar no lo reescribe. */
  commercialProposalId?: string;
  energyBill?: EnergyBill;
  channel?: "genera" | "aliado";
  partnerCompanyName?: string;
  partnerLogoDataUrl?: string;
  aliadoTrip?: AliadoTripId;
}

const KEY = "genera.saved-quotes.v1";
const LINES_KEY = "genera.quote-lines.v1";
const DELETED_KEY = "genera.deleted-quote-ids";
const PENDING_KEY = "genera.pending-quotes.v1";
export const ACTIVE_QUOTE_KEY = "genera:active-quote";
export const MAX_QUOTES = 300;
/** Por encima de este tamaño las fotos del recibo pasan a IndexedDB. */
const CACHE_BUDGET = 900_000;

export type DeletedQuoteMark = { id: string; at: string };

function time(value?: string): number {
  const t = Date.parse(value || "");
  return Number.isFinite(t) ? t : 0;
}

function loadDeletedQuoteMarks(): DeletedQuoteMark[] {
  const parsed = safeGetJson<DeletedQuoteMark[]>(DELETED_KEY, []);
  return Array.isArray(parsed)
    ? parsed.filter((row) => row && typeof row.id === "string" && typeof row.at === "string")
    : [];
}

/** Momento del borrado. Una copia más vieja no puede volver a entrar. */
export function quoteDeletedAt(id: string): number | null {
  const mark = loadDeletedQuoteMarks().find((row) => row.id === id);
  if (!mark) return null;
  const at = Date.parse(mark.at);
  return Number.isFinite(at) ? at : null;
}

export function isQuoteSuppressed(quote: { id?: string; savedAt?: string }): boolean {
  if (!quote.id) return false;
  const deletedAt = quoteDeletedAt(quote.id);
  if (deletedAt == null) return false;
  const saved = Date.parse(quote.savedAt || "");
  return !Number.isFinite(saved) || saved <= deletedAt;
}

export function rememberDeletedQuote(id: string, at = new Date().toISOString()): void {
  if (typeof window === "undefined" || !id) return;
  const next = [
    { id, at },
    ...loadDeletedQuoteMarks().filter((row) => row.id !== id),
  ].slice(0, 400);
  safeSet(DELETED_KEY, JSON.stringify(next));
}

function forgetDeletedQuote(id: string): void {
  const marks = loadDeletedQuoteMarks();
  if (!marks.some((row) => row.id === id)) return;
  safeSet(DELETED_KEY, JSON.stringify(marks.filter((row) => row.id !== id)));
}

export function cloneQuoteLines(
  lines: QuoteLineInput[] | undefined | null
): QuoteLineInput[] {
  if (!Array.isArray(lines)) return [];
  return lines.filter(Boolean).map((l) => {
    const qty = Number(l.qty);
    const cost = Number(l.costUnitCOP);
    const margin = Number(l.marginPercent);
    return {
      ...l,
      itemId: String(l.itemId || ""),
      key: String(l.key || ""),
      qty: Number.isFinite(qty) ? qty : 0,
      costUnitCOP: Number.isFinite(cost) ? cost : 0,
      marginPercent: Number.isFinite(margin) ? margin : 0,
      applyIva: Boolean(l.applyIva),
    };
  });
}

/** Copia antigua de líneas por equipo. Solo sirve si la cotización no trae líneas. */
function readLinesMap(): Record<string, QuoteLineInput[]> {
  const parsed = safeGetJson<Record<string, QuoteLineInput[]>>(LINES_KEY, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

export function getStoredQuoteLines(id: string): QuoteLineInput[] | undefined {
  if (typeof window === "undefined" || !id) return undefined;
  const own = loadSavedQuotes().find((q) => q.id === id)?.quoteLines;
  if (Array.isArray(own) && own.length) return cloneQuoteLines(own);
  const stored = readLinesMap()[id];
  if (Array.isArray(stored) && stored.length) return cloneQuoteLines(stored);
  return undefined;
}

/** Las líneas de la propia cotización mandan. Nunca se recalculan desde los kWp. */
export function resolveQuoteLines(q: SavedQuote): QuoteLineInput[] | undefined {
  if (Array.isArray(q.quoteLines) && q.quoteLines.length) {
    return cloneQuoteLines(q.quoteLines);
  }
  if (q.rev === 2) return undefined;
  return getStoredQuoteLines(q.id);
}

export function pinActiveQuote(id: string): void {
  if (!id) return;
  sessionSet(ACTIVE_QUOTE_KEY, id);
}

export function clearActiveQuote(): void {
  sessionRemove(ACTIVE_QUOTE_KEY);
}

export function compactQuote(quote: SavedQuote): SavedQuote {
  const image = quote.siteImageDataUrl || "";
  return {
    ...quote,
    siteImageDataUrl: image.length > 120_000 ? undefined : quote.siteImageDataUrl,
    clientParty: compactClientParty(quote.clientParty),
  };
}

export function pickRicher(newer: SavedQuote, older: SavedQuote): SavedQuote {
  const filled = fillBillPhotosFrom(newer, older);
  if (filled.rev === 2) {
    // Guardada con el formato actual: lo que se vació a propósito queda vacío.
    return {
      ...filled,
      taxConfig: filled.taxConfig ?? older.taxConfig,
      quoteNumber: older.quoteNumber || filled.quoteNumber,
    };
  }
  return {
    ...filled,
    quoteNumber: older.quoteNumber || filled.quoteNumber,
    quoteLines:
      newer.quoteLines?.length ? newer.quoteLines : older.quoteLines,
    qty: newer.quoteLines?.length
      ? newer.qty
      : older.quoteLines?.length
        ? older.qty
        : newer.qty,
    qtyLocked: newer.qtyLocked || older.qtyLocked,
    engAddons: newer.engAddons?.length ? newer.engAddons : older.engAddons,
    warranties: newer.warranties?.items?.length ? newer.warranties : older.warranties,
    particularTerms: newer.particularTerms ?? older.particularTerms,
    contractEdits: newer.contractEdits ?? older.contractEdits,
    kitLoads: newer.kitLoads?.length ? newer.kitLoads : older.kitLoads,
    bonusIds: newer.bonusIds ?? older.bonusIds,
    taxConfig: newer.taxConfig ?? older.taxConfig,
  };
}

/** Gana la versión más reciente. Con la misma fecha manda la del servidor. */
export function mergeQuotes(local: SavedQuote[], remote: SavedQuote[]): SavedQuote[] {
  const byId = new Map<string, SavedQuote>();
  for (const q of [...remote, ...local]) {
    if (!q?.id || isQuoteSuppressed(q)) continue;
    const prev = byId.get(q.id);
    if (!prev) {
      byId.set(q.id, q);
      continue;
    }
    const newer = time(q.savedAt) > time(prev.savedAt) ? q : prev;
    const older = newer === q ? prev : q;
    byId.set(q.id, pickRicher(newer, older));
  }
  const legacy = typeof window === "undefined" ? {} : readLinesMap();
  return [...byId.values()]
    .map((q) => {
      if (q.quoteLines?.length || q.rev === 2) return q;
      const stored = legacy[q.id];
      if (!Array.isArray(stored) || !stored.length) return q;
      return { ...q, quoteLines: cloneQuoteLines(stored), qtyLocked: true };
    })
    .sort((a, b) => time(b.savedAt) - time(a.savedAt))
    .slice(0, MAX_QUOTES);
}

export function isAliadoQuote(q: SavedQuote) {
  return q.channel === "aliado";
}

export function quotesForCotizador(
  quotes: SavedQuote[],
  opts: { aliado: boolean; username?: string; kind?: ProposalKind }
): SavedQuote[] {
  const channel = opts.aliado
    ? quotes.filter(
        (q) =>
          isAliadoQuote(q) &&
          (!opts.username || q.savedBy === opts.username || !q.savedBy)
      )
    : quotes.filter((q) => !isAliadoQuote(q));
  if (opts.kind === "equipos") {
    return channel.filter((q) => q.kind === "equipos");
  }
  if (opts.kind === "servicios") {
    return channel.filter((q) => q.kind === "servicios");
  }
  if (opts.kind === "kits") {
    return channel.filter((q) => q.kind === "kits");
  }
  if (opts.kind === "epc") {
    return channel.filter((q) => !q.kind || q.kind === "epc");
  }
  return channel;
}

export function quoteDeskPath(quote: SavedQuote): string {
  const q = encodeURIComponent(quote.id);
  if (quote.kind === "equipos") return `/cotizador/equipos?quote=${q}`;
  if (quote.kind === "servicios") return `/cotizador/servicios?quote=${q}`;
  if (quote.kind === "kits") return `/cotizador/kits?quote=${q}`;
  return `/cotizador?quote=${q}`;
}

/* Copia completa en memoria. En localStorage puede quedar sin fotos. */
let memory: SavedQuote[] | null = null;
let memoryRaw: string | null = null;

const photoKey = (id: string) => `bill:${id}`;

function readCache(): SavedQuote[] {
  const raw = safeGet(KEY);
  if (memory && raw === memoryRaw) return memory;
  let parsed: unknown = [];
  try {
    parsed = JSON.parse(raw || "[]");
  } catch {
    parsed = [];
  }
  const list = Array.isArray(parsed) ? (parsed as SavedQuote[]).filter((q) => q?.id) : [];
  memory = list.map((q) => fillBillPhotos(q, (id) => mediaCached(photoKey(id))));
  memoryRaw = raw;
  return memory;
}

export function stashBillPhotos(quote: SavedQuote): Promise<boolean> {
  const photos = (quote.energyBill?.photos ?? []).filter((p) => p?.id && p.dataUrl);
  if (!photos.length) return Promise.resolve(true);
  return Promise.all(photos.map((p) => mediaPut(photoKey(p.id), p.dataUrl))).then((r) =>
    r.every(Boolean)
  );
}

export async function restoreBillPhotos(quote: SavedQuote): Promise<SavedQuote> {
  if (!hasMissingBillPhotos(quote)) return quote;
  await Promise.all(
    (quote.energyBill?.photos ?? [])
      .filter((p) => p?.id && !p.dataUrl)
      .map((p) => mediaGet(photoKey(p.id)))
  );
  return fillBillPhotos(quote, (id) => mediaCached(photoKey(id)));
}

function stashed(quote: SavedQuote): boolean {
  return (quote.energyBill?.photos ?? []).every(
    (p) => !p?.dataUrl || (p.id && mediaCached(photoKey(p.id)) === p.dataUrl)
  );
}

function storeRaw(raw: string): boolean {
  if (!safeSet(KEY, raw, { reclaim: false })) return false;
  memoryRaw = raw;
  return true;
}

function writeCache(list: SavedQuote[]): boolean {
  const sorted = [...list].sort((a, b) => time(b.savedAt) - time(a.savedAt)).slice(0, MAX_QUOTES);
  memory = sorted;
  const full = JSON.stringify(sorted);
  if (full.length <= CACHE_BUDGET && storeRaw(full)) return true;

  const slim = sorted.map((q) => (stashed(q) ? withoutBillPhotos(q) : q));
  const pendingStash = sorted.filter((q) => !stashed(q));
  if (pendingStash.length) {
    void Promise.all(pendingStash.map(stashBillPhotos)).then((done) => {
      if (done.some(Boolean) && memory === sorted) {
        storeRaw(JSON.stringify(sorted.map((q) => (stashed(q) ? withoutBillPhotos(q) : q))));
      }
    });
  }
  if (storeRaw(JSON.stringify(slim))) return true;
  // Sin cupo: se conservan las pendientes de subir y las más recientes.
  const pending = loadPendingQuotes();
  const light = slim.map((q) => ({ ...q, siteImageDataUrl: undefined }));
  for (let keep = light.length; keep >= 0; keep = keep > 8 ? Math.floor(keep / 2) : keep - 1) {
    const subset = light.filter((q, i) => i < keep || pending[q.id]);
    if (storeRaw(JSON.stringify(subset))) return true;
    if (keep === 0) break;
  }
  return false;
}

onStorageFull(() => {
  if (typeof window === "undefined") return;
  const list = readCache();
  if (!list.length) return;
  const pending = loadPendingQuotes();
  const light = list
    .filter((q, i) => i < 60 || pending[q.id])
    .map((q) => ({ ...(stashed(q) ? withoutBillPhotos(q) : q), siteImageDataUrl: undefined }));
  storeRaw(JSON.stringify(light));
});

export function loadSavedQuotes(): SavedQuote[] {
  if (typeof window === "undefined") return [];
  return [...readCache()];
}

/** true si la última escritura quedó en el disco de este navegador. */
export function isQuoteCachedOnDisk(quote: SavedQuote): boolean {
  try {
    const parsed = JSON.parse(safeGet(KEY) || "[]") as SavedQuote[];
    return parsed.some((q) => q?.id === quote.id && q.savedAt === quote.savedAt);
  } catch {
    return false;
  }
}

export function saveQuoteSnapshot(quote: SavedQuote): SavedQuote {
  if (quote.id && isQuoteSuppressed(quote)) {
    writeCache(loadSavedQuotes().filter((q) => q.id !== quote.id));
    return quote;
  }
  if (quote.id) forgetDeletedQuote(quote.id);
  const incoming = cloneQuoteLines(quote.quoteLines);
  const lines =
    incoming.length || quote.rev === 2
      ? incoming
      : (getStoredQuoteLines(quote.id) ?? incoming);
  const compact = compactQuote({ ...quote, quoteLines: lines, qtyLocked: true });
  writeCache([compact, ...loadSavedQuotes().filter((q) => q.id !== compact.id)]);
  return compact;
}

/** Une lo que llegó del servidor con la copia local, en una sola escritura. */
export function absorbRemoteQuotes(
  remote: SavedQuote[],
  deleted: DeletedQuoteMark[] = []
): SavedQuote[] {
  if (Array.isArray(deleted) && deleted.length) {
    const marks = new Map(loadDeletedQuoteMarks().map((m) => [m.id, m]));
    for (const mark of deleted) {
      if (!mark?.id || !mark.at) continue;
      const prev = marks.get(mark.id);
      if (!prev || time(mark.at) > time(prev.at)) marks.set(mark.id, mark);
    }
    safeSet(
      DELETED_KEY,
      JSON.stringify([...marks.values()].sort((a, b) => time(b.at) - time(a.at)).slice(0, 400))
    );
  }
  const merged = mergeQuotes(loadSavedQuotes(), Array.isArray(remote) ? remote : []);
  writeCache(merged);
  return merged;
}

/** Reemplaza la copia local por la del servidor, aunque sea más vieja. */
export function replaceCachedQuote(quote: SavedQuote) {
  writeCache([quote, ...loadSavedQuotes().filter((q) => q.id !== quote.id)]);
}

export interface PendingQuote {
  /** Versión del servidor sobre la que se editó. null = cotización nueva. */
  base: string | null;
  savedAt: string;
}

export function loadPendingQuotes(): Record<string, PendingQuote> {
  const parsed = safeGetJson<Record<string, PendingQuote>>(PENDING_KEY, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

export function setPendingQuote(id: string, pending: PendingQuote | null): boolean {
  const all = loadPendingQuotes();
  if (pending) all[id] = pending;
  else if (all[id]) delete all[id];
  else return true;
  return safeSet(PENDING_KEY, JSON.stringify(all));
}

export function deleteSavedQuote(id: string): void {
  rememberDeletedQuote(id);
  setPendingQuote(id, null);
  writeCache(loadSavedQuotes().filter((q) => q.id !== id));
  const all = readLinesMap();
  if (all[id]) {
    delete all[id];
    safeSet(LINES_KEY, JSON.stringify(all));
  }
  sessionRemove(`${LINES_KEY}:${id}`);
  if (sessionGet(ACTIVE_QUOTE_KEY) === id) sessionRemove(ACTIVE_QUOTE_KEY);
}

export function getSavedQuote(id: string): SavedQuote | undefined {
  return loadSavedQuotes().find((q) => q.id === id);
}

export function catalogForQuote(lines: QuoteLineInput[], inventory: InventoryItem[]): InventoryItem[] {
  const ids = new Set(lines.map((l) => l.itemId).filter(Boolean));
  return inventory.filter((i) => ids.has(i.id));
}

/** Completa el catálogo de este equipo con las fichas que trae la cotización. */
export function withQuoteCatalog(inventory: InventoryItem[], extra?: InventoryItem[]): InventoryItem[] {
  if (!extra?.length) return inventory;
  const known = new Set(inventory.map((i) => i.id));
  const missing = extra.filter((i) => i?.id && !known.has(i.id));
  return missing.length ? [...inventory, ...missing] : inventory;
}

export function qtyFromLines(lines: QuoteLineInput[]): QuoteQuantities {
  const n = (key: string) => lines.find((l) => l.key === key)?.qty ?? 0;
  return {
    panels: n("panel"),
    inverters: n("inverter") || n("microinverter"),
    batteries: n("battery"),
    structure: n("structure"),
    cabling: n("cabling"),
    protectionDc: n("protection_dc"),
    protectionAc: n("protection_ac"),
  };
}

export function idsFromSelection(selection: QuoteEquipmentSelection) {
  return {
    panel: selection.panel?.id,
    inverter: selection.inverter?.id,
    battery: selection.battery?.id,
    structure: selection.structure?.id,
    cabling: selection.cabling?.id,
    protectionDc: selection.protectionDc?.id,
    protectionAc: selection.protectionAc?.id,
  };
}
