import { lineFromItem, type QuoteLineInput } from "@/lib/quote-engine";
import type { InventoryItem } from "@/types/inventory";

/** Cotización base: Adriana Ortiz 12kW. Los productos se mantienen; cambian las cantidades. */
export const PLANT_DEFAULT_KWP = 12;
export const PLANT_DEFAULT_BATTERY_KWH = 16;

interface PlantDefaultLine {
  key: string;
  itemId: string;
  qty: number;
  marginPercent: number;
  applyIva: boolean;
  costUnitCOP: number;
  label: string;
}

const PLANT_DEFAULT_LINES: PlantDefaultLine[] = [
  {
    key: "panel",
    itemId: "pane-znshine-solar-650w",
    qty: 24,
    marginPercent: 10,
    applyIva: false,
    costUnitCOP: 400000,
    label: "Znshine solar 650W",
  },
  {
    key: "inverter",
    itemId: "inverter-1796929478702",
    qty: 1,
    marginPercent: 0,
    applyIva: false,
    costUnitCOP: 16520000,
    label: "Deye SUN30K-SG01HP3",
  },
  {
    key: "cabling",
    itemId: "cabl-kibor-6mm",
    qty: 60,
    marginPercent: 35,
    applyIva: true,
    costUnitCOP: 4550,
    label: "Kibor 6mm",
  },
  {
    key: "protection_dc",
    itemId: "prot-yro-20a-500v-2p",
    qty: 3,
    marginPercent: 50,
    applyIva: true,
    costUnitCOP: 36143,
    label: "YRO 20A - 500V - 2P",
  },
  {
    key: "protection_ac",
    itemId: "protection_ac-1796934729401",
    qty: 2,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 120000,
    label: "Voltio 100A - 3P",
  },
  {
    key: "extra-batt-pytes-bcu-1796885975632",
    itemId: "batt-pytes-bcu",
    qty: 1,
    marginPercent: 15,
    applyIva: true,
    costUnitCOP: 3606242,
    label: "Pytes BCU",
  },
  {
    key: "extra-batt-pytes-5kw-hv-1796886018279",
    itemId: "batt-pytes-5kw-hv",
    qty: 5,
    marginPercent: 10,
    applyIva: true,
    costUnitCOP: 3365826,
    label: "Pytes 5kW - HV",
  },
  {
    key: "extra-dps-clamper-600v-40ka-dc-1796886058485",
    itemId: "dps-clamper-600v-40ka-dc",
    qty: 3,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 115000,
    label: "Clamper 600V - 40KA DC",
  },
  {
    key: "extra-stru-solardepot-stack-alto-sin-perforacion-1796886102754",
    itemId: "stru-solardepot-stack-alto-sin-perforacion",
    qty: 26,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 60000,
    label: "Solardepot Stack alto sin perforacion",
  },
  {
    key: "extra-stru-solardepot-stack-bajo-sin-perforacion-1796886171244",
    itemId: "stru-solardepot-stack-bajo-sin-perforacion",
    qty: 26,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 50500,
    label: "Solardepot Stack bajo sin perforacion",
  },
  {
    key: "extra-lszh-centro-coraza-metalica-3-4-gris-1796886279908",
    itemId: "lszh-centro-coraza-metalica-3-4-gris",
    qty: 15,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 11500,
    label: "Centro Coraza metalica 3/4 gris",
  },
  {
    key: "extra-meta-centro-electrostatica-8x4-1796886351503",
    itemId: "meta-centro-electrostatica-8x4",
    qty: 3,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 60000,
    label: "Centro Electrostatica 8X4",
  },
  {
    key: "extra-lszh-centro-coraza-metalica-3-4-gris-1796886387683",
    itemId: "lszh-centro-coraza-metalica-3-4-gris",
    qty: 10,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 10500,
    label: "Centro Coraza metalica 3/4 gris",
  },
  {
    key: "extra-lszh-centro-terminal-3-4-1796886416054",
    itemId: "lszh-centro-terminal-3-4",
    qty: 24,
    marginPercent: 25,
    applyIva: true,
    costUnitCOP: 2800,
    label: "Centro Terminal 3/4",
  },
  {
    key: "extra-mc4-yro-mc4-1796886437221",
    itemId: "mc4-yro-mc4",
    qty: 16,
    marginPercent: 80,
    applyIva: true,
    costUnitCOP: 5000,
    label: "YRO MC4",
  },
  {
    key: "extra-dps-clamper-600v-40ka-dc-1796934783542",
    itemId: "dps-clamper-600v-40ka-dc",
    qty: 3,
    marginPercent: 0,
    applyIva: true,
    costUnitCOP: 115000,
    label: "Clamper 600V - 40KA DC",
  },
  {
    key: "extra-ac_cable-1796935097944-1796935841510",
    itemId: "ac_cable-1796935097944",
    qty: 32,
    marginPercent: 0,
    applyIva: true,
    costUnitCOP: 29999,
    label: "Centelsa #2 7 hilos",
  },
  {
    key: "extra-grou-centelsa-cable-verde-de-tierra-1796936033150",
    itemId: "grou-centelsa-cable-verde-de-tierra",
    qty: 30,
    marginPercent: 20,
    applyIva: true,
    costUnitCOP: 6500,
    label: "Centelsa Cable verde de tierra",
  },
  {
    key: "extra-prot-suntree-12-circuitos-1796936305654",
    itemId: "prot-suntree-12-circuitos",
    qty: 3,
    marginPercent: 0,
    applyIva: true,
    costUnitCOP: 80000,
    label: "Suntree 12 CIRCUITOS",
  },
  {
    key: "extra-medidores_bidireccionales-1796937121029-1796937144077",
    itemId: "medidores_bidireccionales-1796937121029",
    qty: 1,
    marginPercent: 15,
    applyIva: true,
    costUnitCOP: 850000,
    label: "ISKRA Bidireccional trifasico",
  },
];

