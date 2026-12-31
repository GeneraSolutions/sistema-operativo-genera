import { persistDelete, persistGet, persistGetStrict, persistSet } from "@/lib/persist";
import type { SavedQuote } from "@/lib/saved-quotes";
import { mergeQuotes, pickRicher } from "@/lib/saved-quotes";
import { cleanContractEdits } from "@/lib/contract-edits";
import {
  assignMissingQuoteNumbers,
  parseQuoteNumber,
  type QuoteSeq,
} from "@/lib/quote-number";
import type { SavedVisit } from "@/lib/saved-visits";
import { mergeVisits } from "@/lib/saved-visits";
import type { ObraJob } from "@/lib/obra";
import { mergeObras } from "@/lib/obra";
import type { CommercialLead } from "@/lib/pipeline";
import { mergeLeads } from "@/lib/pipeline";
import type { PlantProfile, SavedReport } from "@/lib/technical-reports";
import { mergePlants, mergeReports } from "@/lib/technical-reports";
import {
  mergeSizingDoctrine,
  type SizingDoctrine,
} from "@/lib/sizing-doctrine";
import {
  mergeGastoBundle,
  type GastoBundle,
} from "@/lib/gastos";
import {
  emptySolarwinBundle,
  mergeSolarwinBundle,
  type SolarwinBundle,
} from "@/lib/solarwin";

const QUOTES_KEY = "genera:archivo-quotes";
const QUOTE_SEQ_KEY = "genera:archivo-quote-seq";
const PROPOSAL_NUMBERS_KEY = "genera:proposal-quote-numbers";
const DELETED_QUOTES_KEY = "genera:archivo-quote-deleted";
const VISITS_KEY = "genera:archivo-visits";
const QUOTE_IDS_KEY = "genera:archivo-quote-ids";
const VISIT_IDS_KEY = "genera:archivo-visit-ids";
const REPORT_IDS_KEY = "genera:archivo-report-ids";
const REPORTS_KEY = "genera:archivo-reports";
const PLANTS_KEY = "genera:archivo-plants";
const OBRAS_KEY = "genera:archivo-obras";
const LEADS_KEY = "genera:archivo-leads";
const DOCTRINE_KEY = "genera:archivo-sizing-doctrine";
const GASTOS_KEY = "genera:archivo-gastos";
const SOLARWIN_KEY = "genera:archivo-solarwin";

function quoteItemKey(id: string) {
  return `genera:archivo-quote:${id}`;
}

type DeletedQuoteMark = { id: string; at: string };

async function loadDeletedQuoteMarks(): Promise<DeletedQuoteMark[]> {
  const stored = await persistGetStrict<DeletedQuoteMark[]>(DELETED_QUOTES_KEY);
  return Array.isArray(stored)
    ? stored.filter((row) => row && typeof row.id === "string" && typeof row.at === "string")
    : [];
}

function deletedAtOf(marks: DeletedQuoteMark[], id: string): number | null {
  const mark = marks.find((row) => row.id === id);
  if (!mark) return null;
  const at = Date.parse(mark.at);
  return Number.isFinite(at) ? at : null;
}

/** Una copia guardada antes del borrado no puede volver a escribirse. */
function quoteStillDeleted(quote: SavedQuote, marks: DeletedQuoteMark[]): boolean {
  const at = deletedAtOf(marks, quote.id);
  if (at == null) return false;
  const saved = Date.parse(quote.savedAt);
  return !Number.isFinite(saved) || saved <= at;
}

async function rememberDeletedQuoteMark(id: string): Promise<DeletedQuoteMark[]> {
  const at = new Date().toISOString();
  const current = await loadDeletedQuoteMarks();
  const next = [{ id, at }, ...current.filter((row) => row.id !== id)].slice(0, 400);
  await persistSet(DELETED_QUOTES_KEY, next);
  const again = await loadDeletedQuoteMarks();
  if (again.some((row) => row.id === id)) return again;
  const repaired = [{ id, at }, ...again.filter((row) => row.id !== id)].slice(0, 400);
  await persistSet(DELETED_QUOTES_KEY, repaired);
  return repaired;
}

