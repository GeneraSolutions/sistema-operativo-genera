import { loadTaxConfig, taxConfigForQuote } from "@/lib/colombia-tax";
import {
  loadCompras,
  loadGastoProjects,
  loadPagos,
  type CompraGasto,
  type GastoProject,
  type PagoGasto,
} from "@/lib/gastos";
import { resolveQuoteLines, loadSavedQuotes, type SavedQuote } from "@/lib/saved-quotes";

const KEY = "genera.contabilidad.v1";

export type IvaPeriod = "bimestral" | "cuatrimestral";

export interface ContabilidadSettings {
  nitLastTwo: number;
  ivaPeriod: IvaPeriod;
  municipio: string;
  rentaPercent: number;
}

export interface PurchaseTax {
  compraId: string;
  nit: string;
  invoiceNumber: string;
  baseCOP: number;
  ivaCOP: number;
  reteFuenteCOP: number;
  reteIvaCOP: number;
  /** Factura de compra todavía sin pagar. */
  pendingPay?: boolean;
  /** La compra no trae IVA. La base es el total. */
  sinIva?: boolean;
  updatedAt: string;
}

export interface SaleInvoice {
  id: string;
  projectId: string;
  clientName: string;
  nit: string;
  invoiceNumber: string;
  date: string;
  baseCOP: number;
  ivaCOP: number;
  reteFuenteCOP: number;
  reteIcaCOP: number;
  reteIvaCOP: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type CollectionKind = "anticipo" | "cobro";

export interface Collection {
  id: string;
  projectId: string;
  saleId?: string;
  /** Anticipo: entra a caja y todavía no causa IVA. El IVA se causa al facturar. */
  kind?: CollectionKind;
  date: string;
  amountCOP: number;
  ivaCOP: number;
  retencionesCOP: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectBooks {
  projectId: string;
  quoteId?: string;
  /** Valor contratado sin IVA. */
  contractedCOP: number;
  closedAt?: string;
  notes?: string;
  updatedAt: string;
}

export interface PayrollEntry {
  id: string;
  period: string;
  salariosCOP: number;
  seguridadSocialCOP: number;
  prestacionesCOP: number;
  reteFuenteLaboralCOP: number;
  paid: boolean;
  notes?: string;
  updatedAt: string;
}

export interface TaxPayment {
  obligationId: string;
  paidCOP: number;
  paidAt: string;
  notes?: string;
}

export interface ContabilidadBundle {
  settings: ContabilidadSettings;
  purchaseTax: PurchaseTax[];
  sales: SaleInvoice[];
  collections: Collection[];
  books: ProjectBooks[];
  payroll: PayrollEntry[];
  taxPayments: TaxPayment[];
  updatedAt: string;
}

export interface TaxObligation {
  id: string;
  kind: "iva" | "retefuente" | "ica" | "reteica" | "renta" | "nomina" | "exogena";
  label: string;
  period: string;
  dueDate: string;
  estimatedCOP: number;
  paidCOP: number;
  paidAt?: string;
}

export const DEFAULT_SETTINGS: ContabilidadSettings = {
  nitLastTwo: 0,
  ivaPeriod: "bimestral",
  municipio: "Bogotá",
  rentaPercent: 35,
};

export function emptyContabilidad(): ContabilidadBundle {
  return {
    settings: { ...DEFAULT_SETTINGS },
    purchaseTax: [],
    sales: [],
    collections: [],
    books: [],
    payroll: [],
    taxPayments: [],
    updatedAt: "1970-01-01T00:00:00.000Z",
  };
}

function readBundle(): ContabilidadBundle {
  if (typeof window === "undefined") return emptyContabilidad();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return emptyContabilidad();
    return mergeContabilidad(emptyContabilidad(), JSON.parse(raw) as ContabilidadBundle);
  } catch {
    return emptyContabilidad();
  }
}

export function loadContabilidad(): ContabilidadBundle {
  return readBundle();
}

export function saveContabilidad(bundle: ContabilidadBundle): ContabilidadBundle {
  const next = { ...bundle, updatedAt: new Date().toISOString() };
  if (typeof window !== "undefined") {
    localStorage.setItem(KEY, JSON.stringify(next));
  }
  return next;
}

function newer<T extends { id?: string; updatedAt?: string; compraId?: string; obligationId?: string }>(
  local: T[],
  remote: T[],
  key: (row: T) => string
): T[] {
  const map = new Map<string, T>();
  for (const row of [...remote, ...local]) {
    const id = key(row);
    if (!id) continue;
    const prev = map.get(id);
    if (!prev || Date.parse(row.updatedAt || "") >= Date.parse(prev.updatedAt || "")) {
      map.set(id, row);
    }
  }
  return [...map.values()];
}

export function mergeContabilidad(
  local: ContabilidadBundle,
  remote: Partial<ContabilidadBundle> | null | undefined
): ContabilidadBundle {
  if (!remote) return local;
  const localNewer = Date.parse(local.updatedAt || "") >= Date.parse(remote.updatedAt || "");
  return {
    settings: localNewer
      ? { ...DEFAULT_SETTINGS, ...remote.settings, ...local.settings }
      : { ...DEFAULT_SETTINGS, ...local.settings, ...remote.settings },
    purchaseTax: newer(local.purchaseTax || [], remote.purchaseTax || [], (r) => r.compraId),
    sales: newer(local.sales || [], remote.sales || [], (r) => r.id),
    collections: newer(local.collections || [], remote.collections || [], (r) => r.id),
    books: newer(
      (local.books || []).map((b) => ({ ...b, id: b.projectId })),
      (remote.books || []).map((b) => ({ ...b, id: b.projectId })),
      (r) => r.projectId
    ).map(({ id: _id, ...book }) => book),
    payroll: newer(local.payroll || [], remote.payroll || [], (r) => r.id),
    taxPayments: newer(
      (local.taxPayments || []).map((p) => ({ ...p, id: p.obligationId, updatedAt: p.paidAt })),
      (remote.taxPayments || []).map((p) => ({ ...p, id: p.obligationId, updatedAt: p.paidAt })),
      (r) => r.obligationId
    ).map(({ id: _id, updatedAt: _u, ...pay }) => pay),
    updatedAt: localNewer ? local.updatedAt : remote.updatedAt || local.updatedAt,
  };
}

export async function persistContabilidadCloud(bundle: ContabilidadBundle): Promise<void> {
  try {
    await fetch("/api/contabilidad", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bundle),
    });
  } catch {
    /* lo local ya quedó */
  }
}

