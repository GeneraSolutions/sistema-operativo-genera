import type { QuoteLineInput } from "@/lib/quote-engine";
import type { InventoryItem } from "@/types/inventory";

const KEY = "genera.solar-kits.v1";

export interface SolarKitLine {
  key: string;
  itemId: string;
  qty: number;
  label: string;
  marginPercent: number;
  costUnitCOP: number;
  applyIva: boolean;
  /** Precio total que ve el cliente, antes de IVA. Vacío: se calcula con costo y ganancia. */
  clientTotalCOP?: number;
  missing?: boolean;
}

export interface SolarKit {
  id: string;
  name: string;
  kwp: number;
  /** Lo que se escribe en la cotización: 2,5 kW, 3 kW, 5 kW, 8 kW u otro. */
  sizeLabel?: string;
  /** Texto de la sección Inversión. */
  investmentText?: string;
  summary: string;
  notes: string[];
  lines: SolarKitLine[];
}

export const KIT_SIZES: { label: string; kwp: number }[] = [
  { label: "2,5 kW", kwp: 2.5 },
  { label: "3 kW", kwp: 3 },
  { label: "5 kW", kwp: 5 },
  { label: "8 kW", kwp: 8 },
];

export function parseKitSize(text: string): number {
  const match = text.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return 0;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) ? value : 0;
}

export function kitInvestmentText(size: string): string {
  const label = size.trim() || "este tamaño";
  return `Kit solar de ${label}. Incluye los equipos de la lista.`;
}

const EQUIPMENT_MARGIN = 20;

function findItem(inventory: InventoryItem[], id: string): InventoryItem | undefined {
  return inventory.find((item) => item.id === id && item.active !== false);
}

function equipment(
  key: string,
  itemId: string,
  qty: number,
  inventory: InventoryItem[],
  margin = EQUIPMENT_MARGIN
): SolarKitLine {
  const item = findItem(inventory, itemId);
  return {
    key,
    itemId,
    qty,
    label: item
      ? `${item.brand} ${item.model || item.name}`.replace(/\s+/g, " ").trim()
      : "No está en el inventario",
    marginPercent: margin,
    costUnitCOP: item?.priceCOP ?? 0,
    applyIva: item ? item.category !== "panel" : true,
    missing: !item,
  };
}

function extra(
  key: string,
  label: string,
  marginPercent: number,
  applyIva: boolean
): SolarKitLine {
  return {
    key,
    itemId: "",
    qty: 1,
    label,
    marginPercent,
    costUnitCOP: 0,
    applyIva,
  };
}

function commercialLines(prefix: string): SolarKitLine[] {
  return [
    extra(`${prefix}-obra`, "Mano de obra", EQUIPMENT_MARGIN, true),
    extra(`${prefix}-logistica`, "Logística", EQUIPMENT_MARGIN, true),
    extra(`${prefix}-viaticos`, "Viáticos", 0, false),
  ];
}