async function forgetDeletedQuoteMark(id: string): Promise<void> {
  const current = await loadDeletedQuoteMarks();
  if (!current.some((row) => row.id === id)) return;
  await persistSet(
    DELETED_QUOTES_KEY,
    current.filter((row) => row.id !== id)
  );
}

function visitItemKey(id: string) {
  return `genera:archivo-visit:${id}`;
}

function reportItemKey(id: string) {
  return `genera:archivo-report:${id}`;
}

function slimQuote(quote: SavedQuote): SavedQuote {
  const image = quote.siteImageDataUrl || "";
  return {
    ...quote,
    siteImageDataUrl: image.length > 120_000 ? undefined : quote.siteImageDataUrl,
  };
}

const MAX_QUOTE_IDS = 300;
const stamp = (value?: string | null) => {
  const t = Date.parse(value || "");
  return Number.isFinite(t) ? t : 0;
};

export async function loadArchivoDeletedQuotes(): Promise<DeletedQuoteMark[]> {
  return loadDeletedQuoteMarks();
}

async function loadQuoteIds(): Promise<string[]> {
  const ids = await persistGetStrict<string[]>(QUOTE_IDS_KEY);
  return Array.isArray(ids) ? ids : [];
}

type ProposalNumberIndex = Record<string, string>;

let quotesCache: { at: number; quotes: SavedQuote[] } | null = null;
const QUOTES_CACHE_MS = 20_000;

function forgetQuotesCache() {
  quotesCache = null;
}

async function readProposalNumberIndex(): Promise<ProposalNumberIndex> {
  const stored = await persistGet<ProposalNumberIndex>(PROPOSAL_NUMBERS_KEY);
  if (!stored || typeof stored !== "object") return {};
  const index: ProposalNumberIndex = {};
  for (const [proposalId, quoteNumber] of Object.entries(stored)) {
    if (proposalId && parseQuoteNumber(quoteNumber)) index[proposalId] = quoteNumber;
  }
  return index;
}

async function rememberProposalNumbers(quotes: SavedQuote[]): Promise<void> {
  try {
    const current = await readProposalNumberIndex();
    let changed = false;
    const next = { ...current };
    for (const quote of quotes) {
      const proposalId = quote.commercialProposalId?.trim();
      const quoteNumber = parseQuoteNumber(quote.quoteNumber) ? quote.quoteNumber : undefined;
      if (!proposalId || !quoteNumber || next[proposalId] === quoteNumber) continue;
      next[proposalId] = quoteNumber;
      changed = true;
    }
    if (changed) await persistSet(PROPOSAL_NUMBERS_KEY, next);
  } catch {
    /* El enlace del cliente sigue abriendo aunque el índice no se pueda guardar. */
  }
}

/** Número de la cotización que originó un enlace, sin reescribir el enlace. */
export async function quoteNumberForProposal(
  proposalId: string,
  quoteId?: string
): Promise<string | undefined> {
  try {
    if (quoteId) {
      const quote = await loadArchivoQuote(quoteId);
      if (parseQuoteNumber(quote?.quoteNumber)) return quote?.quoteNumber;
    }
    const indexed = (await readProposalNumberIndex())[proposalId];
    if (parseQuoteNumber(indexed)) return indexed;
    const quotes = await loadArchivoQuotes();
    const match =
      (quoteId ? quotes.find((quote) => quote.id === quoteId) : undefined) ||
      quotes.find((quote) => quote.commercialProposalId === proposalId);
    return parseQuoteNumber(match?.quoteNumber) ? match?.quoteNumber : undefined;
  } catch {
    return undefined;
  }
}

export async function loadArchivoQuote(id: string): Promise<SavedQuote | null> {
  const marks = await loadDeletedQuoteMarks();
  const found = await persistGetStrict<SavedQuote>(quoteItemKey(id));
  if (found?.id && !quoteStillDeleted(found, marks) && parseQuoteNumber(found.quoteNumber)) {
    return found;
  }
  const quotes = await loadArchivoQuotes();
  return quotes.find((quote) => quote.id === id) ?? null;
}

