import { safeGetJson, safeRemove, safeSet } from "@/lib/safe-storage";
import {
  isEmptyPatch,
  mergeSharedSettings,
  type SharedSettingsPatch,
  type Stamped,
} from "@/lib/shared-settings";

const PENDING_KEY = "genera.ajustes.pending.v1";
export const SETTINGS_DIRTY_EVENT = "genera:ajustes-dirty";

export function pendingSettings(): SharedSettingsPatch {
  return safeGetJson<SharedSettingsPatch>(PENDING_KEY, {});
}

export function clearPendingSettings(sent: SharedSettingsPatch) {
  const now = pendingSettings();
  if (JSON.stringify(now) === JSON.stringify(sent)) safeRemove(PENDING_KEY);
}

export function queueSettings(patch: SharedSettingsPatch) {
  if (typeof window === "undefined" || isEmptyPatch(patch)) return;
  const merged = mergeSharedSettings(pendingSettings(), patch);
  safeSet(PENDING_KEY, JSON.stringify(merged));
  window.dispatchEvent(new Event(SETTINGS_DIRTY_EVENT));
}

export function stamped<T>(value: T): Stamped<T> {
  return { at: new Date().toISOString(), value };
}

/** Solo los elementos que cambiaron entre dos listas. */
export function diffById<T extends { id: string }>(before: T[], after: T[]): Record<string, Stamped<T | null>> {
  const at = new Date().toISOString();
  const prev = new Map(before.map((row) => [row.id, JSON.stringify(row)]));
  const out: Record<string, Stamped<T | null>> = {};
  for (const row of after) {
    if (prev.get(row.id) !== JSON.stringify(row)) out[row.id] = { at, value: row };
    prev.delete(row.id);
  }
  for (const id of prev.keys()) out[id] = { at, value: null };
  return out;
}
