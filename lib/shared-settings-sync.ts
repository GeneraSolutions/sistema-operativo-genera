import {
  DEFAULT_TAX_CONFIG,
  loadTaxConfig,
  writeTaxConfigLocal,
} from "@/lib/colombia-tax";
import {
  loadCustomCategories,
  loadInventory,
  loadTrm,
  normalizeItem,
  SEED_INVENTORY,
  writeCustomCategoriesLocal,
  writeInventoryLocal,
  writeTrmLocal,
} from "@/lib/inventory";
import { safeGet, safeSet } from "@/lib/safe-storage";
import {
  isEmptyPatch,
  mergeSharedSettings,
  type SharedSettings,
  type SharedSettingsPatch,
  type Stamped,
} from "@/lib/shared-settings";
import { clearPendingSettings, pendingSettings } from "@/lib/shared-settings-queue";
import { loadSolarKits, seedSolarKits, writeSolarKitsLocal } from "@/lib/solar-kits";
import { cloneWarranties, loadCompanyWarranties, writeCompanyWarrantiesLocal } from "@/lib/warranties";
import type { InventoryItem } from "@/types/inventory";

export const SETTINGS_SYNCED_EVENT = "genera:ajustes-synced";
const MIGRATED_KEY = "genera.ajustes.migrated.v1";
const BACKUP_KEY = "genera.ajustes.respaldo.v1";
/** Datos sin fecha anteriores a la sincronización: cualquier cambio nuevo les gana. */
const LEGACY_AT = "2000-01-01T00:00:00.000Z";

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const dated = (at?: string) => (at && Number.isFinite(Date.parse(at)) ? at : LEGACY_AT);

/** Lo que este equipo tenía personalizado antes de compartir ajustes. */
function legacyPatch(): SharedSettingsPatch {
  const patch: SharedSettingsPatch = { inventory: {}, categories: {}, kits: {} };
  const inventory = loadInventory();
  const seed = new Map(SEED_INVENTORY.map((i) => [i.id, normalizeItem(i)]));
  for (const item of inventory) {
    const base = seed.get(item.id);
    if (!base || !same(base, item)) patch.inventory![item.id] = { at: dated(item.updatedAt), value: item };
  }
  for (const cat of loadCustomCategories()) patch.categories![cat.id] = { at: LEGACY_AT, value: cat };
  if (safeGet("genera.trm.v1")) {
    const trm = loadTrm();
    patch.trm = { at: dated(trm.updatedAt), value: trm };
  }
  const tax = loadTaxConfig();
  if (!same(tax, DEFAULT_TAX_CONFIG)) patch.tax = { at: LEGACY_AT, value: tax };
  const warranties = loadCompanyWarranties();
  if (!same(warranties, cloneWarranties())) patch.warranties = { at: LEGACY_AT, value: warranties };
  if (safeGet("genera.solar-kits.v1")) {
    const base = new Map(seedSolarKits(inventory).map((k) => [k.id, k]));
    for (const kit of loadSolarKits(inventory)) {
      if (!same(base.get(kit.id), kit)) patch.kits![kit.id] = { at: LEGACY_AT, value: kit };
    }
  }
  return patch;
}

function applyMap<T extends { id: string }>(list: T[], map: Record<string, Stamped<T | null>>): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of list) {
    seen.add(row.id);
    const hit = map[row.id];
    if (!hit) out.push(row);
    else if (hit.value) out.push(hit.value);
  }
  const added = Object.entries(map)
    .filter(([id, hit]) => !seen.has(id) && hit.value)
    .map(([, hit]) => hit.value as T);
  return [...added, ...out];
}

function apply(settings: SharedSettings): boolean {
  let changed = false;
  const put = <T,>(current: T, next: T, write: (v: T) => void) => {
    if (same(current, next)) return;
    write(next);
    changed = true;
  };
  const inventory = loadInventory();
  const nextInventory: InventoryItem[] = applyMap(inventory, settings.inventory).map(normalizeItem);
  put(inventory, nextInventory, writeInventoryLocal);
  const cats = loadCustomCategories();
  put(cats, applyMap(cats, settings.categories), writeCustomCategoriesLocal);
  if (settings.trm?.value) put(loadTrm(), settings.trm.value, writeTrmLocal);
  if (settings.tax?.value) put(loadTaxConfig(), { ...DEFAULT_TAX_CONFIG, ...settings.tax.value }, writeTaxConfigLocal);
  if (settings.warranties?.value) {
    put(loadCompanyWarranties(), cloneWarranties(settings.warranties.value), writeCompanyWarrantiesLocal);
  }
  if (Object.keys(settings.kits).length) {
    const kits = loadSolarKits(nextInventory);
    put(kits, applyMap(kits, settings.kits), writeSolarKitsLocal);
  }
  return changed;
}

let inflight: Promise<void> | null = null;
let lastRun = 0;

export function syncSharedSettings(force = false): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (inflight) return inflight;
  if (!force && Date.now() - lastRun < 15_000 && isEmptyPatch(pendingSettings())) return Promise.resolve();
  inflight = (async () => {
    try {
      const pending = pendingSettings();
      // En desarrollo local no se suben datos viejos del navegador a la base real.
      const migrate = process.env.NODE_ENV === "production" && !safeGet(MIGRATED_KEY);
      const legacy = migrate ? legacyPatch() : {};
      const patch = mergeSharedSettings(legacy, pending);
      const send = !isEmptyPatch(patch);
      const res = await fetch(
        "/api/ajustes",
        send
          ? { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) }
          : { cache: "no-store" }
      );
      if (res.status === 403) {
        clearPendingSettings(pending);
        lastRun = Date.now();
        return;
      }
      if (!res.ok) return;
      const remote = (await res.json()) as SharedSettings;
      clearPendingSettings(pending);
      if (migrate) {
        if (!isEmptyPatch(legacy)) safeSet(BACKUP_KEY, JSON.stringify(legacy), { reclaim: false });
        safeSet(MIGRATED_KEY, "1");
      }
      lastRun = Date.now();
      // Los cambios hechos mientras viajaba la petición se conservan.
      if (apply(mergeSharedSettings(remote, pendingSettings()))) {
        window.dispatchEvent(new Event(SETTINGS_SYNCED_EVENT));
      }
    } catch {
      /* sin conexión: se reintenta después */
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}