async function loadArchivoQuotesRaw(): Promise<SavedQuote[]> {
  const [marks, ids] = await Promise.all([
    loadDeletedQuoteMarks(),
    persistGetStrict<string[]>(QUOTE_IDS_KEY),
  ]);
  if (Array.isArray(ids) && ids.length) {
    const liveIds = ids.filter((id) => deletedAtOf(marks, id) == null);
    const rows = await Promise.all(
      liveIds.map((id) => persistGetStrict<SavedQuote>(quoteItemKey(id)))
    );
    const found = rows.filter((q): q is SavedQuote => {
      if (!q?.id) return false;
      return !quoteStillDeleted(q, marks);
    });
    if (found.length) return mergeQuotes(found, []);
  }
  if (Array.isArray(ids) && ids.length === 0) return [];
  const legacy = await persistGetStrict<SavedQuote[]>(QUOTES_KEY);
  return Array.isArray(legacy)
    ? legacy.filter((q) => q?.id && !quoteStillDeleted(q, marks))
    : [];
}

async function loadQuoteSeq(): Promise<QuoteSeq> {
  const stored = await persistGetStrict<QuoteSeq>(QUOTE_SEQ_KEY);
  if (!stored || typeof stored !== "object") return {};
  const seq: QuoteSeq = {};
  for (const [year, value] of Object.entries(stored)) {
    const n = Number(value);
    if (/^\d{4}$/.test(year) && Number.isInteger(n) && n > 0) seq[year] = n;
  }
  return seq;
}

let quoteNumberChain: Promise<unknown> = Promise.resolve();

function withQuoteNumberLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = quoteNumberChain.then(fn, fn);
  quoteNumberChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Asigna número a las cotizaciones que aún no lo tienen. Un número ya dado no cambia. */
async function ensureQuoteNumbersUnlocked(): Promise<SavedQuote[]> {
  const quotes = await loadArchivoQuotesRaw();
  const seq = await loadQuoteSeq();
  const filled = assignMissingQuoteNumbers(quotes, seq);
  for (const quote of filled.changed) {
    await persistSet(quoteItemKey(quote.id), slimQuote(quote));
  }
  const seqChanged =
    filled.changed.length > 0 ||
    Object.keys(filled.seq).some((year) => filled.seq[year] !== seq[year]);
  if (seqChanged) await persistSet(QUOTE_SEQ_KEY, filled.seq);
  await rememberProposalNumbers(filled.quotes);
  return filled.quotes;
}

export async function loadArchivoQuotes(): Promise<SavedQuote[]> {
  if (quotesCache && Date.now() - quotesCache.at < QUOTES_CACHE_MS) return quotesCache.quotes;
  return withQuoteNumberLock(async () => {
    if (quotesCache && Date.now() - quotesCache.at < QUOTES_CACHE_MS) return quotesCache.quotes;
    const quotes = await ensureQuoteNumbersUnlocked();
    quotesCache = { at: Date.now(), quotes };
    return quotes;
  });
}

async function rememberQuoteIds(add: string[], marks: DeletedQuoteMark[]) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const ids = await loadQuoteIds();
    if (add.every((id) => ids.includes(id))) return;
    const fresh = add.filter((id) => deletedAtOf(marks, id) == null);
    const next = [
      ...fresh,
      ...ids.filter((x) => !fresh.includes(x) && deletedAtOf(marks, x) == null),
    ].slice(0, MAX_QUOTE_IDS);
    await persistSet(QUOTE_IDS_KEY, next);
  }
}

export type QuoteWriteResult =
  | { status: "saved"; quote: SavedQuote }
  | { status: "conflict"; quote: SavedQuote }
  | { status: "deleted" };

/**
 * Guarda una cotización. `base` es la versión que el usuario tenía abierta:
 * si otro equipo guardó después, no se pisa.
 */
