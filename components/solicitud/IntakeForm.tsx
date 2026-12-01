"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Send,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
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
  UTILITY_OPTIONS,
  emptyIntakeAnswers,
  intakeBlockers,
  isValidEmail,
  isValidPhone,
  type GoalKind,
  type GroundingKind,
  type IntakeAnswers,
  type IntakeMode,
  type IntakePhoto,
  type IntakePhotoKind,
  type MeterKind,
  type PropertyType,
  type RoofKind,
  type ServiceType,
  type ShadeKind,
  type TimingKind,
} from "@/lib/intake";
import { prepareIntakePhotos } from "@/lib/intake-photo";

const SiteMapPicker = dynamic(
  () => import("@/components/SiteMapPicker").then((m) => m.SiteMapPicker),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-2xl bg-[#e8e2d2]" /> }
);

const input =
  "w-full rounded-xl border border-[#d8d2c4] bg-white px-3.5 py-3 text-base text-[#12241c] placeholder:text-[#9aa59f] focus:border-[#2d6a4f] focus:outline-none focus:ring-2 focus:ring-[#2d6a4f]/20";

const STEPS = [
  "Tú y el lugar",
  "Tu consumo",
  "Instalación eléctrica",
  "Techo o terreno",
  "Distancias",
  "Qué buscas",
] as const;

const ORIENTATIONS = ["Norte", "Sur", "Este", "Oeste", "Plano (sin inclinación)", "No sé"];

function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <label
      className="block space-y-1.5"
      onClick={(e) => {
        // Grupos de botones: tocar el título no debe activar el primer botón.
        if (!e.currentTarget.querySelector("input,select,textarea")) e.preventDefault();
      }}
    >
      <span className="block text-sm font-semibold text-[#12241c]">
        {label}
        {required ? <span className="text-[#c2410c]"> *</span> : null}
      </span>
      {children}
      {hint ? <span className="block text-xs leading-relaxed text-[#5b6a63]">{hint}</span> : null}
    </label>
  );
}