export interface QuotedSale {
  baseCOP: number;
  ivaCOP: number;
  totalCOP: number;
}

export function splitIvaIncluded(totalCOP: number): { baseCOP: number; ivaCOP: number } {
  const total = Math.max(0, Math.round(totalCOP || 0));
  const baseCOP = Math.round(total / 1.19);
  return { baseCOP, ivaCOP: total - baseCOP };
}

export function quotedSale(quote: SavedQuote): QuotedSale {
  const lines = resolveQuoteLines(quote) ?? quote.quoteLines ?? [];
  let base = 0;
  let iva = 0;
  for (const line of lines) {
    const sale =
      line.clientTotalCOP ??
      Math.round(
        (Number(line.qty) || 0) *
          (Number(line.costUnitCOP) || 0) *
          (1 + (Number(line.marginPercent) || 0) / 100)
      );
    base += sale;
    if (line.applyIva && quote.chargeIva) iva += Math.round(sale * 0.19);
  }
  if (quote.includeTransport) base += Math.round(quote.transportCostCOP || 0);
  base += Math.round(quote.laborSaleCOP || 0);
  base += Math.round(quote.engineeringSaleCOP || 0);
  if (quote.chargeIva) {
    iva += Math.round(((quote.laborSaleCOP || 0) + (quote.engineeringSaleCOP || 0)) * 0.19);
  }
  return { baseCOP: base, ivaCOP: iva, totalCOP: base + iva };
}

export function quotedSaleCOP(quote: SavedQuote): number {
  return quotedSale(quote).baseCOP;
}

export function purchaseSplit(
  compra: CompraGasto,
  tax?: PurchaseTax
): { baseCOP: number; ivaCOP: number; split: boolean } {
  if (tax?.sinIva) {
    return { baseCOP: tax.baseCOP || compra.totalCOP || 0, ivaCOP: 0, split: true };
  }
  if (tax && (tax.baseCOP > 0 || tax.ivaCOP > 0)) {
    const baseCOP = tax.baseCOP || Math.max(0, (compra.totalCOP || 0) - tax.ivaCOP);
    return { baseCOP, ivaCOP: tax.ivaCOP || 0, split: true };
  }
  return { baseCOP: compra.totalCOP || 0, ivaCOP: 0, split: false };
}