export async function writeArchivoQuote(
  quote: SavedQuote,
  opts: { base?: string | null; force?: boolean; canWrite?: (current: SavedQuote) => boolean } = {}
): Promise<QuoteWriteResult | { status: "forbidden" }> {
  return withQuoteNumberLock(async () => {
    await ensureQuoteNumbersUnlocked();
    const [marks, current] = await Promise.all([
      loadDeletedQuoteMarks(),
      persistGetStrict<SavedQuote>(quoteItemKey(quote.id)),
    ]);
    if (current?.id && opts.canWrite && !opts.canWrite(current)) return { status: "forbidden" };
    if (quoteStillDeleted(quote, marks)) return { status: "deleted" };

    let next = slimQuote(quote);
    if (current?.id) {
      if (quote.saveId && current.saveId === quote.saveId) {
        await rememberQuoteIds([current.id], marks);
        return { status: "saved", quote: current };
      }
      const checked = opts.base !== undefined;
      if (!opts.force) {
        const stale = checked
          ? stamp(opts.base) !== stamp(current.savedAt)
          : stamp(quote.savedAt) <= stamp(current.savedAt);
        if (stale) return { status: "conflict", quote: current };
      }
      next = pickRicher(next, current);
    }
    if (opts.base !== undefined || opts.force) {
      // La hora del servidor ordena las versiones aunque un reloj esté corrido.
      next = {
        ...next,
        savedAt: new Date(Math.max(Date.now(), stamp(current?.savedAt) + 1)).toISOString(),
      };
    }
    // El número lo pone el servidor. Una copia no hereda el de la original.
    const kept = parseQuoteNumber(current?.quoteNumber)
      ? current?.quoteNumber
      : undefined;
    if (kept) {
      next = { ...next, quoteNumber: kept };
    } else {
      const quotes = await loadArchivoQuotesRaw();
      const seq = await loadQuoteSeq();
      const pending = { ...slimQuote(next), quoteNumber: undefined };
      const filled = assignMissingQuoteNumbers(
        [...quotes.filter((row) => row.id !== pending.id), pending],
        seq
      );
      const numbered = filled.quotes.find((row) => row.id === pending.id);
      next = { ...next, quoteNumber: numbered?.quoteNumber };
      await persistSet(QUOTE_SEQ_KEY, filled.seq);
    }
    let liveMarks = marks;
    if (deletedAtOf(marks, quote.id) != null) {
      await forgetDeletedQuoteMark(quote.id);
      liveMarks = marks.filter((m) => m.id !== quote.id);
    }
    await persistSet(quoteItemKey(next.id), next);
    await rememberQuoteIds([next.id], liveMarks);
    forgetQuotesCache();
    if (next.commercialProposalId && next.quoteNumber) {
      void rememberProposalNumbers([next]);
    }
    return { status: "saved", quote: next };
  });
}

/** Cambia solo las condiciones particulares y los ajustes del contrato. */
export async function patchArchivoQuoteTerms(
  id: string,
  terms: SavedQuote["particularTerms"] | undefined,
  canWrite: (current: SavedQuote) => boolean,
  contractEdits?: SavedQuote["contractEdits"]
): Promise<SavedQuote | null> {
  const current = await loadArchivoQuote(id);
  if (!current || !canWrite(current)) return null;
  const next: SavedQuote = {
    ...current,
    particularTerms: terms ?? current.particularTerms,
    contractEdits:
      contractEdits !== undefined
        ? cleanContractEdits(contractEdits) ?? {}
        : current.contractEdits,
    saveId: undefined,
    savedAt: new Date(Math.max(Date.now(), stamp(current.savedAt) + 1)).toISOString(),
  };
  await persistSet(quoteItemKey(id), next);
  forgetQuotesCache();
  return next;
}

