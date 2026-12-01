/**
 * Formulario por enlace: el cliente (o un aliado con conocimiento eléctrico)
 * responde lo básico para cotizar. Al enviar nace una solicitud, un lead y una
 * visita preliminar que se completa en la visita técnica.
 */
import {
  cityFromEnergyBill,
  consumptionForQuote,
  emptyEnergyBill,
  suggestedKwpFromBill,
  tariffForQuote,
  type EnergyBill,
} from "@/lib/energy-bill";
import type { CommercialLead } from "@/lib/pipeline";
import {
  emptySiteVisit,
  type GridType,
  type RoofCoverType,
  type SiteVisit,
} from "@/lib/site-visit";

export type IntakeMode = "cliente" | "tecnico";
export type IntakeStatus = "nuevo" | "atendido" | "archivado";

export type PropertyType =
  | "casa"
  | "apartamento"
  | "finca"
  | "comercio"
  | "industria"
  | "otro";
export type ServiceType = "monofasico" | "bifasico" | "trifasico" | "nose";
export type RoofKind = RoofCoverType | "nose";
export type ShadeKind = "ninguna" | "parcial" | "critica" | "nose";
export type GroundingKind = "bueno" | "regular" | "deficiente" | "ausente" | "nose";
export type MeterKind =
  | "convencional"
  | "bidireccional"
  | "prepago"
  | "inteligente"
  | "nose";
export type GoalKind = "ahorrar" | "respaldo" | "excedentes" | "negocio" | "otro";
export type TimingKind = "ya" | "1-3m" | "3-6m" | "explorando";
export type YesNoDk = "si" | "no" | "nose";
export type IntakePhotoKind = "factura" | "tablero" | "medidor" | "techo" | "otro";

export interface IntakeLink {
  id: string;
  mode: IntakeMode;
  /** Etiqueta interna: a quién se le envió. */
  label: string;
  /** Nombre del cliente si ya se conoce (prellena el formulario). */
  clientName?: string;
  createdAt: string;
  createdBy?: string;
  active: boolean;
}

export interface IntakePhoto {
  id: string;
  kind: IntakePhotoKind;
  name: string;
  dataUrl: string;
}

export interface IntakeAnswers {
  // 1 · Contacto
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  propertyType: PropertyType;
  lat?: number;
  lon?: number;
  // 2 · Consumo
  kwhMonth?: number;
  billCOP?: number;
  utility: string;
  stratum: string;
  // 3 · Sistema eléctrico
  service: ServiceType;
  mainBreakerAmps?: number;
  panelFreePoles: string;
  grounding: GroundingKind;
  meter: MeterKind;
  // 4 · Techo / zona de paneles
  roofType: RoofKind;
  roofAreaM2?: number;
  orientation: string;
  shading: ShadeKind;
  floors?: number;
  // 5 · Distancias
  panelToInverterM?: number;
  inverterToBoardM?: number;
  // 6 · Qué busca
  goal: GoalKind;
  battery: YesNoDk;
  futureLoads: string[];
  budget: string;
  timing: TimingKind;
  notes: string;
  consent: boolean;
}

export interface Intake {
  id: string;
  createdAt: string;
  updatedAt: string;
  linkId: string;
  linkLabel: string;
  mode: IntakeMode;
  answers: IntakeAnswers;
  photos: IntakePhoto[];
  status: IntakeStatus;
  leadId: string;
  visitId: string;
  /** Lectura de la foto del recibo. Las fotos siguen en `photos`. */
  receipt?: EnergyBill;
}

/** Versión liviana (sin fotos) para listados. */
export type IntakeSummary = Omit<Intake, "photos"> & {
  photoCount: number;
  photoKinds: IntakePhotoKind[];
};

export const PROPERTY_LABELS: Record<PropertyType, string> = {
  casa: "Casa",
  apartamento: "Apartamento",
  finca: "Finca / lote",
  comercio: "Local o negocio",
  industria: "Industria / bodega",
  otro: "Otro",
};

export const SERVICE_LABELS: Record<ServiceType, string> = {
  monofasico: "Monofásico (casa típica)",
  bifasico: "Bifásico",
  trifasico: "Trifásico",
  nose: "No sé",
};

export const ROOF_KIND_LABELS: Record<RoofKind, string> = {
  barro: "Teja de barro",
  termoacustica: "Termoacústica",
  metalica: "Zinc / lámina metálica",
  fibrocemento: "Eternit / fibrocemento",
  losa: "Losa de concreto (plancha)",
  suelo: "En el suelo (terreno)",
  nose: "No sé",
};

