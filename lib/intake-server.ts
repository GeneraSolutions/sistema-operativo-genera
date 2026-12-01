import { randomBytes, randomUUID } from "node:crypto";
import { persistDelete, persistGet, persistSet } from "@/lib/persist";
import {
  removeArchivoLead,
  removeArchivoVisit,
  upsertArchivoLeads,
  upsertArchivoVisit,
} from "@/lib/archivo-server";
import {
  BUDGET_OPTIONS,
  FUTURE_LOAD_OPTIONS,
  GOAL_LABELS,
  GROUNDING_LABELS,
  METER_LABELS,
  PHOTO_LIMITS,
  PROPERTY_LABELS,
  ROOF_KIND_LABELS,
  SERVICE_LABELS,
  SHADE_LABELS,
  TIMING_LABELS,
  MAX_INTAKE_PHOTOS,
  applyReceiptToAnswers,
  emptyIntakeAnswers,
  intakeBlockers,
  intakeToLead,
  intakeToVisit,
  type Intake,
  type IntakeAnswers,
  type IntakeLink,
  type IntakeMode,
  type IntakePhoto,
  type IntakePhotoKind,
  type IntakeStatus,
  type IntakeSummary,
} from "@/lib/intake";
import { readEnergyBillFromPhotos } from "@/lib/read-energy-bill";
import type { EnergyBill } from "@/lib/energy-bill";
import type { SavedVisit } from "@/lib/saved-visits";

const LINKS_KEY = "genera:intake-links";
const IDS_KEY = "genera:intake-ids";
const itemKey = (id: string) => `genera:intake:${id}`;
const MAX_PHOTO_CHARS = 450_000;

/* ───────────── enlaces ───────────── */