/** Sincronización en lote: nunca reemplaza una versión igual o más nueva. */
export async function upsertArchivoQuotes(
  quotes: SavedQuote[],
  canWrite?: (current: SavedQuote) => boolean
): Promise<void> {
  const marks = await loadDeletedQuoteMarks();
  const candidates = quotes.filter((q) => q?.id && !quoteStillDeleted(q, marks)).map(slimQuote);
  if (!candidates.length) return;
  const written = await Promise.all(
    candidates.map(async (quote) => {
      const current = await persistGetStrict<SavedQuote>(quoteItemKey(quote.id));
      if (current?.id) {
        if (canWrite && !canWrite(current)) return null;
        if (stamp(quote.savedAt) <= stamp(current.savedAt)) return current.id;
        const merged = pickRicher(quote, current);
        await persistSet(quoteItemKey(quote.id), {
          ...merged,
          quoteNumber: current.quoteNumber || merged.quoteNumber,
        });
      } else {
        await persistSet(quoteItemKey(quote.id), { ...quote, quoteNumber: undefined });
      }
      if (deletedAtOf(marks, quote.id) != null) await forgetDeletedQuoteMark(quote.id);
      return quote.id;
    })
  );
  const ids = written.filter((id): id is string => Boolean(id));
  if (ids.length) await rememberQuoteIds(ids, await loadDeletedQuoteMarks());
  if (ids.length) {
    forgetQuotesCache();
    await withQuoteNumberLock(() => ensureQuoteNumbersUnlocked());
  }
}

export async function loadArchivoVisits(): Promise<SavedVisit[]> {
  const ids = await persistGet<string[]>(VISIT_IDS_KEY);
  if (Array.isArray(ids) && ids.length) {
    const rows = await Promise.all(
      ids.map((id) => persistGet<SavedVisit>(visitItemKey(id)))
    );
    const found = rows.filter((v): v is SavedVisit => Boolean(v?.id));
    if (found.length) {
      return mergeVisits(found, []);
    }
  }
  const legacy = await persistGet<SavedVisit[]>(VISITS_KEY);
  return Array.isArray(legacy) ? legacy : [];
}

async function rememberVisitId(id: string) {
  const ids = (await persistGet<string[]>(VISIT_IDS_KEY)) ?? [];
  const next = [id, ...ids.filter((x) => x !== id)].slice(0, 80);
  await persistSet(VISIT_IDS_KEY, next);
}

function slimReport(row: SavedReport): SavedReport {
  const photos = (row.report.photos ?? [])
    .filter((p) => p?.dataUrl && p.dataUrl.length < 160_000)
    .slice(0, 12);
  return { ...row, report: { ...row.report, photos } };
}

export async function loadArchivoReports(): Promise<SavedReport[]> {
  const ids = await persistGet<string[]>(REPORT_IDS_KEY);
  if (Array.isArray(ids) && ids.length) {
    const rows = await Promise.all(
      ids.map((id) => persistGet<SavedReport>(reportItemKey(id)))
    );
    const found = rows.filter((r): r is SavedReport => Boolean(r?.id));
    if (found.length) return mergeReports(found, []);
  }
  const legacy = await persistGet<SavedReport[]>(REPORTS_KEY);
  return Array.isArray(legacy) ? legacy : [];
}

async function rememberReportId(id: string) {
  const ids = (await persistGet<string[]>(REPORT_IDS_KEY)) ?? [];
  const next = [id, ...ids.filter((x) => x !== id)].slice(0, 80);
  await persistSet(REPORT_IDS_KEY, next);
}

export async function upsertArchivoReport(
  report: SavedReport
): Promise<SavedReport[]> {
  const compact = slimReport(report);
  await persistSet(reportItemKey(compact.id), compact);
  await rememberReportId(compact.id);
  return loadArchivoReports();
}

export async function upsertArchivoReports(
  reports: SavedReport[]
): Promise<SavedReport[]> {
  const list = reports.filter((r) => r?.id).map(slimReport);
  if (!list.length) return loadArchivoReports();
  await Promise.all(
    list.map((row) => persistSet(reportItemKey(row.id), row))
  );
  const ids = (await persistGet<string[]>(REPORT_IDS_KEY)) ?? [];
  const next = [
    ...list.map((r) => r.id),
    ...ids.filter((id) => !list.some((r) => r.id === id)),
  ].slice(0, 80);
  await persistSet(REPORT_IDS_KEY, next);
  return loadArchivoReports();
}