export const SHADE_LABELS: Record<ShadeKind, string> = {
  ninguna: "Sin sombras",
  parcial: "Algo (árboles, edificios cerca)",
  critica: "Mucha sombra",
  nose: "No sé",
};

export const GROUNDING_LABELS: Record<GroundingKind, string> = {
  bueno: "Bueno",
  regular: "Regular",
  deficiente: "Deficiente",
  ausente: "No hay",
  nose: "No sé",
};

export const METER_LABELS: Record<MeterKind, string> = {
  convencional: "Convencional",
  bidireccional: "Bidireccional",
  prepago: "Prepago",
  inteligente: "Inteligente / AMI",
  nose: "No sé",
};

export const GOAL_LABELS: Record<GoalKind, string> = {
  ahorrar: "Ahorrar en la factura de luz",
  respaldo: "Tener energía de respaldo (baterías)",
  excedentes: "Vender excedentes a la red",
  negocio: "Bajar costos de mi negocio",
  otro: "Otro",
};

export const TIMING_LABELS: Record<TimingKind, string> = {
  ya: "Lo antes posible",
  "1-3m": "En 1 a 3 meses",
  "3-6m": "En 3 a 6 meses",
  explorando: "Solo estoy explorando",
};

export const FUTURE_LOAD_OPTIONS = [
  "Aire acondicionado",
  "Carro eléctrico",
  "Piscina / bomba",
  "Ampliar la casa o el negocio",
  "Maquinaria",
];

export const BUDGET_OPTIONS = [
  "Menos de $10 millones",
  "$10 a $25 millones",
  "$25 a $60 millones",
  "Más de $60 millones",
  "Aún no lo sé",
];

export const UTILITY_OPTIONS = [
  "EPM",
  "Enel",
  "Celsia",
  "Air-e",
  "Afinia",
  "CEO",
  "Electrohuila",
  "ESSA",
  "CHEC",
  "Otro",
];

export function emptyIntakeAnswers(prefillName = ""): IntakeAnswers {
  return {
    name: prefillName,
    phone: "",
    email: "",
    city: "",
    address: "",
    propertyType: "casa",
    utility: "",
    stratum: "",
    service: "nose",
    panelFreePoles: "",
    grounding: "nose",
    meter: "nose",
    roofType: "nose",
    orientation: "",
    shading: "nose",
    goal: "ahorrar",
    battery: "nose",
    futureLoads: [],
    budget: "",
    timing: "explorando",
    notes: "",
    consent: false,
  };
}

export const MAX_INTAKE_PHOTOS = 9;
export const PHOTO_LIMITS: Record<IntakePhotoKind, number> = {
  factura: 2,
  tablero: 1,
  medidor: 1,
  techo: 4,
  otro: 1,
};

export function digitsOf(phone: string): string {
  return String(phone || "").replace(/\D+/g, "");
}

export function isValidPhone(phone: string): boolean {
  const d = digitsOf(phone);
  return d.length >= 7 && d.length <= 15;
}