export async function listIntakeLinks(): Promise<IntakeLink[]> {
  const links = (await persistGet<IntakeLink[]>(LINKS_KEY)) ?? [];
  return links.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getIntakeLink(id: string): Promise<IntakeLink | null> {
  if (!/^[A-Za-z0-9_-]{6,40}$/.test(id)) return null;
  return (await listIntakeLinks()).find((l) => l.id === id) ?? null;
}

export async function createIntakeLink(input: {
  mode: IntakeMode;
  label: string;
  clientName?: string;
  createdBy?: string;
}): Promise<IntakeLink> {
  const link: IntakeLink = {
    id: randomBytes(8).toString("base64url"),
    mode: input.mode === "tecnico" ? "tecnico" : "cliente",
    label: input.label.trim().slice(0, 80),
    clientName: input.clientName?.trim().slice(0, 80) || undefined,
    createdAt: new Date().toISOString(),
    createdBy: input.createdBy,
    active: true,
  };
  const links = await listIntakeLinks();
  await persistSet(LINKS_KEY, [link, ...links].slice(0, 200));
  return link;
}

export async function updateIntakeLink(
  id: string,
  patch: Partial<Pick<IntakeLink, "active" | "label">>
): Promise<IntakeLink | null> {
  const links = await listIntakeLinks();
  const idx = links.findIndex((l) => l.id === id);
  if (idx < 0) return null;
  links[idx] = { ...links[idx], ...patch };
  await persistSet(LINKS_KEY, links);
  return links[idx];
}

export async function deleteIntakeLink(id: string): Promise<void> {
  const links = (await listIntakeLinks()).filter((l) => l.id !== id);
  await persistSet(LINKS_KEY, links);
}

/* ───────────── solicitudes ───────────── */

async function rememberId(id: string) {
  const ids = (await persistGet<string[]>(IDS_KEY)) ?? [];
  if (!ids.includes(id)) await persistSet(IDS_KEY, [id, ...ids].slice(0, 500));
}

export async function getIntake(id: string): Promise<Intake | null> {
  if (!/^[A-Za-z0-9_-]{6,60}$/.test(id)) return null;
  return persistGet<Intake>(itemKey(id));
}

export async function listIntakes(): Promise<IntakeSummary[]> {
  const ids = ((await persistGet<string[]>(IDS_KEY)) ?? []).slice(0, 120);
  const items = await Promise.all(ids.map((id) => persistGet<Intake>(itemKey(id))));
  return items
    .filter((i): i is Intake => Boolean(i))
    .map(({ photos, ...rest }) => ({
      ...rest,
      photoCount: photos?.length ?? 0,
      photoKinds: (photos ?? []).map((p) => p.kind),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function setIntakeStatus(
  id: string,
  status: IntakeStatus
): Promise<Intake | null> {
  const intake = await getIntake(id);
  if (!intake) return null;
  const next = { ...intake, status, updatedAt: new Date().toISOString() };
  await persistSet(itemKey(id), next);
  return next;
}

/** Borra la solicitud y, si se pide, su lead y visita preliminar. */
export async function deleteIntake(
  id: string,
  opts: { withRecords?: boolean } = {}
): Promise<boolean> {
  const intake = await getIntake(id);
  if (!intake) return false;
  await persistDelete(itemKey(id));
  const ids = ((await persistGet<string[]>(IDS_KEY)) ?? []).filter((x) => x !== id);
  await persistSet(IDS_KEY, ids);
  if (opts.withRecords) {
    await removeArchivoLead(intake.leadId).catch(() => undefined);
    await removeArchivoVisit(intake.visitId).catch(() => undefined);
  }
  return true;
}

/* ───────────── validación del envío público ───────────── */

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function num(v: unknown, min: number, max: number): number | undefined {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return undefined;
  return Math.round(n * 100) / 100;
}

function pick<T extends string>(v: unknown, allowed: readonly T[], fallback: T): T {
  return typeof v === "string" && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : fallback;
}

export function sanitizeAnswers(raw: unknown): IntakeAnswers {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const base = emptyIntakeAnswers();
  const lat = num(r.lat, -90, 90);
  const lon = num(r.lon, -180, 180);
  return {
    name: str(r.name, 80),
    phone: str(r.phone, 24),
    email: str(r.email, 100),
    city: str(r.city, 80),
    address: str(r.address, 160),
    propertyType: pick(r.propertyType, Object.keys(PROPERTY_LABELS) as never, base.propertyType),
    lat: lat !== undefined && lon !== undefined ? lat : undefined,
    lon: lat !== undefined && lon !== undefined ? lon : undefined,
    kwhMonth: num(r.kwhMonth, 1, 1_000_000),
    billCOP: num(r.billCOP, 1, 10_000_000_000),
    utility: str(r.utility, 40),
    stratum: str(r.stratum, 12),
    service: pick(r.service, Object.keys(SERVICE_LABELS) as never, base.service),
    mainBreakerAmps: num(r.mainBreakerAmps, 1, 4000),
    panelFreePoles: str(r.panelFreePoles, 40),
    grounding: pick(r.grounding, Object.keys(GROUNDING_LABELS) as never, base.grounding),
    meter: pick(r.meter, Object.keys(METER_LABELS) as never, base.meter),
    roofType: pick(r.roofType, Object.keys(ROOF_KIND_LABELS) as never, base.roofType),
    roofAreaM2: num(r.roofAreaM2, 1, 100_000),
    orientation: str(r.orientation, 40),
    shading: pick(r.shading, Object.keys(SHADE_LABELS) as never, base.shading),
    floors: num(r.floors, 1, 60),
    panelToInverterM: num(r.panelToInverterM, 1, 1000),
    inverterToBoardM: num(r.inverterToBoardM, 1, 1000),
    goal: pick(r.goal, Object.keys(GOAL_LABELS) as never, base.goal),
    battery: pick(r.battery, ["si", "no", "nose"] as const, base.battery),
    futureLoads: Array.isArray(r.futureLoads)
      ? r.futureLoads
          .filter((x): x is string => typeof x === "string" && FUTURE_LOAD_OPTIONS.includes(x))
          .slice(0, 6)
      : [],
    budget: BUDGET_OPTIONS.includes(str(r.budget, 60)) ? str(r.budget, 60) : "",
    timing: pick(r.timing, Object.keys(TIMING_LABELS) as never, base.timing),
    notes: str(r.notes, 1200),
    consent: r.consent === true,
  };
}

export function sanitizePhotos(raw: unknown): IntakePhoto[] {
  if (!Array.isArray(raw)) return [];
  const counts: Record<string, number> = {};
  const out: IntakePhoto[] = [];
  for (const item of raw.slice(0, MAX_INTAKE_PHOTOS)) {
    const p = (item ?? {}) as Record<string, unknown>;
    const kind = pick<IntakePhotoKind>(
      p.kind,
      ["factura", "tablero", "medidor", "techo", "otro"],
      "otro"
    );
    const dataUrl = typeof p.dataUrl === "string" ? p.dataUrl : "";
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) continue;
    if (dataUrl.length > MAX_PHOTO_CHARS) continue;
    counts[kind] = (counts[kind] ?? 0) + 1;
    if (counts[kind] > PHOTO_LIMITS[kind]) continue;
    out.push({
      id: randomUUID(),
      kind,
      name: str(p.name, 60) || kind,
      dataUrl,
    });
  }
  return out;
}

/** Guarda la solicitud y crea el lead y la visita preliminar. */
export async function saveIntake(input: {
  link: IntakeLink;
  answers: IntakeAnswers;
  photos: IntakePhoto[];
}): Promise<{ ok: true; intake: Intake } | { ok: false; errors: string[] }> {
  const errors = intakeBlockers(input.answers, input.photos);
  if (errors.length) return { ok: false, errors };

  const now = new Date().toISOString();
  const bills = input.photos.filter((p) => p.kind === "factura");
  let receipt: EnergyBill | undefined;
  let answers = input.answers;
  if (bills.length) {
    try {
      const read = await readEnergyBillFromPhotos(
        bills.map((p) => ({ id: p.id, dataUrl: p.dataUrl, fileName: p.name }))
      );
      const useful =
        !read.offline &&
        (read.bill.consumptionKWh > 0 ||
          read.bill.average6MonthsKWh > 0 ||
          read.bill.totalCOP > 0 ||
          Boolean(read.bill.utility || read.bill.address));
      if (useful) {
        const applied = applyReceiptToAnswers(input.answers, read.bill, read.service);
        answers = applied.answers;
        receipt = { ...read.bill, photos: [], pdfText: (read.bill.pdfText || "").slice(0, 2000) };
      }
    } catch {
      /* La solicitud se guarda igual. El recibo queda como foto. */
    }
  }
  const intake: Intake = {
    id: randomBytes(9).toString("base64url"),
    createdAt: now,
    updatedAt: now,
    linkId: input.link.id,
    linkLabel: input.link.label,
    mode: input.link.mode,
    answers,
    photos: input.photos,
    status: "nuevo",
    leadId: randomUUID(),
    visitId: randomUUID(),
    receipt,
  };

  const visit = intakeToVisit(intake);
  const saved: SavedVisit = {
    id: intake.visitId,
    savedAt: now,
    linked: false,
    visit,
  };
  await persistSet(itemKey(intake.id), intake);
  await rememberId(intake.id);
  await upsertArchivoVisit(saved);
  await upsertArchivoLeads([intakeToLead(intake)]);
  return { ok: true, intake };
}

/* ───────────── freno básico anti-abuso (por instancia) ───────────── */

const hits = new Map<string, number[]>();

export function tooManySubmissions(key: string, max = 6, windowMs = 60 * 60 * 1000) {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  return false;
}