export async function removeArchivoReport(id: string): Promise<SavedReport[]> {
  const ids = ((await persistGet<string[]>(REPORT_IDS_KEY)) ?? []).filter(
    (x) => x !== id
  );
  await persistSet(REPORT_IDS_KEY, ids);
  return loadArchivoReports();
}

export async function upsertArchivoVisit(visit: SavedVisit): Promise<SavedVisit[]> {
  await persistSet(visitItemKey(visit.id), visit);
  await rememberVisitId(visit.id);
  return loadArchivoVisits();
}

export async function upsertArchivoVisits(visits: SavedVisit[]): Promise<SavedVisit[]> {
  const list = visits.filter((v) => v?.id);
  if (!list.length) return loadArchivoVisits();
  await Promise.all(list.map((visit) => persistSet(visitItemKey(visit.id), visit)));
  const ids = (await persistGet<string[]>(VISIT_IDS_KEY)) ?? [];
  const next = [
    ...list.map((v) => v.id),
    ...ids.filter((id) => !list.some((v) => v.id === id)),
  ].slice(0, 80);
  await persistSet(VISIT_IDS_KEY, next);
  return loadArchivoVisits();
}

export async function removeArchivoQuote(id: string): Promise<SavedQuote[]> {
  const marks = await rememberDeletedQuoteMark(id);
  const ids = (await loadQuoteIds()).filter(
    (x) => x !== id && deletedAtOf(marks, x) == null
  );
  await persistSet(QUOTE_IDS_KEY, ids);
  await persistDelete(quoteItemKey(id));
  forgetQuotesCache();
  const legacy = await persistGet<SavedQuote[]>(QUOTES_KEY);
  if (Array.isArray(legacy) && legacy.some((q) => q?.id === id)) {
    await persistSet(
      QUOTES_KEY,
      legacy.filter((q) => q?.id && q.id !== id && !quoteStillDeleted(q, marks))
    );
  }
  return loadArchivoQuotes();
}

export async function removeArchivoVisit(id: string): Promise<SavedVisit[]> {
  const ids = ((await persistGet<string[]>(VISIT_IDS_KEY)) ?? []).filter(
    (x) => x !== id
  );
  await persistSet(VISIT_IDS_KEY, ids);
  return loadArchivoVisits();
}

export async function loadArchivoPlants(): Promise<PlantProfile[]> {
  const stored = await persistGet<PlantProfile[]>(PLANTS_KEY);
  return Array.isArray(stored) ? stored.filter((p) => p?.id) : [];
}

export async function upsertArchivoPlants(
  plants: PlantProfile[]
): Promise<PlantProfile[]> {
  const merged = mergePlants(await loadArchivoPlants(), plants);
  await persistSet(PLANTS_KEY, merged);
  return merged;
}

export async function removeArchivoPlant(id: string): Promise<PlantProfile[]> {
  const next = (await loadArchivoPlants()).filter((p) => p.id !== id);
  await persistSet(PLANTS_KEY, next);
  return next;
}

export async function loadArchivoObras(): Promise<ObraJob[]> {
  const stored = await persistGet<ObraJob[]>(OBRAS_KEY);
  return Array.isArray(stored) ? stored.filter((j) => j?.id) : [];
}

export async function upsertArchivoObras(jobs: ObraJob[]): Promise<ObraJob[]> {
  const merged = mergeObras(await loadArchivoObras(), jobs);
  await persistSet(OBRAS_KEY, merged);
  return merged;
}

export async function removeArchivoObra(id: string): Promise<ObraJob[]> {
  const next = (await loadArchivoObras()).filter((j) => j.id !== id);
  await persistSet(OBRAS_KEY, next);
  return next;
}

export async function loadArchivoLeads(): Promise<CommercialLead[]> {
  const stored = await persistGet<CommercialLead[]>(LEADS_KEY);
  return Array.isArray(stored) ? stored.filter((l) => l?.id) : [];
}