export function quoteAdvancePercent(quote: SavedQuote | null): number {
  if (!quote) return 0;
  if (quote.paymentKind === "one_shot") return 100;
  if (quote.paymentKind === "three_shot") {
    return quote.threeStartPercent ?? quote.advancePercent ?? 0;
  }
  return quote.twoStartPercent ?? quote.advancePercent ?? 0;
}

function norm(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchQuote(project: GastoProject, quotes: SavedQuote[]): SavedQuote | null {
  const needles = [project.clientName, project.name].map((v) => norm(v || "")).filter(Boolean);
  if (!needles.length) return null;
  const hits = quotes.filter((q) => {
    const hay = norm(`${q.clientName} ${q.name}`);
    return needles.some((n) => n.length >= 4 && hay.includes(n));
  });
  return hits.sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt))[0] ?? null;
}

export interface ProjectLedger {
  project: GastoProject;
  compras: CompraGasto[];
  pagos: PagoGasto[];
  comprasCOP: number;
  pagosCOP: number;
  costoRealCOP: number;
  costoBaseCOP: number;
  comprasSinPartir: number;
  quote: SavedQuote | null;
  quotedCOP: number;
  quotedIvaCOP: number;
  quotedTotalCOP: number;
  contractedCOP: number;
  contractedTotalCOP: number;
  facturadoCOP: number;
  facturadoBaseCOP: number;
  facturadoIvaCOP: number;
  cobradoCOP: number;
  anticiposCOP: number;
  anticipoEsperadoCOP: number;
  anticipoPorFacturarCOP: number;
  utilidadCOP: number;
  ivaDescontableCOP: number;
  ivaNetoCOP: number;
  reteFuenteCOP: number;
  reteIcaCOP: number;
  reteIvaCOP: number;
  retePracticadaCOP: number;
  icaCOP: number;
  rentaCOP: number;
  apartarCOP: number;
  books: ProjectBooks | null;
}