function scaledQty(baseQty: number, systemKwp: number): number {
  const kwp = Number.isFinite(systemKwp) && systemKwp > 0 ? systemKwp : PLANT_DEFAULT_KWP;
  return Math.max(1, Math.ceil((baseQty * kwp) / PLANT_DEFAULT_KWP - 1e-9));
}

function lineFromTemplate(
  items: InventoryItem[],
  row: PlantDefaultLine,
  systemKwp: number
): QuoteLineInput {
  const qty = scaledQty(row.qty, systemKwp);
  const item = items.find((entry) => entry.id === row.itemId && entry.active !== false);
  if (item) {
    return {
      ...lineFromItem(row.key, item, qty),
      marginPercent: row.marginPercent,
      applyIva: row.applyIva,
      label: row.label,
    };
  }
  return {
    key: row.key,
    itemId: row.itemId,
    qty,
    marginPercent: row.marginPercent,
    applyIva: row.applyIva,
    costUnitCOP: row.costUnitCOP,
    label: row.label,
  };
}

/** Líneas iniciales de planta, tomadas de Adriana Ortiz 12kW. */
export function buildPlantDefaultLines(
  items: InventoryItem[],
  systemKwp: number
): QuoteLineInput[] {
  return PLANT_DEFAULT_LINES.map((row) => lineFromTemplate(items, row, systemKwp));
}

export function isPlantDefaultLine(line: QuoteLineInput): boolean {
  const base = PLANT_DEFAULT_LINES.find((row) => row.key === line.key);
  return Boolean(base && base.itemId === line.itemId);
}

/** Recalcula cantidades de esas mismas líneas cuando cambia el kWp. */
export function scalePlantDefaultQuantities(
  lines: QuoteLineInput[],
  systemKwp: number,
  preserveKeys: string[] = []
): QuoteLineInput[] {
  const preserve = new Set(preserveKeys);
  const byKey = new Map(PLANT_DEFAULT_LINES.map((row) => [row.key, row]));
  return lines.map((line) => {
    if (preserve.has(line.key)) return line;
    const base = byKey.get(line.key);
    if (!base || base.itemId !== line.itemId) return line;
    return { ...line, qty: scaledQty(base.qty, systemKwp) };
  });
}
