import type { InventoryItem } from "@/types/inventory";

/** Equipo de un hogar que el kit puede tener encendido. */
export interface KitHouseholdLoad {
  id: string;
  label: string;
  qty: number;
  /** Consumo típico por unidad, para estimar horas de batería. */
  watts: number;
  /** Pico al arrancar o al imprimir, para no pasar el inversor. */
  peakWatts?: number;
}

const REFERENCE_KW = 5;
const USABLE_BATTERY = 0.8;
const INVERTER_HEADROOM = 0.8;

/** Uso de referencia: inversor de 5 kW y batería de 5 kW. */
const REFERENCE_LOADS: KitHouseholdLoad[] = [
  { id: "pc", label: "Computadores", qty: 2, watts: 180, peakWatts: 250 },
  { id: "printer", label: "Impresoras", qty: 2, watts: 30, peakWatts: 500 },
  { id: "bulb", label: "Bombillos", qty: 4, watts: 9, peakWatts: 9 },
  { id: "camera", label: "Cámaras de seguridad", qty: 4, watts: 8, peakWatts: 10 },
  { id: "network", label: "Router y grabador", qty: 1, watts: 40, peakWatts: 40 },
];

const REDUCE_ORDER = ["printer", "camera", "bulb", "pc", "network"];

export function kitSupplyPower(
  lines: { itemId: string; qty: number }[],
  inventory: InventoryItem[]
): { inverterKw: number; batteryKwh: number } {
  let inverterKw = 0;
  let batteryKwh = 0;
  for (const line of lines) {
    if (!line.itemId || line.qty <= 0) continue;
    const item = inventory.find((row) => row.id === line.itemId);
    if (!item) continue;
    const kw = kwOf(item);
    if (kw <= 0) continue;
    if (item.category === "inverter" || item.category === "microinverter") {
      inverterKw += kw * line.qty;
    }
    if (item.category === "battery") batteryKwh += kw * line.qty;
  }
  return {
    inverterKw: roundKw(inverterKw),
    batteryKwh: roundKw(batteryKwh),
  };
}

export function suggestHouseholdLoads(
  inverterKw: number,
  batteryKwh: number
): KitHouseholdLoad[] {
  const powerScale = inverterKw > 0 ? inverterKw / REFERENCE_KW : 0;
  const energyScale = batteryKwh > 0 ? batteryKwh / REFERENCE_KW : 0;
  const scale =
    powerScale > 0 && energyScale > 0
      ? Math.min(powerScale, energyScale)
      : powerScale || energyScale || 1;
  let loads = REFERENCE_LOADS.map((row) => ({
    ...row,
    qty: Math.max(0, Math.round(row.qty * scale)),
  }));
  if (scale >= 0.5) {
    loads = loads.map((row) =>
      row.id === "network" ? { ...row, qty: Math.max(1, row.qty) } : row
    );
  }
  loads = clampPeak(loads, inverterKw);
  return loads.filter((row) => row.qty > 0);
}

export function backupHours(loads: KitHouseholdLoad[], batteryKwh: number): number {
  const watts = loads.reduce((sum, row) => sum + Math.max(0, row.qty) * row.watts, 0);
  if (watts <= 0 || batteryKwh <= 0) return 0;
  return (batteryKwh * USABLE_BATTERY) / (watts / 1000);
}

export function householdNote(
  inverterKw: number,
  batteryKwh: number,
  loads: KitHouseholdLoad[]
): string {
  const active = loads.filter((row) => row.qty > 0);
  if (!active.length) return "Agregue los equipos del hogar que este kit puede alimentar.";
  const parts: string[] = [];
  if (inverterKw > 0) parts.push(`${formatKw(inverterKw)} kW de inversor`);
  if (batteryKwh > 0) parts.push(`${formatKw(batteryKwh)} kW de batería`);
  const lead = parts.length
    ? `Con ${parts.join(" y ")}, estos equipos pueden estar encendidos a la vez.`
    : "Estos equipos pueden estar encendidos a la vez.";
  const hours = backupHours(active, batteryKwh);
  const time =
    hours >= 1
      ? ` Sin sol, la batería aguanta cerca de ${Math.round(hours)} horas con las impresoras en reposo.`
      : "";
  const bulbs = active.some((row) => row.id === "bulb")
    ? " Los bombillos de este uso suelen ser entre 2 y 4."
    : "";
  return `${lead}${time}${bulbs} No cuenta nevera, aire ni estufa.`;
}

export interface KitOfferLoad {
  id: string;
  label: string;
  qty: number;
}

export interface KitOffer {
  loads: KitOfferLoad[];
  note: string;
}