export function projectLedgers(bundle: ContabilidadBundle): ProjectLedger[] {
  const projects = loadGastoProjects();
  const compras = loadCompras();
  const pagos = loadPagos();
  const quotes = loadSavedQuotes();
  return projects.map((project) => {
    const projectCompras = compras.filter((c) => c.projectId === project.id);
    const projectPagos = pagos.filter((p) => p.projectId === project.id);
    const comprasCOP = projectCompras.reduce((s, c) => s + (c.totalCOP || 0), 0);
    const pagosCOP = projectPagos.reduce((s, p) => s + (p.amountCOP || 0), 0);
    let costoBaseCOP = pagosCOP;
    let ivaDescontableCOP = 0;
    let comprasSinPartir = 0;
    let retePracticadaCOP = 0;
    for (const compra of projectCompras) {
      const tax = bundle.purchaseTax.find((row) => row.compraId === compra.id);
      const split = purchaseSplit(compra, tax);
      costoBaseCOP += split.baseCOP;
      ivaDescontableCOP += split.ivaCOP;
      if (!split.split) comprasSinPartir += 1;
      retePracticadaCOP += (tax?.reteFuenteCOP || 0) + (tax?.reteIvaCOP || 0);
    }
    const books = bundle.books.find((b) => b.projectId === project.id) ?? null;
    const quote =
      (books?.quoteId ? quotes.find((q) => q.id === books.quoteId) : null) ||
      matchQuote(project, quotes);
    const quoted = quote ? quotedSale(quote) : { baseCOP: 0, ivaCOP: 0, totalCOP: 0 };
    const contractedCOP = books?.contractedCOP || quoted.baseCOP;
    const contractedIvaCOP =
      quoted.baseCOP > 0
        ? Math.round(contractedCOP * (quoted.ivaCOP / quoted.baseCOP))
        : quote?.chargeIva
          ? Math.round(contractedCOP * 0.19)
          : 0;
    const contractedTotalCOP = contractedCOP + contractedIvaCOP;
    const sales = bundle.sales.filter((s) => s.projectId === project.id);
    const facturadoBaseCOP = sales.reduce((s, row) => s + row.baseCOP, 0);
    const facturadoIvaCOP = sales.reduce((s, row) => s + row.ivaCOP, 0);
    const facturadoCOP = facturadoBaseCOP + facturadoIvaCOP;
    const collections = bundle.collections.filter((c) => c.projectId === project.id);
    const cobradoCOP = collections.reduce((s, row) => s + row.amountCOP, 0);
    const anticiposCOP = collections
      .filter((row) => row.kind === "anticipo")
      .reduce((s, row) => s + row.amountCOP, 0);
    const anticipoEsperadoCOP = Math.round(
      contractedTotalCOP * (quoteAdvancePercent(quote) / 100)
    );
    const anticipoPorFacturarCOP = Math.max(0, anticiposCOP - facturadoCOP);
    const ventaBaseCOP = facturadoBaseCOP || contractedCOP;
    const utilidadCOP = ventaBaseCOP - costoBaseCOP;
    const tax = typeof window === "undefined" ? null : taxConfigForQuote(quote);
    const icaRate =
      (((tax?.icaComercioPerMil ?? 4.14) + (tax?.icaServiciosPerMil ?? 9.66)) / 2) /
      1000;
    const reteFuenteCOP = sales.reduce((s, row) => s + row.reteFuenteCOP, 0);
    const reteIcaCOP = sales.reduce((s, row) => s + row.reteIcaCOP, 0);
    const reteIvaCOP = sales.reduce((s, row) => s + row.reteIvaCOP, 0);
    const ivaNetoCOP = facturadoIvaCOP - ivaDescontableCOP - reteIvaCOP;
    const icaCOP = Math.max(0, Math.round(ventaBaseCOP * icaRate) - reteIcaCOP);
    const rentaCOP =
      utilidadCOP > 0
        ? Math.round(utilidadCOP * ((bundle.settings.rentaPercent || 35) / 100))
        : 0;
    const apartarCOP =
      Math.max(0, ivaNetoCOP) + retePracticadaCOP + icaCOP + rentaCOP;
    return {
      project,
      compras: projectCompras,
      pagos: projectPagos,
      comprasCOP,
      pagosCOP,
      costoRealCOP: costoBaseCOP,
      costoBaseCOP,
      comprasSinPartir,
      quote,
      quotedCOP: quoted.baseCOP,
      quotedIvaCOP: quoted.ivaCOP,
      quotedTotalCOP: quoted.totalCOP,
      contractedCOP,
      contractedTotalCOP,
      facturadoCOP,
      facturadoBaseCOP,
      facturadoIvaCOP,
      cobradoCOP,
      anticiposCOP,
      anticipoEsperadoCOP,
      anticipoPorFacturarCOP,
      utilidadCOP,
      ivaDescontableCOP,
      ivaNetoCOP,
      reteFuenteCOP,
      reteIcaCOP,
      reteIvaCOP,
      retePracticadaCOP,
      icaCOP,
      rentaCOP,
      apartarCOP,
      books,
    };
  });
}

