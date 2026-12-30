import type { ColombiaTaxConfig } from "@/lib/colombia-tax";
import type { SolarKit } from "@/lib/solar-kits";
import type { SystemWarranties } from "@/lib/warranties";
import type { CustomCategory, InventoryItem, TrmConfig } from "@/types/inventory";

/** Ajustes de la empresa que deben verse igual en todos los equipos. */
export interface Stamped<T> {
  at: string;
  value: T;
}

export interface SharedSettings {
  /** Solo equipos creados o modificados respecto al catálogo base. */
  inventory: Record<string, Stamped<InventoryItem | null>>;
  categories: Record<string, Stamped<CustomCategory | null>>;
  kits: Record<string, Stamped<SolarKit | null>>;
  trm?: Stamped<TrmConfig>;
  tax?: Stamped<ColombiaTaxConfig>;
  warranties?: Stamped<SystemWarranties>;
}

export type SharedSettingsPatch = Partial<SharedSettings>;

export function emptySharedSettings(): SharedSettings {
  return { inventory: {}, categories: {}, kits: {} };
}

function valid<T>(row: Stamped<T> | undefined | null): row is Stamped<T> {
  return Boolean(row && typeof row.at === "string" && Number.isFinite(Date.parse(row.at)) && "value" in row);
}

function newer<T>(a: Stamped<T> | undefined, b: Stamped<T> | undefined): Stamped<T> | undefined {
  if (!valid(b)) return valid(a) ? a : undefined;
  if (!valid(a)) return b;
  return Date.parse(b.at) > Date.parse(a.at) ? b : a;
}

function mergeMap<T>(
  a: Record<string, Stamped<T>> | undefined,
  b: Record<string, Stamped<T>> | undefined
): Record<string, Stamped<T>> {
  const out: Record<string, Stamped<T>> = {};
  for (const src of [a, b]) {
    if (!src || typeof src !== "object") continue;
    for (const [id, row] of Object.entries(src)) {
      const pick = newer(out[id], row);
      if (pick) out[id] = pick;
    }
  }
  return out;
}

/** Por cada dato gana el cambio más reciente. En empate se queda `a`. */
export function mergeSharedSettings(a: SharedSettingsPatch, b: SharedSettingsPatch): SharedSettings {
  return {
    inventory: mergeMap(a.inventory, b.inventory),
    categories: mergeMap(a.categories, b.categories),
    kits: mergeMap(a.kits, b.kits),
    trm: newer(a.trm, b.trm),
    tax: newer(a.tax, b.tax),
    warranties: newer(a.warranties, b.warranties),
  };
}

export function isEmptyPatch(p: SharedSettingsPatch): boolean {
  return (
    !Object.keys(p.inventory ?? {}).length &&
    !Object.keys(p.categories ?? {}).length &&
    !Object.keys(p.kits ?? {}).length &&
    !p.trm &&
    !p.tax &&
    !p.warranties
  );
}
