import type { QuoteLineInput } from "@/lib/quote-engine";
import { BUILTIN_CATEGORIES, type InventoryItem } from "@/types/inventory";

type Role = "inverter" | "microinverter" | "battery";

export interface EquipmentSpec {
  id: string;
  role: Role;
  qty: number;
  /** kW por inversor o kWh por batería. 0 si no se conoce. */
  rating: number;
  label: string;
  item: InventoryItem | null;
}

export interface SystemEquipmentSpecs {
  inverters: EquipmentSpec[];
  batteries: EquipmentSpec[];
  inverterCount: number;
  inverterKw: number;
  inverterText: string;
  batteryCount: number;
  batteryKwh: number;
}

const fmt = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
export const formatSpec = (n: number) => fmt.format(n);
const round = (n: number) => Math.round(n * 100) / 100;
const clean = (s?: string) => (s || "").replace(/\s+/g, " ").trim();
const fold = (s?: string) =>
  clean(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function toNum(raw: string) {
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function watts(raw: string) {
  return /^\d{1,2}[.,]\d{3}$/.test(raw) ? Number(raw.replace(/[.,]/, "")) : toNum(raw);
}

const NUM = "(\\d+(?:[.,]\\d+)?)";
const KWH = new RegExp(`${NUM}\\s*-?\\s*k\\s*w\\s*[-/.]?\\s*h(?![a-z])`);
const KW = new RegExp(`${NUM}\\s*-?\\s*k\\s*w(?:atts?)?(?![a-z])`);
const KVA = new RegExp(`${NUM}\\s*-?\\s*kva(?![a-z])`);
const W = /(?:^|[^\d.,a-z])(\d+(?:[.,]\d+)?)\s*-?\s*w(?:atts?|atios)?(?![a-z])/;
const WH = /(?:^|[^\d.,a-z])(\d+(?:[.,]\d+)?)\s*-?\s*wh(?![a-z])/;
/** SUN30K, SUN-12K, GW7.5K, SUN2000-10KTL. */
const K_CODE = new RegExp(`${NUM}\\s*k(?:tl|t)?(?![a-z])`);
const HOYMILES = /(?:^|[^a-z])hm[st]?\s*-?\s*(\d{3,4})(?!\d)/;
const LYNX = /(?:^|[^a-z])lx\s*[a-z]?\s*(\d+(?:[.,]\d+)?)\s*-\s*\d/;

function grab(re: RegExp, text: string) {
  const m = text.match(re);
  return m ? toNum(m[1]) : 0;
}

function grabWatts(re: RegExp, text: string) {
  const m = text.match(re);
  const w = m ? watts(m[1]) : 0;
  return w >= 100 ? w / 1000 : 0;
}

export function parseInverterKw(source?: string): number {
  const t = fold(source);
  if (!t) return 0;
  const kw = grab(KW, t) || grabWatts(W, t) || grab(KVA, t);
  if (kw) return kw;
  const code = grab(K_CODE, t);
  if (code) return code >= 1000 ? code / 1000 : code;
  const hoy = grab(HOYMILES, t);
  return hoy ? hoy / 1000 : 0;
}

export function parseBatteryKwh(source?: string): number {
  const t = fold(source);
  if (!t) return 0;
  const kwh = grab(KWH, t) || grab(KW, t) || grabWatts(WH, t);
  if (kwh) return kwh;
  const ah = grab(new RegExp(`${NUM}\\s*ah(?![a-z])`), t);
  const v = grab(new RegExp(`${NUM}\\s*v(?:dc)?(?![a-z])`), t);
  if (ah && v) return round((ah * v) / 1000);
  return grab(LYNX, t);
}

/** Potencia (kW) o capacidad (kWh) de una unidad: ficha del inventario o, si falta, el nombre. */
export function equipmentRating(role: Role, item?: InventoryItem | null, label?: string): number {
  const cap = Number(item?.capacity);
  if (Number.isFinite(cap) && cap > 0) {
    const inWatts = role === "microinverter" ? cap >= 100 : cap >= 1000;
    return inWatts ? cap / 1000 : cap;
  }
  const parse = role === "battery" ? parseBatteryKwh : parseInverterKw;
  for (const text of [item?.model, item?.name, label]) {
    const value = parse(text);
    if (value) return value;
  }
  // En notas solo cuentan unidades explícitas.
  const notes = fold(item?.notes);
  return role === "battery" ? grab(KWH, notes) || grab(KW, notes) : grab(KW, notes);
}

const ACCESSORY =
  /(?:^|[^a-z])(bcu|bms|bmu|pdu|rack|gabinete|cable|cables|conector|conectores|soporte|accesorio|accesorios|ecu|dtu|cap|cts|mc4|terminal|dongle|logger|stick|medidor|meter|comunicacion|gateway|breaker|fusible)(?![a-z])/;

const BUILTIN = new Set<string>(BUILTIN_CATEGORIES.map((c) => c.id));

function roleFromWords(text: string): Role | null {
  const t = fold(text).replace(/_/g, " ");
  if (/micro\s*-?\s*inver/.test(t)) return "microinverter";
  if (/inver(sor|ter)/.test(t)) return "inverter";
  if (/bater|batter/.test(t)) return "battery";
  return null;
}

function roleOf(line: QuoteLineInput, item?: InventoryItem): Role | null {
  if (item) {
    const cat = String(item.category || "");
    if (cat === "inverter" || cat === "microinverter" || cat === "battery") return cat;
    return BUILTIN.has(cat) ? null : roleFromWords(cat);
  }
  const key = line.key || "";
  if (key === "inverter" || key === "microinverter" || key === "battery") return key;
  const id = line.itemId || "";
  if (/^(inve|inverter)-/.test(id)) return "inverter";
  if (/^(micr|microinverter)-/.test(id)) return "microinverter";
  if (/^(batt|battery)-/.test(id)) return "battery";
  const custom = id.match(/^(.+)-\d{10,}$/);
  if (custom) return BUILTIN.has(custom[1]) ? null : roleFromWords(custom[1]);
  if (BUILTIN.has(key) || /^[a-z_]{4}-/.test(id)) return null;
  return roleFromWords(line.label || "");
}

function labelOf(role: Role, item: InventoryItem | undefined, line: QuoteLineInput) {
  if (!item) return clean(line.label) || (role === "battery" ? "Batería" : "Inversor");
  const model = clean(item.model || item.name);
  const brand = clean(item.brand);
  if (role !== "battery" || !brand) return model || brand;
  return `${brand} · ${model}`;
}

function inverterPhrase(qty: number, rating: number, role: Role) {
  const base = role === "microinverter" ? "microinversor" : "inversor";
  const noun = qty === 1 ? base : `${base}es`;
  return rating > 0 ? `${qty} ${noun} de ${formatSpec(rating)} kW` : `${qty} ${noun}`;
}

function relevant(rows: EquipmentSpec[]): EquipmentSpec[] {
  return rows.filter(
    (r) => r.rating > 0 || !ACCESSORY.test(fold(`${r.label} ${r.item?.name || ""}`))
  );
}

export function systemEquipmentSpecs(
  lines: QuoteLineInput[],
  inventory: InventoryItem[]
): SystemEquipmentSpecs {
  const byId = new Map(inventory.map((i) => [i.id, i]));
  const merged = new Map<string, EquipmentSpec>();
  for (const line of lines) {
    const qty = Number(line.qty);
    if (!(qty > 0)) continue;
    const item = byId.get(line.itemId);
    const role = roleOf(line, item);
    if (!role) continue;
    const id = line.itemId || line.key;
    const prev = merged.get(id);
    if (prev) {
      prev.qty += qty;
      continue;
    }
    merged.set(id, {
      id,
      role,
      qty,
      rating: equipmentRating(role, item, line.label),
      label: labelOf(role, item, line),
      item: item ?? null,
    });
  }
  const rows = relevant([...merged.values()]);
  const inverters = rows.filter((r) => r.role !== "battery");
  const allBatteries = rows.filter((r) => r.role === "battery");
  const rated = allBatteries.filter((r) => r.rating > 0);
  // Un ítem sin capacidad junto a baterías conocidas suele ser un accesorio.
  const batteries = rated.length ? rated : allBatteries;

  const groups = new Map<string, { qty: number; rating: number; role: Role }>();
  for (const r of inverters) {
    const k = `${r.role}:${r.rating}`;
    const g = groups.get(k);
    if (g) g.qty += r.qty;
    else groups.set(k, { qty: r.qty, rating: r.rating, role: r.role });
  }
  const sum = (list: EquipmentSpec[], f: (r: EquipmentSpec) => number) =>
    round(list.reduce((acc, r) => acc + f(r), 0));

  return {
    inverters,
    batteries,
    inverterCount: sum(inverters, (r) => r.qty),
    inverterKw: sum(inverters, (r) => r.qty * r.rating),
    inverterText: inverters.length
      ? [...groups.values()].map((g) => inverterPhrase(g.qty, g.rating, g.role)).join(" + ")
      : "No incluido",
    batteryCount: sum(batteries, (r) => r.qty),
    batteryKwh: sum(batteries, (r) => r.qty * r.rating),
  };
}

/** Líneas de la familia de baterías, incluidos sus accesorios. */
export function isBatteryLine(line: QuoteLineInput, inventory: InventoryItem[]): boolean {
  return roleOf(line, inventory.find((i) => i.id === line.itemId)) === "battery";
}