export async function upsertArchivoLeads(
  leads: CommercialLead[]
): Promise<CommercialLead[]> {
  const merged = mergeLeads(await loadArchivoLeads(), leads);
  await persistSet(LEADS_KEY, merged);
  return merged;
}

export async function removeArchivoLead(id: string): Promise<CommercialLead[]> {
  const next = (await loadArchivoLeads()).filter((l) => l.id !== id);
  await persistSet(LEADS_KEY, next);
  return next;
}

function asDoctrine(raw: unknown): SizingDoctrine | null {
  if (!raw || typeof raw !== "object") return null;
  const src = raw as { lessons?: unknown; prefs?: unknown; charter?: unknown };
  const lessons = Array.isArray(src.lessons)
    ? src.lessons.filter(
        (row): row is SizingDoctrine["lessons"][number] =>
          Boolean(
            row &&
              typeof row === "object" &&
              typeof (row as { id?: unknown }).id === "string" &&
              typeof (row as { text?: unknown }).text === "string"
          )
      )
    : [];
  return {
    charter: typeof src.charter === "string" ? src.charter.trim().slice(0, 4000) : "",
    lessons: lessons.slice(0, 80),
    prefs:
      src.prefs && typeof src.prefs === "object"
        ? (src.prefs as SizingDoctrine["prefs"])
        : {},
  };
}

export async function loadArchivoSizingDoctrine(): Promise<SizingDoctrine | null> {
  const stored = await persistGet<unknown>(DOCTRINE_KEY);
  return asDoctrine(stored);
}

export async function upsertArchivoSizingDoctrine(
  incoming: SizingDoctrine
): Promise<SizingDoctrine> {
  const current = (await loadArchivoSizingDoctrine()) ?? {
    charter: "",
    lessons: [],
    prefs: {},
  };
  const merged = mergeSizingDoctrine(incoming, current);
  await persistSet(DOCTRINE_KEY, merged);
  return merged;
}

export async function loadArchivoGastos(): Promise<GastoBundle | null> {
  const stored = await persistGet<GastoBundle>(GASTOS_KEY);
  if (!stored || typeof stored !== "object") return null;
  return {
    projects: Array.isArray(stored.projects) ? stored.projects : [],
    compras: Array.isArray(stored.compras) ? stored.compras : [],
    pagos: Array.isArray(stored.pagos) ? stored.pagos : [],
    precios: Array.isArray(stored.precios) ? stored.precios : [],
    subInventario: Array.isArray(stored.subInventario) ? stored.subInventario : [],
    presupuestoDocs: Array.isArray(stored.presupuestoDocs)
      ? stored.presupuestoDocs
      : [],
  };
}

export async function upsertArchivoGastos(
  incoming: GastoBundle
): Promise<GastoBundle> {
  const current = (await loadArchivoGastos()) ?? {
    projects: [],
    compras: [],
    pagos: [],
    precios: [],
    subInventario: [],
    presupuestoDocs: [],
  };
  const merged = mergeGastoBundle(incoming, current);
  // Strip huge invoice data URLs from cloud copy
  const slim: GastoBundle = {
    ...merged,
    compras: merged.compras.map((c) => ({
      ...c,
      invoiceDataUrl:
        c.invoiceDataUrl && c.invoiceDataUrl.length > 80_000
          ? undefined
          : c.invoiceDataUrl,
    })),
  };
  await persistSet(GASTOS_KEY, slim);
  return slim;
}

export async function loadArchivoSolarwin(): Promise<SolarwinBundle | null> {
  const stored = await persistGet<SolarwinBundle>(SOLARWIN_KEY);
  if (!stored || typeof stored !== "object") return null;
  return mergeSolarwinBundle(emptySolarwinBundle(), stored);
}

export async function upsertArchivoSolarwin(
  incoming: SolarwinBundle
): Promise<SolarwinBundle> {
  const current = (await loadArchivoSolarwin()) ?? emptySolarwinBundle();
  const merged = mergeSolarwinBundle(incoming, current);
  await persistSet(SOLARWIN_KEY, merged);
  return merged;
}