/** Lo que ve el cliente en el enlace. Usa la lista guardada o la calcula del inversor y la batería escritos en la cotización. */
export function resolveKitOffer(proposal: {
  kind?: string;
  kitLoads?: KitOfferLoad[];
  kitLoadNote?: string;
  commercialLines?: { title: string; description: string }[];
}): KitOffer | null {
  if (proposal.kind !== "kits") return null;
  const saved = (proposal.kitLoads ?? []).filter((row) => row.qty > 0 && row.label.trim());
  const power = powerFromCommercialLines(proposal.commercialLines ?? []);
  if (saved.length) {
    return {
      loads: saved.map((row) => ({ id: row.id, label: row.label.trim(), qty: row.qty })),
      note:
        proposal.kitLoadNote?.trim() ||
        (power.inverterKw > 0 || power.batteryKwh > 0
          ? householdNote(power.inverterKw, power.batteryKwh, savedAsLoads(saved))
          : ""),
    };
  }
  if (power.inverterKw <= 0 && power.batteryKwh <= 0) return null;
  const loads = suggestHouseholdLoads(power.inverterKw, power.batteryKwh);
  if (!loads.length) return null;
  return {
    loads: loads.map((row) => ({ id: row.id, label: row.label, qty: row.qty })),
    note: householdNote(power.inverterKw, power.batteryKwh, loads),
  };
}

function savedAsLoads(loads: KitOfferLoad[]): KitHouseholdLoad[] {
  return loads.map((row) => {
    const known = REFERENCE_LOADS.find((item) => item.id === row.id);
    return {
      id: row.id,
      label: row.label,
      qty: row.qty,
      watts: known?.watts ?? 50,
      peakWatts: known?.peakWatts ?? 80,
    };
  });
}

function powerFromCommercialLines(lines: { title: string; description: string }[]): {
  inverterKw: number;
  batteryKwh: number;
} {
  let inverterKw = 0;
  let batteryKwh = 0;
  for (const line of lines) {
    const title = line.title.toLocaleLowerCase("es-CO");
    const kw = kwFromDescription(line.description);
    if (kw <= 0) continue;
    if (title.includes("invers")) inverterKw += kw;
    if (title.includes("almacenamiento")) batteryKwh += kw;
  }
  return { inverterKw: roundKw(inverterKw), batteryKwh: roundKw(batteryKwh) };
}

function kwFromDescription(text: string): number {
  return text.split("·").reduce((sum, chunk) => {
    const qtyMatch = chunk.match(/(\d+(?:[.,]\d+)?)\s*×/);
    const qty = qtyMatch ? Number(qtyMatch[1].replace(",", ".")) : 1;
    const kwMatch = chunk.match(/(\d+(?:[.,]\d+)?)\s*k\s*w/i);
    if (!kwMatch) return sum;
    const kw = Number(kwMatch[1].replace(",", "."));
    if (!Number.isFinite(kw) || kw <= 0 || kw > 100) return sum;
    const count = Number.isFinite(qty) && qty > 0 ? qty : 1;
    return sum + kw * count;
  }, 0);
}

export function householdSentence(loads: KitHouseholdLoad[]): string {
  return loads
    .filter((row) => row.qty > 0 && row.label.trim())
    .map((row) => `${row.qty} ${row.label.toLocaleLowerCase("es-CO")}`)
    .join(", ");
}

function kwOf(item: InventoryItem): number {
  if (item.category === "panel") return 0;
  if (item.capacity && item.capacity > 0 && item.capacity <= 100) return item.capacity;
  const match = `${item.model} ${item.name}`.match(/(\d+(?:[.,]\d+)?)\s*k\s*w/i);
  if (!match) return 0;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) && value > 0 && value <= 100 ? value : 0;
}

function clampPeak(loads: KitHouseholdLoad[], inverterKw: number): KitHouseholdLoad[] {
  if (inverterKw <= 0) return loads;
  const limit = inverterKw * 1000 * INVERTER_HEADROOM;
  const next = loads.map((row) => ({ ...row }));
  let guard = 40;
  while (guard-- > 0 && peakWatts(next) > limit) {
    const row = firstReducible(next);
    if (!row) break;
    row.qty -= 1;
  }
  return next;
}

function firstReducible(loads: KitHouseholdLoad[]): KitHouseholdLoad | undefined {
  for (const id of REDUCE_ORDER) {
    const row = loads.find((item) => item.id === id && item.qty > 0);
    if (row) return row;
  }
  return loads.find((item) => item.qty > 0);
}

function peakWatts(loads: KitHouseholdLoad[]): number {
  return loads.reduce(
    (sum, row) => sum + Math.max(0, row.qty) * (row.peakWatts ?? row.watts),
    0
  );
}

function roundKw(value: number): number {
  return Math.round(value * 10) / 10;
}

function formatKw(value: number): string {
  return value.toLocaleString("es-CO", { maximumFractionDigits: 1 });
}