/** Arma los kits de ejemplo con el inventario que haya en este equipo. */
export function buildSeedKits(inventory: InventoryItem[]): SolarKit[] {
  const shared = [
    ["inv", "inve-deye-5kw-bifasico-220v-hibrido", 1],
    ["bat", "batt-pytes-ebox-5kw-lv", 1],
    ["dps", "dps-clamper-600v-40ka-dc", 1],
    ["p25", "prot-clamper-25a-600v-2p", 1],
    ["p50", "prot-voltio-50a-2p", 2],
    ["box", "prot-suntree-8-circuitos", 2],
    ["ac", "ac_c-centelsa-cable-8", 20],
  ] as const;

  const kit3Parts: Array<readonly [string, string, number]> = [
    ["panel", "pane-znshine-solar-650w", 5],
    ...shared,
    ["rail", "stru-improinde-ps-riel-4-80", 4],
    ["clamp", "stru-improinde-ps-clamp-universal", 12],
    ["lug", "stru-improinde-ps-lug-de-tierra", 4],
    ["dc", "cabl-kibor-4mm", 30],
    ["metal", "lszh-centro-coraza-metalica-3-4-gris", 15],
    ["plastic", "lszh-centro-coraza-plastica", 10],
    ["mc4", "mc4-yro-mc4", 12],
  ];

  const kit5Parts: Array<readonly [string, string, number]> = [
    ["panel", "pane-znshine-solar-650w", 8],
    ...shared,
    ["rail", "stru-improinde-ps-riel-4-80", 4],
    ["clamp", "stru-improinde-ps-clamp-universal", 18],
    ["lug", "stru-improinde-ps-lug-de-tierra", 4],
    ["dc", "cabl-kibor-4mm", 48],
    ["metal", "lszh-centro-coraza-metalica-3-4-gris", 15],
    ["plastic", "lszh-centro-coraza-plastica", 10],
    ["mc4", "mc4-yro-mc4", 12],
  ];

  const toLines = (prefix: string, parts: Array<readonly [string, string, number]>) => [
    ...parts.map(([key, id, qty]) => equipment(`${prefix}-${key}`, id, qty, inventory)),
    ...commercialLines(prefix),
  ];

  return [
    {
      id: "kit-solar-3",
      name: "Kit 3 kW",
      kwp: 3.25,
      sizeLabel: "3 kW",
      investmentText: kitInvestmentText("3 kW"),
      summary: "5 paneles de 650 W · inversor Deye 5 kW · batería Pytes 5 kW",
      notes: [
        "5 × 650 W = 3,25 kWp. El inversor y la batería son de 5 kW, como pidió el ejemplo.",
        "Inversor: Deye 5 kW bifásico híbrido. En el inventario también está el GoodWe GW5K, por si quiere cambiarlo.",
        "Batería: Pytes Ebox 5 kW LV. También está la Pytes V5.",
        "MC4: 6 pares = 12 conectores YRO.",
        "Coraza metálica: el inventario tiene Coraza metálica 3/4 gris. No hay una llamada americana.",
        "La ganancia de los equipos arranca en 20%. Mano de obra, logística y viáticos quedan en cero para que usted ponga el valor.",
      ],
      lines: toLines("k3", kit3Parts),
    },
    {
      id: "kit-solar-5",
      name: "Kit 5 kW",
      kwp: 5.2,
      sizeLabel: "5 kW",
      investmentText: kitInvestmentText("5 kW"),
      summary: "8 paneles de 650 W · 5,2 kWp · mismo inversor y batería de 5 kW",
      notes: [
        "8 × 650 W = 5,2 kWp, lo más cercano a 5 kW con el panel de 650 W.",
        "Rieles: 4 de 4,80 m. Con 8 paneles la cuenta de cubierta sigue en 4 rieles.",
        "Clamps: 18 (2 + 2 por panel). Lugs de tierra: 4, uno por riel.",
        "Cable solar: 48 m, a proporción de los 30 m del kit de 3 kW.",
        "Coraza, cable AC, MC4 y protecciones quedan como en el ejemplo. Cámbielos si el techo mide distinto.",
        "La coraza metálica del inventario es 3/4 gris, no americana.",
      ],
      lines: toLines("k5", kit5Parts),
    },
  ];
}

export function emptySolarKit(): SolarKit {
  const id = `kit-${crypto.randomUUID().slice(0, 8)}`;
  return {
    id,
    name: "Kit nuevo",
    kwp: 0,
    sizeLabel: "",
    investmentText: kitInvestmentText(""),
    summary: "Armado a mano desde el inventario.",
    notes: [],
    lines: commercialLines(id),
  };
}

function fillKitText(kit: SolarKit): SolarKit {
  const sizeLabel =
    kit.sizeLabel?.trim() ||
    (kit.id === "kit-solar-3" ? "3 kW" : kit.id === "kit-solar-5" ? "5 kW" : kit.kwp ? `${kit.kwp} kW` : "");
  return {
    ...kit,
    sizeLabel,
    investmentText: kit.investmentText?.trim() ? kit.investmentText : kitInvestmentText(sizeLabel),
  };
}

export function loadSolarKits(inventory: InventoryItem[]): SolarKit[] {
  if (typeof window === "undefined") return buildSeedKits(inventory);
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) {
      const seed = buildSeedKits(inventory);
      localStorage.setItem(KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as SolarKit[];
    if (!Array.isArray(parsed) || !parsed.length) return buildSeedKits(inventory);
    return parsed.map(fillKitText);
  } catch {
    return buildSeedKits(inventory);
  }
}

export function saveSolarKits(kits: SolarKit[]): void {
  localStorage.setItem(KEY, JSON.stringify(kits));
}

export function kitToQuoteLines(kit: SolarKit): QuoteLineInput[] {
  return kit.lines
    .filter((line) => line.qty > 0 && (line.itemId || line.label.trim()))
    .map((line) => ({
      key: line.key,
      itemId: line.itemId,
      qty: line.qty,
      marginPercent: line.marginPercent,
      applyIva: line.applyIva,
      costUnitCOP: line.costUnitCOP,
      label: line.label,
      clientTotalCOP: line.clientTotalCOP,
    }));
}

export function lineFromInventory(item: InventoryItem, qty = 1): SolarKitLine {
  return equipment(`add-${crypto.randomUUID().slice(0, 8)}`, item.id, qty, [item]);
}