function iso(year: number, month: number, day: number) {
  const last = new Date(year, month, 0).getDate();
  const d = Math.min(day, last);
  return `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function dueDay(nitLastTwo: number) {
  return 9 + (Math.abs(nitLastTwo) % 10);
}

export function taxObligations(
  bundle: ContabilidadBundle,
  year: number
): TaxObligation[] {
  const tax = typeof window === "undefined" ? null : loadTaxConfig();
  const day = dueDay(bundle.settings.nitLastTwo);
  const paid = new Map(bundle.taxPayments.map((p) => [p.obligationId, p]));
  const rows: TaxObligation[] = [];

  const push = (
    kind: TaxObligation["kind"],
    label: string,
    period: string,
    dueDate: string,
    estimatedCOP: number
  ) => {
    const id = `${kind}-${period}`;
    const payment = paid.get(id);
    rows.push({
      id,
      kind,
      label,
      period,
      dueDate,
      estimatedCOP: Math.max(0, Math.round(estimatedCOP)),
      paidCOP: payment?.paidCOP || 0,
      paidAt: payment?.paidAt,
    });
  };

  const salesIn = (from: string, to: string) =>
    bundle.sales.filter((s) => s.date >= from && s.date <= to);
  const purchasesIn = (from: string, to: string) => {
    const compras = loadCompras().filter((c) => c.date >= from && c.date <= to);
    return compras.map((c) => {
      const taxRow = bundle.purchaseTax.find((t) => t.compraId === c.id);
      const split = purchaseSplit(c, taxRow);
      return {
        iva: split.ivaCOP,
        reteFuente: taxRow?.reteFuenteCOP ?? 0,
        base: split.baseCOP,
      };
    });
  };

  for (let month = 1; month <= 12; month++) {
    const from = iso(year, month, 1);
    const to = iso(year, month, 31);
    const sales = salesIn(from, to);
    const buys = purchasesIn(from, to);
    const rete =
      sales.reduce((s, row) => s + row.reteFuenteCOP, 0) +
      buys.reduce((s, row) => s + row.reteFuente, 0) +
      bundle.payroll
        .filter((p) => p.period === `${year}-${String(month).padStart(2, "0")}`)
        .reduce((s, p) => s + p.reteFuenteLaboralCOP, 0);
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    push(
      "retefuente",
      "Retención en la fuente",
      `${year}-${String(month).padStart(2, "0")}`,
      iso(nextYear, nextMonth, day),
      rete
    );
    const nomina = bundle.payroll.find(
      (p) => p.period === `${year}-${String(month).padStart(2, "0")}`
    );
    push(
      "nomina",
      "Nómina y seguridad social",
      `${year}-${String(month).padStart(2, "0")}`,
      iso(nextYear, nextMonth, 10),
      (nomina?.seguridadSocialCOP || 0) + (nomina?.prestacionesCOP || 0)
    );
  }

  const spans =
    bundle.settings.ivaPeriod === "cuatrimestral"
      ? [
          [1, 4],
          [5, 8],
          [9, 12],
        ]
      : [
          [1, 2],
          [3, 4],
          [5, 6],
          [7, 8],
          [9, 10],
          [11, 12],
        ];
  for (const [start, end] of spans) {
    const from = iso(year, start, 1);
    const to = iso(year, end, 31);
    const generado = salesIn(from, to).reduce((s, row) => s + row.ivaCOP, 0);
    const descontable = purchasesIn(from, to).reduce((s, row) => s + row.iva, 0);
    const reteIva = salesIn(from, to).reduce((s, row) => s + row.reteIvaCOP, 0);
    const dueMonth = end === 12 ? 1 : end + 1;
    const dueYear = end === 12 ? year + 1 : year;
    push(
      "iva",
      "IVA",
      `${year}-${String(start).padStart(2, "0")}_${String(end).padStart(2, "0")}`,
      iso(dueYear, dueMonth, day),
      generado - descontable - reteIva
    );
  }

  const icaComercio = (tax?.icaComercioPerMil ?? 4.14) / 1000;
  const icaServicios = (tax?.icaServiciosPerMil ?? 9.66) / 1000;
  for (const [start, end] of [
    [1, 2],
    [3, 4],
    [5, 6],
    [7, 8],
    [9, 10],
    [11, 12],
  ]) {
    const from = iso(year, start, 1);
    const to = iso(year, end, 31);
    const sales = salesIn(from, to);
    const base = sales.reduce((s, row) => s + row.baseCOP, 0);
    const reteIca = sales.reduce((s, row) => s + row.reteIcaCOP, 0);
    const ica = Math.round(base * ((icaComercio + icaServicios) / 2));
    const dueMonth = end === 12 ? 1 : end + 1;
    const dueYear = end === 12 ? year + 1 : year;
    const period = `${year}-${String(start).padStart(2, "0")}_${String(end).padStart(2, "0")}`;
    push("ica", `ICA ${bundle.settings.municipio}`, period, iso(dueYear, dueMonth, 15), ica - reteIca);
    push("reteica", "ReteICA practicada", period, iso(dueYear, dueMonth, 15), reteIca);
  }

  const yearSales = bundle.sales.filter((s) => s.date.startsWith(String(year)));
  const yearBase = yearSales.reduce((s, row) => s + row.baseCOP, 0);
  const yearCost =
    loadCompras()
      .filter((c) => c.date.startsWith(String(year)))
      .reduce((s, c) => {
        const taxRow = bundle.purchaseTax.find((t) => t.compraId === c.id);
        return s + purchaseSplit(c, taxRow).baseCOP;
      }, 0) +
    loadPagos()
      .filter((p) => p.date.startsWith(String(year)))
      .reduce((s, p) => s + (p.amountCOP || 0), 0);
  const utilidad = yearBase - yearCost;
  push(
    "renta",
    "Renta y anticipo",
    String(year),
    iso(year + 1, 4, 30),
    utilidad > 0 ? utilidad * ((bundle.settings.rentaPercent || 35) / 100) : 0
  );
  push("exogena", "Información exógena", String(year), iso(year + 1, 5, 30), 0);

  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
