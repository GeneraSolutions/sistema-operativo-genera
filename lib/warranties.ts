import { safeSet } from "@/lib/safe-storage";
import { queueSettings, stamped } from "@/lib/shared-settings-queue";

export interface WarrantyItem {
  id: string;
  label: string;
  years: number;
  detail: string;
  enabled: boolean;
}

export interface SystemWarranties {
  items: WarrantyItem[];
  notes: string;
  /** Texto de mantenimiento de la cotización. Sin definir = texto estándar. */
  maintenance?: string;
  /** Textos adicionales de mantenimiento. */
  maintenanceExtra?: string[];
}

export const DEFAULT_MAINTENANCE_TEXT =
  "Mantenimiento preventivo anual recomendado: limpieza de paneles, inspección de estructura y conexiones, revisión de inversores y monitoreo. Primer mantenimiento incluido el primer año posterior a la puesta en marcha.";

/** Párrafos de mantenimiento que ve el cliente. */
export function maintenanceParagraphs(warranties?: SystemWarranties | null): string[] {
  const main =
    typeof warranties?.maintenance === "string" ? warranties.maintenance : DEFAULT_MAINTENANCE_TEXT;
  const extra = Array.isArray(warranties?.maintenanceExtra) ? warranties!.maintenanceExtra! : [];
  return [main, ...extra].map((text) => String(text ?? "").trim()).filter(Boolean);
}

export const DEFAULT_WARRANTY_ITEMS: WarrantyItem[] = [
  {
    id: "panels-product",
    label: "Paneles (producto)",
    years: 25,
    detail: "",
    enabled: true,
  },
  {
    id: "panels-yield",
    label: "Paneles (rendimiento)",
    years: 25,
    detail: "≥80%",
    enabled: true,
  },
  {
    id: "inverters",
    label: "Inversores",
    years: 10,
    detail: "fábrica",
    enabled: true,
  },
  {
    id: "batteries",
    label: "Baterías",
    years: 10,
    detail: "según fabricante",
    enabled: true,
  },
  {
    id: "structure",
    label: "Estructura",
    years: 10,
    detail: "corrosión",
    enabled: true,
  },
  {
    id: "labor",
    label: "Mano de obra Genera Solutions SAS",
    years: 1,
    detail: "",
    enabled: true,
  },
];

export const DEFAULT_WARRANTIES: SystemWarranties = {
  items: DEFAULT_WARRANTY_ITEMS.map((item) => ({ ...item })),
  notes: "",
};

const COMPANY_KEY = "genera.warranties.v1";

function sanitizeItem(raw: Partial<WarrantyItem> | null | undefined, fallbackId: string): WarrantyItem {
  const years = Number(raw?.years);
  return {
    id: String(raw?.id || fallbackId),
    label: String(raw?.label || "Garantía").trim() || "Garantía",
    years: Number.isFinite(years) ? Math.max(0, years) : 0,
    detail: String(raw?.detail ?? ""),
    enabled: raw?.enabled !== false,
  };
}

export function cloneWarranties(
  input?: SystemWarranties | null,
  opts?: { keepEmpty?: boolean }
): SystemWarranties {
  const items = Array.isArray(input?.items)
    ? input!.items.map((item, i) => sanitizeItem(item, `custom-${i}`))
    : DEFAULT_WARRANTY_ITEMS.map((item) => ({ ...item }));
  return {
    items:
      items.length || opts?.keepEmpty
        ? items
        : DEFAULT_WARRANTY_ITEMS.map((item) => ({ ...item })),
    notes: String(input?.notes ?? ""),
    ...(typeof input?.maintenance === "string" ? { maintenance: input.maintenance } : {}),
    ...(Array.isArray(input?.maintenanceExtra)
      ? { maintenanceExtra: input.maintenanceExtra.map((text) => String(text ?? "")) }
      : {}),
  };
}

/** Mismas partidas del cotizador de planta, apagadas hasta que se enciendan. */
export function blankServiceWarranties(): SystemWarranties {
  return {
    items: DEFAULT_WARRANTY_ITEMS.map((item) => ({ ...item, enabled: false })),
    notes: "",
  };
}

export function visibleWarrantyItems(
  warranties: SystemWarranties,
  includeBattery = true,
  opts?: { keepEmpty?: boolean }
): WarrantyItem[] {
  return cloneWarranties(warranties, opts).items.filter((item) => {
    if (!item.enabled) return false;
    if (!includeBattery && item.id === "batteries") return false;
    return true;
  });
}

/**
 * Garantías de una cotización de servicios.
 * Si quedaron las partidas de planta encendidas por el valor anterior,
 * se apagan para que no salgan elementos que no se van a cotizar.
 */
export function serviceWarrantiesFromSaved(
  input?: SystemWarranties | null
): SystemWarranties {
  if (!input) return blankServiceWarranties();
  const cloned = cloneWarranties(input, { keepEmpty: true });
  if (!cloned.items.length) return blankServiceWarranties();
  const automaticNote = /Garantías según/i.test(cloned.notes);
  const untouchedDefaults =
    automaticNote &&
    cloned.items.length === DEFAULT_WARRANTY_ITEMS.length &&
    DEFAULT_WARRANTY_ITEMS.every((def) => {
      const item = cloned.items.find((row) => row.id === def.id);
      return Boolean(
        item?.enabled && item.label === def.label && item.years === def.years
      );
    });
  if (!untouchedDefaults) return cloned;
  return {
    items: cloned.items.map((item) => ({ ...item, enabled: false })),
    notes: "",
  };
}

export function yearsLabel(years: number): string {
  return years === 1 ? "1 año" : `${years} años`;
}

export function formatWarrantyLine(item: WarrantyItem): string {
  const detail = item.detail.trim();
  return `${item.label}: ${yearsLabel(item.years)}${detail ? ` · ${detail}` : ""}`;
}

export function warrantySummary(warranties: SystemWarranties, includeBattery = true): string {
  const items = visibleWarrantyItems(warranties, includeBattery);
  if (!items.length) return warranties.notes.trim() || "Sin garantías visibles";
  return items
    .slice(0, 3)
    .map((item) => `${item.label} ${item.years}a`)
    .join(" · ");
}

export function loadCompanyWarranties(): SystemWarranties {
  if (typeof window === "undefined") return cloneWarranties();
  try {
    const parsed = JSON.parse(localStorage.getItem(COMPANY_KEY) || "null") as SystemWarranties | null;
    return cloneWarranties(parsed);
  } catch {
    return cloneWarranties();
  }
}

export function writeCompanyWarrantiesLocal(warranties: SystemWarranties): void {
  safeSet(COMPANY_KEY, JSON.stringify(cloneWarranties(warranties)));
}

export function saveCompanyWarranties(warranties: SystemWarranties): void {
  if (typeof window === "undefined") return;
  writeCompanyWarrantiesLocal(warranties);
  queueSettings({ warranties: stamped(cloneWarranties(warranties)) });
}