export function isValidEmail(email: string): boolean {
  const e = String(email || "").trim();
  return !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/** Qué falta para poder enviar. Vacío = listo. */
export function intakeBlockers(
  a: IntakeAnswers,
  photos: IntakePhoto[]
): string[] {
  const out: string[] = [];
  if (a.name.trim().length < 2) out.push("Tu nombre");
  if (!isValidPhone(a.phone)) out.push("Un teléfono o WhatsApp válido");
  if (!isValidEmail(a.email)) out.push("Un correo válido (o déjalo vacío)");
  if (a.city.trim().length < 2) out.push("Ciudad o municipio");
  const hasBill = photos.some((p) => p.kind === "factura");
  if (!(a.kwhMonth && a.kwhMonth > 0) && !(a.billCOP && a.billCOP > 0) && !hasBill) {
    out.push("Tu consumo: kWh al mes, valor de la factura o una foto del recibo");
  }
  if (!a.consent) out.push("Aceptar el tratamiento de tus datos");
  return out;
}

/** WhatsApp / teléfono listo para wa.me (Colombia por defecto). */
export function whatsappNumber(phone: string): string {
  const d = digitsOf(phone);
  if (d.length === 10 && d.startsWith("3")) return `57${d}`;
  return d;
}

function positive(n: number | undefined): number | undefined {
  return typeof n === "number" && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Datos que el cliente no supo o no dio: se confirman en la visita. */
export function intakeToConfirm(
  a: IntakeAnswers,
  photos: Pick<IntakePhoto, "kind">[]
): string[] {
  const out: string[] = [];
  if (a.service === "nose") out.push("Tipo de servicio (monofásico / trifásico)");
  if (!positive(a.kwhMonth)) out.push("Consumo en kWh (leer del recibo)");
  if (!positive(a.roofAreaM2) && a.roofType !== "suelo") {
    out.push("Área disponible para paneles");
  }
  if (a.roofType === "nose") out.push("Tipo de cubierta");
  if (a.shading === "nose") out.push("Sombras");
  if (!positive(a.panelToInverterM)) out.push("Distancia paneles → inversor");
  if (!positive(a.inverterToBoardM)) out.push("Distancia inversor → tablero");
  if (!a.lat || !a.lon) out.push("Ubicación exacta (pin en el mapa)");
  if (!photos.some((p) => p.kind === "tablero")) out.push("Foto del tablero eléctrico");
  if (!photos.some((p) => p.kind === "techo")) out.push("Fotos del techo");
  if (a.mainBreakerAmps === undefined) out.push("Breaker principal (A)");
  if (a.grounding === "nose") out.push("Estado de la puesta a tierra");
  if (a.meter === "nose") out.push("Tipo de medidor");
  return out;
}

const GRID_FROM_SERVICE: Record<Exclude<ServiceType, "nose">, GridType> = {
  monofasico: "monofasica",
  bifasico: "bifasica",
  trifasico: "trifasica_208",
};

/** kWp estimados a partir del consumo (HSP 4,5 por defecto). */
export function intakeEstimatedKwp(a: IntakeAnswers, hsp = 4.5): number {
  // Sin kWh pero con valor de factura: se estima con ~$900/kWh.
  const kwh =
    positive(a.kwhMonth) ??
    (positive(a.billCOP) ? Math.round(a.billCOP! / 900) : 0);
  const bill: EnergyBill = {
    ...emptyEnergyBill(),
    consumptionKWh: kwh,
    average6MonthsKWh: kwh,
  };
  return suggestedKwpFromBill(bill, hsp);
}

/** ¿Cabe el sistema estimado en el área que dijo el cliente? (~5 m² por kWp). */
export function intakeAreaHint(
  a: IntakeAnswers
): { level: "ok" | "tight" | "unknown"; text: string } {
  const kwp = intakeEstimatedKwp(a);
  const area = positive(a.roofAreaM2);
  if (!kwp || !area) return { level: "unknown", text: "Falta consumo o área para verificar." };
  const need = Math.round(kwp * 5);
  if (area >= need * 1.1) {
    return { level: "ok", text: `Necesita ~${need} m² · tiene ${area} m²: alcanza.` };
  }
  return {
    level: "tight",
    text: `Necesita ~${need} m² · dijo ${area} m²: justo o insuficiente. Confirmar en visita.`,
  };
}

/** Texto legible con todo lo que contestó (notas de la visita / resumen). */
export function intakeSummaryLines(i: Pick<Intake, "answers" | "photos" | "mode" | "linkLabel">): string[] {
  const a = i.answers;
  const L: string[] = [];
  const add = (label: string, value: unknown) => {
    const s = value === undefined || value === null ? "" : String(value).trim();
    if (s) L.push(`${label}: ${s}`);
  };
  add("Tipo de inmueble", PROPERTY_LABELS[a.propertyType]);
  add("Comercializador", a.utility);
  add("Estrato", a.stratum);
  add("Consumo mensual", positive(a.kwhMonth) ? `${a.kwhMonth} kWh` : "");
  add("Factura mensual", positive(a.billCOP) ? `$${Math.round(a.billCOP!).toLocaleString("es-CO")}` : "");
  add("Servicio eléctrico", SERVICE_LABELS[a.service]);
  if (a.mainBreakerAmps !== undefined) add("Breaker principal", `${a.mainBreakerAmps} A`);
  add("Polos libres / tablero", a.panelFreePoles);
  if (a.grounding !== "nose") add("Puesta a tierra", GROUNDING_LABELS[a.grounding]);
  if (a.meter !== "nose") add("Medidor", METER_LABELS[a.meter]);
  add("Cubierta", ROOF_KIND_LABELS[a.roofType]);
  add("Área disponible", positive(a.roofAreaM2) ? `${a.roofAreaM2} m²` : "");
  add("Orientación", a.orientation);
  if (a.shading !== "nose") add("Sombras", SHADE_LABELS[a.shading]);
  add("Pisos", positive(a.floors));
  add("Distancia paneles → inversor", positive(a.panelToInverterM) ? `${a.panelToInverterM} m` : "");
  add("Distancia inversor → tablero", positive(a.inverterToBoardM) ? `${a.inverterToBoardM} m` : "");
  add("Objetivo", GOAL_LABELS[a.goal]);
  if (a.battery !== "nose") add("Baterías", a.battery === "si" ? "Sí le interesan" : "No");
  add("Planea sumar", a.futureLoads.join(", "));
  add("Presupuesto", a.budget);
  add("Cuándo", TIMING_LABELS[a.timing]);
  add("Comentarios", a.notes);
  return L;
}

/** Completa lo que el cliente dejó vacío con lo leído en el recibo.
 *  Si el recibo trae kWh, la cotización usa ese número. */
export function applyReceiptToAnswers(
  answers: IntakeAnswers,
  receipt: EnergyBill | null | undefined,
  service?: "monofasico" | "bifasico" | "trifasico" | null
): { answers: IntakeAnswers; note: string } {
  if (!receipt) return { answers, note: "" };
  const next = { ...answers };
  const kwh = consumptionForQuote(receipt);
  const typed = positive(answers.kwhMonth);
  let note = "";
  if (kwh > 0) {
    if (typed && Math.abs(typed - kwh) > Math.max(5, typed * 0.08)) {
      note = `El cliente escribió ${typed} kWh; el recibo indica ${kwh} kWh. Se cotiza con el recibo.`;
    }
    next.kwhMonth = kwh;
  }
  if (!positive(next.billCOP) && receipt.totalCOP > 0) next.billCOP = receipt.totalCOP;
  if (!next.utility.trim() && receipt.utility) next.utility = receipt.utility;
  if (!next.stratum.trim() && receipt.stratum) next.stratum = receipt.stratum;
  if (!next.address.trim() && receipt.address) next.address = receipt.address;
  if (!next.city.trim()) {
    const city = cityFromEnergyBill(receipt);
    if (city) next.city = city;
  }
  if (next.service === "nose" && service) next.service = service;
  if (note) next.notes = [answers.notes, note].filter(Boolean).join("\n");
  return { answers: next, note };
}

/** Arma el recibo de la visita: la lectura manda; si no hubo, quedan los datos escritos. */
export function energyBillFromIntake(intake: Pick<Intake, "answers" | "photos" | "receipt">): EnergyBill {
  const a = intake.answers;
  const bills = intake.photos.filter((p) => p.kind === "factura");
  const photos = bills.map((p) => ({ id: p.id, dataUrl: p.dataUrl, fileName: p.name }));
  const typedKwh = positive(a.kwhMonth) ?? 0;
  const typedCop = positive(a.billCOP) ?? 0;
  const read = intake.receipt;
  const fromRead = read ? consumptionForQuote(read) : 0;
  if (read && (fromRead > 0 || read.totalCOP > 0 || read.utility || read.address)) {
    const tariff = tariffForQuote(read);
    return {
      ...emptyEnergyBill(),
      ...read,
      photos,
      utility: read.utility || a.utility,
      stratum: read.stratum || a.stratum,
      address: read.address || [a.address, a.city].filter(Boolean).join(", "),
      consumptionKWh: read.consumptionKWh || typedKwh,
      average6MonthsKWh: read.average6MonthsKWh || read.consumptionKWh || typedKwh,
      totalCOP: read.totalCOP || Math.round(typedCop),
      effectiveTariffCOPPerKWh:
        tariff || (typedKwh > 0 && typedCop > 0 ? Math.round(typedCop / typedKwh) : 0),
      extras: [
        "Leído de la foto del recibo que envió el cliente.",
        read.extras,
      ]
        .filter(Boolean)
        .join(" "),
      analyzedAt: read.analyzedAt || new Date().toISOString(),
    };
  }
  return {
    ...emptyEnergyBill(),
    utility: a.utility,
    stratum: a.stratum,
    address: [a.address, a.city].filter(Boolean).join(", "),
    consumptionKWh: typedKwh,
    average6MonthsKWh: typedKwh,
    totalCOP: Math.round(typedCop),
    effectiveTariffCOPPerKWh: typedKwh > 0 && typedCop > 0 ? Math.round(typedCop / typedKwh) : 0,
    photos,
    extras: photos.length
      ? "El recibo quedó adjunto, pero no se pudo leer. Los números son los que escribió el cliente. La tarifa, si se calculó, incluye impuestos y alumbrado."
      : "Datos escritos por el cliente. La tarifa, si se calculó, incluye impuestos y alumbrado.",
    analyzedAt: new Date().toISOString(),
  };
}

/** Pasa las respuestas a una visita preliminar (se completa en campo). */
export function intakeToVisit(intake: Intake): SiteVisit {
  const a = intake.answers;
  const base = emptySiteVisit();
  const fieldPhotos = intake.photos.filter((p) => p.kind !== "factura");
  const energyBill = energyBillFromIntake(intake);

  const toConfirm = intakeToConfirm(a, intake.photos);
  const lines = intakeSummaryLines(intake);
  const notes = [
    `FORMULARIO ${intake.mode === "tecnico" ? "TÉCNICO (aliado)" : "DEL CLIENTE"} · sin visita técnica aún${
      intake.linkLabel ? ` · enlace: ${intake.linkLabel}` : ""
    }`,
    ...lines,
    toConfirm.length ? `\nPOR CONFIRMAR EN LA VISITA:\n- ${toConfirm.join("\n- ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  return {
    ...base,
    clientName: a.name.trim(),
    visitDate: intake.createdAt.slice(0, 10),
    technician: "",
    location: [a.address.trim(), a.city.trim()].filter(Boolean).join(", "),
    lat: a.lat,
    lon: a.lon,
    gridType: a.service === "nose" ? base.gridType : GRID_FROM_SERVICE[a.service],
    mainBreakerAmps: a.mainBreakerAmps ?? 0,
    panelSpace: a.panelFreePoles,
    groundingStatus: a.grounding === "nose" ? base.groundingStatus : a.grounding,
    meterType: a.meter === "nose" ? base.meterType : a.meter,
    roofType: a.roofType === "nose" ? base.roofType : a.roofType,
    orientation: a.orientation || base.orientation,
    usefulAreaM2: positive(a.roofAreaM2) ?? 0,
    shading: a.shading === "nose" ? base.shading : a.shading,
    dcRunM: positive(a.panelToInverterM) ?? base.dcRunM,
    acRunM: positive(a.inverterToBoardM) ?? base.acRunM,
    needLifeline: (a.floors ?? 0) >= 3,
    notes,
    extraNotes: a.notes,
    photos: fieldPhotos.slice(0, 6).map((p) => ({
      id: p.id,
      dataUrl: p.dataUrl,
      name: `${p.kind} · ${p.name}`,
    })),
    energyBill,
    origin: "cliente",
    intakeId: intake.id,
    contactPhone: a.phone,
    contactEmail: a.email,
    toConfirm,
    updatedAt: new Date().toISOString(),
  };
}

/** Lead del pipeline que nace con la solicitud. */
export function intakeToLead(intake: Intake): CommercialLead {
  const a = intake.answers;
  const kwp = intakeEstimatedKwp(a);
  const today = intake.createdAt.slice(0, 10);
  return {
    id: intake.leadId,
    clientName: a.name.trim(),
    contact: a.name.trim(),
    phone: a.phone.trim(),
    email: a.email.trim(),
    city: a.city.trim(),
    siteName: a.address.trim(),
    kwp: kwp ? String(kwp) : "",
    source: intake.mode === "tecnico" ? "aliado" : "web",
    owner: "",
    estimatedValue: 0,
    stage: "lead",
    nextAction: "Llamar y revisar el formulario que envió",
    nextActionDate: today,
    notes: [
      `Formulario por enlace${intake.linkLabel ? ` (${intake.linkLabel})` : ""}.`,
      kwp ? `Sistema estimado por consumo: ~${kwp} kWp.` : "",
      ...intakeSummaryLines(intake).slice(0, 8),
    ]
      .filter(Boolean)
      .join("\n"),
    lostReason: "",
    visitId: intake.visitId,
    intakeId: intake.id,
    updatedAt: new Date().toISOString(),
  };
}

/** Mensaje para pedirle al cliente lo que falta para cotizar. */
export function intakeFollowUpMessage(intake: {
  answers: IntakeAnswers;
  photos: Pick<IntakePhoto, "kind">[];
}): string {
  const missing = intakeToConfirm(intake.answers, intake.photos).filter(
    (m) =>
      !m.startsWith("Breaker") &&
      !m.startsWith("Estado de la puesta") &&
      !m.startsWith("Tipo de medidor")
  );
  const first = intake.answers.name.trim().split(/\s+/)[0] || "";
  if (!missing.length) {
    return `Hola ${first}, gracias por llenar el formulario. Ya tenemos lo básico para armar tu cotización preliminar. Te escribo en breve.`;
  }
  return [
    `Hola ${first}, gracias por llenar el formulario de Genera Solutions.`,
    "Para dejar tu cotización lo más precisa posible, nos ayudas con:",
    ...missing.map((m) => `• ${m}`),
    "Puedes responder por aquí. Lo que no sepas lo revisamos en la visita técnica.",
  ].join("\n");
}