function Choice<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`rounded-full border px-3.5 py-2 text-sm font-medium transition ${
            value === o.id
              ? "border-[#12241c] bg-[#12241c] text-white"
              : "border-[#d8d2c4] bg-white text-[#12241c] hover:border-[#12241c]/50"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function entries<T extends string>(labels: Record<T, string>): { id: T; label: string }[] {
  return (Object.keys(labels) as T[]).map((id) => ({ id, label: labels[id] }));
}

function NumberInput({
  value,
  onChange,
  placeholder,
  suffix,
  step = "any",
}: {
  value: number | undefined;
  onChange: (n: number | undefined) => void;
  placeholder?: string;
  suffix?: string;
  step?: string;
}) {
  return (
    <div className="relative">
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(e) => {
          const n = e.target.value === "" ? undefined : Number(e.target.value);
          onChange(n !== undefined && Number.isFinite(n) && n >= 0 ? n : undefined);
        }}
        className={`${input} ${suffix ? "pr-14" : ""}`}
      />
      {suffix ? (
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[#5b6a63]">
          {suffix}
        </span>
      ) : null}
    </div>
  );
}

/** Distancia en metros o en pasos (1 paso ≈ 0,75 m). */
function DistanceInput({
  value,
  onChange,
}: {
  value: number | undefined;
  onChange: (meters: number | undefined) => void;
}) {
  const [unit, setUnit] = useState<"m" | "pasos">("m");
  const [text, setText] = useState(value ? String(value) : "");
  const emit = (t: string, u: "m" | "pasos") => {
    const n = Number(t.replace(",", "."));
    if (!t || !Number.isFinite(n) || n <= 0) return onChange(undefined);
    onChange(u === "pasos" ? Math.round(n * 0.75 * 10) / 10 : n);
  };
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          placeholder="Ej. 12"
          onChange={(e) => {
            setText(e.target.value);
            emit(e.target.value, unit);
          }}
          className={input}
        />
        <div className="flex shrink-0 overflow-hidden rounded-xl border border-[#d8d2c4] bg-white text-sm font-medium">
          {(["m", "pasos"] as const).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => {
                setUnit(u);
                emit(text, u);
              }}
              className={`px-3.5 ${unit === u ? "bg-[#12241c] text-white" : "text-[#12241c]"}`}
            >
              {u === "m" ? "metros" : "pasos"}
            </button>
          ))}
        </div>
      </div>
      {unit === "pasos" && value ? (
        <p className="text-xs text-[#5b6a63]">≈ {value} metros (un paso normal mide unos 75 cm)</p>
      ) : null}
      <button
        type="button"
        onClick={() => {
          setText("");
          onChange(undefined);
        }}
        className="text-xs font-medium text-[#2d6a4f] underline underline-offset-2"
      >
        No sé, que lo midan en la visita
      </button>
    </div>
  );
}

function PhotoSlot({
  kind,
  label,
  hint,
  photos,
  setPhotos,
  allowPdf,
}: {
  kind: IntakePhotoKind;
  label: string;
  hint?: ReactNode;
  photos: IntakePhoto[];
  setPhotos: (fn: (prev: IntakePhoto[]) => IntakePhoto[]) => void;
  allowPdf?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mine = photos.filter((p) => p.kind === kind);
  const max = PHOTO_LIMITS[kind];

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError("");
    try {
      const room = max - mine.length;
      const added: IntakePhoto[] = [];
      for (const file of Array.from(files)) {
        if (added.length >= room) break;
        const urls = await prepareIntakePhotos(file, room - added.length);
        for (const dataUrl of urls) {
          if (added.length >= room) break;
          added.push({ id: crypto.randomUUID(), kind, name: file.name.slice(0, 50), dataUrl });
        }
      }
      setPhotos((prev) => [...prev, ...added]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar el archivo.");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }

  return (
    <div className="space-y-2">
      <div className="text-sm font-semibold text-[#12241c]">{label}</div>
      <div className="flex flex-wrap gap-2">
        {mine.map((p) => (
          <div key={p.id} className="relative h-20 w-20 overflow-hidden rounded-xl border border-[#d8d2c4]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.dataUrl} alt={label} className="h-full w-full object-cover" />
            <button
              type="button"
              aria-label="Quitar foto"
              onClick={() => setPhotos((prev) => prev.filter((x) => x.id !== p.id))}
              className="absolute right-1 top-1 rounded-full bg-black/65 p-1 text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        ))}
        {mine.length < max ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => ref.current?.click()}
            className="flex h-20 min-w-20 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-[#b9b2a0] px-3 text-xs font-medium text-[#4d5c55] hover:border-[#2d6a4f] hover:text-[#2d6a4f]"
          >
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            {busy ? "Cargando…" : mine.length ? "Agregar otra" : allowPdf ? "Foto o PDF" : "Agregar foto"}
          </button>
        ) : null}
      </div>
      <input
        ref={ref}
        type="file"
        accept={allowPdf ? "image/*,application/pdf" : "image/*"}
        multiple={max > 1}
        className="hidden"
        onChange={(e) => void onFiles(e.target.files)}
      />
      {hint ? <p className="text-xs leading-relaxed text-[#5b6a63]">{hint}</p> : null}
      {error ? <p className="text-xs font-medium text-[#b91c1c]">{error}</p> : null}
    </div>
  );
}

function DistanceDiagram() {
  return (
    <svg viewBox="0 0 360 120" className="w-full" role="img" aria-label="Paneles, inversor y tablero eléctrico">
      <rect x="0" y="0" width="360" height="120" rx="14" fill="#efe9d9" />
      <g stroke="#12241c" strokeWidth="2" fill="none">
        <path d="M18 48 L66 24 L114 48 Z" fill="#fff" />
        <rect x="30" y="48" width="72" height="42" fill="#fff" />
        <rect x="150" y="38" width="46" height="34" rx="6" fill="#fff" />
        <rect x="278" y="30" width="44" height="58" rx="5" fill="#fff" />
      </g>
      <g fill="#2d6a4f">
        <rect x="42" y="30" width="22" height="9" rx="2" transform="rotate(-24 42 30)" />
        <rect x="68" y="20" width="22" height="9" rx="2" transform="rotate(-24 68 20)" />
      </g>
      <path d="M114 44 C128 44 134 55 150 55" stroke="#c2410c" strokeWidth="3" fill="none" strokeDasharray="6 5" />
      <path d="M196 55 C230 55 244 59 278 59" stroke="#c2410c" strokeWidth="3" fill="none" strokeDasharray="6 5" />
      <g fontFamily="sans-serif" fontSize="11" fill="#12241c" textAnchor="middle">
        <text x="66" y="108">Paneles (techo)</text>
        <text x="173" y="92">Inversor</text>
        <text x="300" y="108">Tablero eléctrico</text>
        <text x="132" y="36" fill="#c2410c" fontWeight="700">A</text>
        <text x="237" y="48" fill="#c2410c" fontWeight="700">B</text>
      </g>
    </svg>
  );
}

type Props = {
  token: string;
  mode: IntakeMode;
  label: string;
  prefillName?: string;
};

export function IntakeForm({ token, mode, prefillName }: Props) {
  const technical = mode === "tecnico";
  const draftKey = `genera.intake.draft.${token}`;
  const [step, setStep] = useState(0);
  const [a, setA] = useState<IntakeAnswers>(() => emptyIntakeAnswers(prefillName || ""));
  const [photos, setPhotos] = useState<IntakePhoto[]>([]);
  const [showMap, setShowMap] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState("");
  const [stepError, setStepError] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [done, setDone] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const topRef = useRef<HTMLDivElement>(null);

  // Recupera un borrador si el cliente recargó la página.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<IntakeAnswers>;
        setA((prev) => ({ ...prev, ...parsed, consent: false }));
      }
    } catch {
      /* sin borrador */
    }
  }, [draftKey]);

  useEffect(() => {
    if (done) return;
    try {
      localStorage.setItem(draftKey, JSON.stringify(a));
    } catch {
      /* almacenamiento lleno o bloqueado */
    }
  }, [a, draftKey, done]);

  const set = <K extends keyof IntakeAnswers>(key: K, value: IntakeAnswers[K]) =>
    setA((prev) => ({ ...prev, [key]: value }));

  const blockers = useMemo(() => intakeBlockers(a, photos), [a, photos]);

  function stepProblems(i: number): string {
    if (i === 0) {
      if (a.name.trim().length < 2) return "Escribe tu nombre.";
      if (!isValidPhone(a.phone)) return "Escribe un teléfono o WhatsApp válido.";
      if (!isValidEmail(a.email)) return "El correo no parece válido (o déjalo vacío).";
      if (a.city.trim().length < 2) return "Escribe la ciudad o municipio.";
    }
    if (i === 1) {
      const hasBill = photos.some((p) => p.kind === "factura");
      if (!(a.kwhMonth && a.kwhMonth > 0) && !(a.billCOP && a.billCOP > 0) && !hasBill) {
        return "Cuéntanos tu consumo: kWh, valor de la factura, o sube una foto del recibo.";
      }
    }
    return "";
  }

  function go(next: number) {
    if (next > step) {
      const problem = stepProblems(step);
      if (problem) {
        setStepError(problem);
        return;
      }
    }
    setStepError("");
    setStep(next);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function locate() {
    if (!navigator.geolocation) {
      setLocError("Tu navegador no permite ubicación. Márcala en el mapa.");
      return;
    }
    setLocating(true);
    setLocError("");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setA((prev) => ({
          ...prev,
          lat: Math.round(pos.coords.latitude * 1e6) / 1e6,
          lon: Math.round(pos.coords.longitude * 1e6) / 1e6,
        }));
        setLocating(false);
      },
      () => {
        setLocError("No pudimos obtener tu ubicación. Puedes marcarla en el mapa.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  }

  async function send() {
    if (blockers.length) {
      setSendError(`Falta: ${blockers.join(" · ")}`);
      return;
    }
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/solicitudes/enviar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          answers: a,
          website: honeypot,
          photos: photos.map(({ kind, name, dataUrl }) => ({ kind, name, dataUrl })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || "No se pudo enviar. Intenta de nuevo.");
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* nada */
      }
      setDone(true);
      topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "No se pudo enviar.");
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-5 px-6 py-12 text-center">
        <BrandLogo height={44} />
        <CheckCircle2 className="h-14 w-14 text-[#2d6a4f]" />
        <h1 className="text-2xl font-bold text-[#12241c]">¡Recibimos tu información!</h1>
        <p className="text-[#3f4f48]">
          Gracias, {a.name.split(" ")[0]}. Con lo que nos contaste preparamos una{" "}
          <strong>cotización preliminar</strong> y te escribiremos al {a.phone} muy pronto.
        </p>
        <p className="rounded-2xl bg-[#efe9d9] px-4 py-3 text-sm text-[#4d5c55]">
          La cotización final se confirma después de la visita de nuestro técnico, que
          verifica medidas, techo y tablero en sitio.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 pb-24 pt-6 sm:px-6">
      <div ref={topRef} />
      <header className="mb-5 flex items-center justify-between">
        <BrandLogo height={38} />
        {technical ? (
          <span className="rounded-full bg-[#12241c] px-3 py-1 text-xs font-semibold text-white">
            Modo técnico
          </span>
        ) : null}
      </header>

      <div className="mb-5 space-y-2">
        <h1 className="text-xl font-bold text-[#12241c]">
          {technical
            ? "Datos del proyecto para cotizar"
            : "Cuéntanos de tu proyecto solar"}
        </h1>
        <p className="text-sm leading-relaxed text-[#4d5c55]">
          {technical
            ? "Completa lo que conozcas del sitio. Lo que no tengas, déjalo vacío: lo confirmamos en la visita."
            : "Son unas preguntas sencillas (unos 5 minutos). Si algo no lo sabes, no te preocupes: lo revisamos en la visita técnica. La cotización será preliminar."}        </p>
        <div className="flex gap-1.5 pt-1">
          {STEPS.map((s, i) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full ${i <= step ? "bg-[#2d6a4f]" : "bg-[#d8d2c4]"}`}
            />
          ))}
        </div>
        <p className="text-xs font-semibold uppercase tracking-wide text-[#2d6a4f]">
          Paso {step + 1} de {STEPS.length} · {STEPS[step]}
        </p>
      </div>

      <div className="space-y-5 rounded-3xl border border-[#e0dac9] bg-[#fbfaf6] p-4 shadow-sm sm:p-6">
        {step === 0 ? (
          <>
            <Field label="Tu nombre completo" required>
              <input className={input} value={a.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" />
            </Field>
            <Field label="WhatsApp o teléfono" required hint="Solo lo usamos para enviarte la cotización.">
              <input className={input} type="tel" inputMode="tel" value={a.phone} onChange={(e) => set("phone", e.target.value)} autoComplete="tel" />
            </Field>
            <Field label="Correo electrónico (opcional)">
              <input className={input} type="email" value={a.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" />
            </Field>
            <Field label="Ciudad o municipio" required>
              <input className={input} value={a.city} onChange={(e) => set("city", e.target.value)} autoComplete="address-level2" />
            </Field>
            <Field label="Dirección o barrio donde iría el sistema">
              <input className={input} value={a.address} onChange={(e) => set("address", e.target.value)} autoComplete="street-address" />
            </Field>
            <Field label="¿Qué tipo de lugar es?">
              <Choice<PropertyType> value={a.propertyType} onChange={(v) => set("propertyType", v)} options={entries(PROPERTY_LABELS)} />
            </Field>
            <div className="space-y-2 rounded-2xl bg-[#efe9d9] p-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#12241c]">
                <MapPin className="h-4 w-4" /> Ubicación exacta (opcional, pero ayuda mucho)
              </div>
              <p className="text-xs text-[#5b6a63]">
                Con la ubicación calculamos cuánto sol recibe tu techo.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={locate} disabled={locating} className="inline-flex items-center gap-1.5 rounded-xl bg-[#12241c] px-3.5 py-2 text-sm font-medium text-white disabled:opacity-60">
                  {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                  Estoy en el lugar: usar mi ubicación
                </button>
                <button type="button" onClick={() => setShowMap((v) => !v)} className="rounded-xl border border-[#12241c]/25 bg-white px-3.5 py-2 text-sm font-medium text-[#12241c]">
                  {showMap ? "Ocultar mapa" : "Marcar en el mapa"}
                </button>
              </div>
              {a.lat !== undefined && a.lon !== undefined ? (
                <p className="text-xs font-medium text-[#2d6a4f]">
                  ✓ Ubicación guardada ({a.lat.toFixed(4)}, {a.lon.toFixed(4)})
                </p>
              ) : null}
              {locError ? <p className="text-xs font-medium text-[#b91c1c]">{locError}</p> : null}
              {showMap ? (
                <div className="overflow-hidden rounded-2xl">
                  <SiteMapPicker lat={a.lat} lon={a.lon} onPick={(lat, lon) => setA((p) => ({ ...p, lat, lon }))} />
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {step === 1 ? (
          <>
            <div className="rounded-2xl bg-[#efe9d9] p-3.5">
              <PhotoSlot
                kind="factura"
                label="Foto o PDF de tu recibo de luz (lo más fácil)"
                hint="Al enviar, leemos esta foto y pasamos consumo, tarifa y empresa a la cotización. Si la subes, puedes saltarte los datos de abajo."
                photos={photos}
                setPhotos={setPhotos}
                allowPdf
              />
            </div>
            <Field label="Consumo mensual" hint="Aparece en el recibo como “Consumo kWh”. Si tienes varios meses, escribe el promedio.">
              <NumberInput value={a.kwhMonth} onChange={(n) => set("kwhMonth", n)} suffix="kWh" placeholder="Ej. 350" />
            </Field>
            <Field label="Valor de la factura mensual" hint="Lo que pagas aproximadamente cada mes.">
              <NumberInput value={a.billCOP} onChange={(n) => set("billCOP", n)} suffix="COP" placeholder="Ej. 280000" step="1000" />
            </Field>
            <Field label="¿Quién te cobra la luz?">
              <select className={input} value={a.utility} onChange={(e) => set("utility", e.target.value)}>
                <option value="">No sé / no aparece</option>
                {UTILITY_OPTIONS.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </Field>
            <Field label="Estrato (si aplica)">
              <Choice<string>
                value={a.stratum}
                onChange={(v) => set("stratum", v)}
                options={[...["1", "2", "3", "4", "5", "6"].map((s) => ({ id: s, label: s })), { id: "", label: "No aplica / no sé" }]}
              />
            </Field>
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Field
              label="¿Tu conexión eléctrica es…?"
              hint="Casas y apartamentos normalmente son monofásicos (un solo cable de fase). Negocios grandes suelen ser trifásicos. Si dudas, elige “No sé”: está en el recibo o lo verificamos en la visita."
            >
              <Choice<ServiceType> value={a.service} onChange={(v) => set("service", v)} options={entries(SERVICE_LABELS)} />
            </Field>
            <PhotoSlot
              kind="tablero"
              label="Foto del tablero eléctrico (la caja con los breakers)"
              hint="Abre la tapa y toma una foto de frente. Nos dice si hay espacio y en qué estado está."
              photos={photos}
              setPhotos={setPhotos}
            />
            <PhotoSlot
              kind="medidor"
              label="Foto del medidor (el contador de luz)"
              hint="Una foto donde se lea el número y el tipo de medidor."
              photos={photos}
              setPhotos={setPhotos}
            />
            {technical ? (
              <div className="space-y-4 rounded-2xl border border-dashed border-[#12241c]/30 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#12241c]">Datos técnicos</p>
                <Field label="Breaker principal">
                  <NumberInput value={a.mainBreakerAmps} onChange={(n) => set("mainBreakerAmps", n)} suffix="A" placeholder="Ej. 60" />
                </Field>
                <Field label="Espacios libres en el tablero" hint="Ej. “4 polos libres”.">
                  <input className={input} value={a.panelFreePoles} onChange={(e) => set("panelFreePoles", e.target.value)} />
                </Field>
                <Field label="Puesta a tierra">
                  <Choice<GroundingKind> value={a.grounding} onChange={(v) => set("grounding", v)} options={entries(GROUNDING_LABELS)} />
                </Field>
                <Field label="Tipo de medidor">
                  <Choice<MeterKind> value={a.meter} onChange={(v) => set("meter", v)} options={entries(METER_LABELS)} />
                </Field>
              </div>
            ) : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Field label="¿Dónde irían los paneles? ¿Cómo es la cubierta?">
              <Choice<RoofKind> value={a.roofType} onChange={(v) => set("roofType", v)} options={entries(ROOF_KIND_LABELS)} />
            </Field>
            <AreaField a={a} set={set} />
            <Field label="¿Hacia dónde mira el techo?" hint="Si no sabes, elige “No sé”: lo verificamos con tu ubicación.">
              <Choice<string> value={a.orientation || "No sé"} onChange={(v) => set("orientation", v === "No sé" ? "" : v)} options={ORIENTATIONS.map((o) => ({ id: o, label: o }))} />
            </Field>
            <Field label="¿Hay sombras sobre esa zona?" hint="Árboles, edificios, tanques o paredes altas que tapen el sol.">
              <Choice<ShadeKind> value={a.shading} onChange={(v) => set("shading", v)} options={entries(SHADE_LABELS)} />
            </Field>
            <Field label="¿Cuántos pisos tiene la construcción?">
              <NumberInput value={a.floors} onChange={(n) => set("floors", n)} placeholder="Ej. 2" step="1" />
            </Field>
            <PhotoSlot
              kind="techo"
              label="Fotos del techo o terreno (hasta 4)"
              hint="Una general desde afuera y otras de la zona donde irían los paneles."
              photos={photos}
              setPhotos={setPhotos}
            />
          </>
        ) : null}

        {step === 4 ? (
          <>
            <div className="space-y-2">
              <DistanceDiagram />
              <p className="text-sm leading-relaxed text-[#3f4f48]">
                Estas distancias definen cuánto cable se necesita y son clave para el precio. Aproximado está bien.
                Si no tienes cinta métrica, cuenta pasos.
              </p>
            </div>
            <Field
              label="A · Del techo (paneles) al inversor"
              hint="Distancia que recorrería el cable desde donde irían los paneles hasta donde se pondría el inversor (cuarto, patio o pared cercana al tablero)."
            >
              <DistanceInput value={a.panelToInverterM} onChange={(n) => set("panelToInverterM", n)} />
            </Field>
            <Field
              label="B · Del inversor al tablero eléctrico"
              hint="Distancia desde el inversor hasta el tablero principal donde llega la luz."
            >
              <DistanceInput value={a.inverterToBoardM} onChange={(n) => set("inverterToBoardM", n)} />
            </Field>
          </>
        ) : null}

        {step === 5 ? (
          <>
            <Field label="¿Qué te gustaría lograr?">
              <Choice<GoalKind> value={a.goal} onChange={(v) => set("goal", v)} options={entries(GOAL_LABELS)} />
            </Field>
            <Field label="¿Te interesan baterías para tener energía cuando se va la luz?">
              <Choice<"si" | "no" | "nose"> value={a.battery} onChange={(v) => set("battery", v)} options={[{ id: "si", label: "Sí" }, { id: "no", label: "No" }, { id: "nose", label: "No sé" }]} />
            </Field>
            <Field label="¿Piensas sumar alguno de estos consumos?">
              <div className="flex flex-wrap gap-2">
                {FUTURE_LOAD_OPTIONS.map((o) => {
                  const on = a.futureLoads.includes(o);
                  return (
                    <button
                      key={o}
                      type="button"
                      onClick={() => set("futureLoads", on ? a.futureLoads.filter((x) => x !== o) : [...a.futureLoads, o])}
                      className={`rounded-full border px-3.5 py-2 text-sm font-medium ${on ? "border-[#2d6a4f] bg-[#2d6a4f] text-white" : "border-[#d8d2c4] bg-white text-[#12241c]"}`}
                    >
                      {o}
                    </button>
                  );
                })}
              </div>
            </Field>
            <Field label="¿Qué presupuesto tienes pensado?" hint="Solo para recomendarte la opción adecuada.">
              <Choice<string> value={a.budget} onChange={(v) => set("budget", v)} options={BUDGET_OPTIONS.map((b) => ({ id: b, label: b }))} />
            </Field>
            <Field label="¿Para cuándo lo quieres?">
              <Choice<TimingKind> value={a.timing} onChange={(v) => set("timing", v)} options={entries(TIMING_LABELS)} />
            </Field>
            <Field label="¿Algo más que debamos saber?">
              <textarea className={`${input} min-h-24`} value={a.notes} onChange={(e) => set("notes", e.target.value)} />
            </Field>
            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="absolute left-[-9999px] h-0 w-0 opacity-0"
              aria-hidden="true"
            />
            <label className="flex items-start gap-2.5 rounded-2xl bg-[#efe9d9] p-3.5 text-sm text-[#3f4f48]">
              <input type="checkbox" checked={a.consent} onChange={(e) => set("consent", e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#2d6a4f]" />
              <span>
                Autorizo a Genera Solutions SAS a usar estos datos para contactarme y elaborar mi cotización.
              </span>
            </label>
            {blockers.length ? (
              <p className="rounded-xl bg-[#fff4e5] px-3 py-2 text-xs font-medium text-[#9a3412]">
                Antes de enviar: {blockers.join(" · ")}
              </p>
            ) : null}
            {sendError ? <p className="text-sm font-medium text-[#b91c1c]">{sendError}</p> : null}
          </>
        ) : null}

        {stepError ? <p className="text-sm font-medium text-[#b91c1c]">{stepError}</p> : null}
      </div>

      <div className="mt-5 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => go(step - 1)}
          disabled={step === 0}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#12241c]/20 bg-white px-4 py-3 text-sm font-medium text-[#12241c] disabled:invisible"
        >
          <ArrowLeft className="h-4 w-4" /> Atrás
        </button>
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            onClick={() => go(step + 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#12241c] px-5 py-3 text-sm font-semibold text-white"
          >
            Siguiente <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void send()}
            disabled={sending}
            className="inline-flex items-center gap-2 rounded-xl bg-[#2d6a4f] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {sending
              ? photos.some((p) => p.kind === "factura")
                ? "Leyendo el recibo…"
                : "Enviando…"
              : "Enviar mi información"}
          </button>
        )}
      </div>
    </div>
  );
}

/** Área disponible: directa o con calculadora largo × ancho. */
function AreaField({
  a,
  set,
}: {
  a: IntakeAnswers;
  set: <K extends keyof IntakeAnswers>(key: K, value: IntakeAnswers[K]) => void;
}) {
  const [largo, setLargo] = useState("");
  const [ancho, setAncho] = useState("");
  function calc(l: string, w: string) {
    const area = Number(l.replace(",", ".")) * Number(w.replace(",", "."));
    if (Number.isFinite(area) && area > 0) set("roofAreaM2", Math.round(area));
  }
  return (
    <Field
      label="¿Qué área libre hay para paneles?"
      hint="Solo la parte despejada del techo o terreno. Aproximado está bien; también puedes calcularla abajo."
    >
      <div className="space-y-2">
        <NumberInput value={a.roofAreaM2} onChange={(n) => set("roofAreaM2", n)} suffix="m²" placeholder="Ej. 30" />
        <div className="flex items-center gap-2 text-sm text-[#4d5c55]">
          <span>o mide:</span>
          <input className={`${input} !w-24 !py-2`} inputMode="decimal" placeholder="largo m" value={largo} onChange={(e) => { setLargo(e.target.value); calc(e.target.value, ancho); }} />
          <span>×</span>
          <input className={`${input} !w-24 !py-2`} inputMode="decimal" placeholder="ancho m" value={ancho} onChange={(e) => { setAncho(e.target.value); calc(largo, e.target.value); }} />
        </div>
      </div>
    </Field>
  );
}
