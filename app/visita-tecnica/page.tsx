"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Calculator,
  Camera,
  CheckCircle2,
  ChevronDown,
  Circle,
  ClipboardCheck,
  History,
  Plus,
  Printer,
  Save,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SiteMapPicker } from "@/components/SiteMapPicker";
import {
  CANAL_LABELS,
  GRID_LABELS,
  ROOF_LABELS,
  compressVisitPhoto,
  emptySiteVisit,
  loadStoredSiteVisit,
  saveStoredSiteVisit,
  type CanalType,
  type GridType,
  type RoofCoverType,
  type SiteVisit,
} from "@/lib/site-visit";
import {
  OPEN_VISIT_KEY,
  getSavedVisit,
  loadSavedVisits,
  saveVisitSnapshot,
  type SavedVisit,
} from "@/lib/saved-visits";
import {
  OPEN_LEAD_KEY,
  attachVisitToLead,
  loadLeads,
  persistLeadsCloud,
  pinOpenLead,
} from "@/lib/pipeline";
import { takeNewFlag } from "@/lib/os-command";
import { EnergyBillPanel } from "@/components/EnergyBillPanel";
import { IntakePanel } from "@/components/visita/IntakePanel";
import { emptyEnergyBill } from "@/lib/energy-bill";

function sortedVisits() {
  return [...loadSavedVisits()].sort(
    (a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)
  );
}

const inputClass =
  "w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5 text-sm";

export default function VisitaTecnicaPage() {
  const router = useRouter();
  const [visit, setVisit] = useState<SiteVisit>(emptySiteVisit);
  const [linked, setLinked] = useState(false);
  const [flash, setFlash] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [savedId, setSavedId] = useState<string | undefined>();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [savedVisits, setSavedVisits] = useState<SavedVisit[]>([]);
  const [recentOpen, setRecentOpen] = useState(false);
  const recentRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSavedVisits(sortedVisits());
  }, []);

  useEffect(() => {
    if (!recentOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!recentRef.current?.contains(e.target as Node)) setRecentOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRecentOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [recentOpen]);

  function openSaved(id: string) {
    setRecentOpen(false);
    const archived = getSavedVisit(id);
    if (!archived) return;
    setVisit(archived.visit);
    setLinked(archived.linked);
    setSavedId(archived.id);
    saveStoredSiteVisit({ visit: archived.visit, linked: archived.linked });
    setFlash(`Visita de ${archived.visit.clientName || "cliente sin nombre"} abierta.`);
    window.setTimeout(() => setFlash(""), 2500);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function focusSection(id: string) {
    window.dispatchEvent(new CustomEvent(OPEN_SECTION_EVENT, { detail: id }));
    window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 30);
  }

  useEffect(() => {
    if (takeNewFlag()) {
      const fresh = emptySiteVisit();
      setVisit(fresh);
      saveStoredSiteVisit({ visit: fresh, linked: false });
      setHydrated(true);
      return;
    }
    const openId = sessionStorage.getItem(OPEN_VISIT_KEY);
    if (openId) {
      sessionStorage.removeItem(OPEN_VISIT_KEY);
      const archived = getSavedVisit(openId);
      if (archived) {
        setVisit(archived.visit);
        setLinked(archived.linked);
        setSavedId(archived.id);
        saveStoredSiteVisit({
          visit: archived.visit,
          linked: archived.linked,
        });
        setHydrated(true);
        return;
      }
    }
    const fresh = emptySiteVisit();
    setVisit(fresh);
    setLinked(false);
    setSavedId(undefined);
    saveStoredSiteVisit({ visit: fresh, linked: false });
    const leadId = sessionStorage.getItem(OPEN_LEAD_KEY);
    if (leadId && !openId) {
      const lead = loadLeads().find((l) => l.id === leadId);
      if (lead) {
        setVisit((prev) => ({
          ...prev,
          clientName: lead.clientName || prev.clientName,
          location: lead.siteName || lead.city || prev.location,
        }));
      }
    }
    setHydrated(true);
  }, []);

  function persist(nextVisit = visit, nextLinked = linked) {
    saveStoredSiteVisit({ visit: nextVisit, linked: nextLinked });
  }

  function patch<K extends keyof SiteVisit>(key: K, value: SiteVisit[K]) {
    setVisit((prev) => ({ ...prev, [key]: value }));
  }

  async function saveVisit() {
    persist(visit, linked);
    try {
      const archived = saveVisitSnapshot({
        visit,
        linked,
        id: savedId,
      });
      setSavedId(archived.id);
      setSavedVisits(sortedVisits());
      const res = await fetch("/api/archivo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visit: archived }),
      });
      const leadId = sessionStorage.getItem(OPEN_LEAD_KEY);
      if (leadId) {
        const leads = attachVisitToLead(leadId, archived.id);
        persistLeadsCloud(leads);
        sessionStorage.removeItem(OPEN_LEAD_KEY);
      }
      setFlash(
        res.ok
          ? "Visita técnica guardada. Ya aparece en Archivo en todos los equipos."
          : "Se guardó en este equipo, pero no llegó al servidor. Intente de nuevo."
      );
    } catch {
      setFlash(
        "No se pudo guardar. Quite algunas fotos e intente de nuevo."
      );
    }
    window.setTimeout(() => setFlash(""), 4500);
  }

  function newVisit() {
    const next = emptySiteVisit();
    setVisit(next);
    setLinked(false);
    setSavedId(undefined);
    persist(next, false);
    setFlash("Formulario limpio para una visita nueva.");
    window.setTimeout(() => setFlash(""), 2500);
  }

  function setLink(next: boolean) {
    setLinked(next);
    persist(visit, next);
  }

  async function onPhotos(files: FileList | null) {
    if (!files?.length) return;
    const room = Math.max(0, 8 - visit.photos.length);
    const picked = Array.from(files).slice(0, room);
    const photos = [...visit.photos];
    for (const file of picked) {
      try {
        const dataUrl = await compressVisitPhoto(file);
        photos.push({
          id: crypto.randomUUID(),
          dataUrl,
          name: file.name,
        });
      } catch {
        /* skip broken image */
      }
    }
    const next = { ...visit, photos };
    setVisit(next);
  }

  function goQuote() {
    persist(visit, true);
    setLinked(true);
    router.push("/cotizador?visita=1");
  }

  /** Una solicitud por enlace ya quedó importada: ábrela como visita. */
  function openFromIntake(visitId: string) {
    setSavedVisits(sortedVisits());
    openSaved(visitId);
  }

  /** Cotiza directo con lo que respondió el cliente. */
  function quoteFromIntake(visitId: string, leadId: string, kwp: number) {
    const archived = getSavedVisit(visitId);
    if (!archived) return;
    saveStoredSiteVisit({ visit: archived.visit, linked: true });
    pinOpenLead(leadId);
    const params = new URLSearchParams({ nueva: "1", visita: "1" });
    if (kwp >= 3 && kwp <= 5000) params.set("kwp", String(kwp));
    router.push(`/cotizador?${params.toString()}`);
  }

  function exportPdf() {
    persist(visit, linked);
    window.print();
  }

  if (!hydrated) {
    return (
      <AppShell title="Visita técnica" subtitle="Levantamiento de campo · enlace al cotizador">
        <p className="text-sm text-[#6d7c74]">Cargando visita…</p>
      </AppShell>
    );
  }

  const bill = visit.energyBill ?? emptyEnergyBill();
  const checks = [
    {
      section: "v-general",
      label: "Cliente y técnico",
      done: Boolean(
        visit.clientName.trim() && visit.technician.trim() && visit.location.trim()
      ),
    },
    {
      section: "v-general",
      label: "Pin en el mapa",
      done: typeof visit.lat === "number" && typeof visit.lon === "number",
    },
    { section: "v-electrico", label: "Tablero", done: Boolean(visit.panelSpace.trim()) },
    { section: "v-techo", label: "Área útil", done: visit.usefulAreaM2 > 0 },
    {
      section: "v-recibo",
      label: "Recibo",
      done:
        bill.consumptionKWh > 0 || bill.average6MonthsKWh > 0 || bill.photos.length > 0,
    },
    { section: "v-fotos", label: "Fotos", done: visit.photos.length > 0 },
  ];
  const doneCount = checks.filter((c) => c.done).length;
  const sectionDone = (id: string) =>
    checks.filter((c) => c.section === id).every((c) => c.done);

  return (
    <AppShell
      title="Visita técnica"
      printTitle="Visitas Técnicas Genera Solutions"
      subtitle="Levantamiento de campo · enlace al cotizador"
      actions={
        <>
          <div className="os-menu" ref={recentRef}>
            <button
              type="button"
              className="os-btn os-btn-ghost"
              aria-expanded={recentOpen}
              onClick={() => setRecentOpen((v) => !v)}
            >
              <History size={16} />
              Recientes
              <ChevronDown size={15} />
            </button>
            {recentOpen ? (
              <div className="os-menu-pop" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className="os-menu-item"
                  onClick={() => {
                    setRecentOpen(false);
                    newVisit();
                  }}
                >
                  <Plus size={15} />
                  <span>Nueva visita en blanco</span>
                </button>
                <p className="os-menu-label">Visitas guardadas</p>
                {savedVisits.length === 0 ? (
                  <p className="os-menu-empty">Aún no hay visitas guardadas.</p>
                ) : (
                  savedVisits.slice(0, 8).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      role="menuitem"
                      className="os-menu-item"
                      aria-current={v.id === savedId ? "true" : undefined}
                      onClick={() => openSaved(v.id)}
                    >
                      <ClipboardCheck size={15} />
                      <span>
                        {v.visit.clientName || "Sin cliente"}
                        {v.visit.location ? ` · ${v.visit.location}` : ""}
                      </span>
                    </button>
                  ))
                )}
                <Link href="/archivo" className="os-menu-foot">
                  Ver todo el archivo
                </Link>
              </div>
            ) : null}
          </div>
          <button type="button" className="os-btn os-btn-ghost" onClick={exportPdf}>
            <Printer size={16} />
            PDF
          </button>
          <button type="button" className="os-btn os-btn-ghost" onClick={goQuote}>
            <Calculator size={16} />
            Ir a cotizar
          </button>
          <button type="button" className="os-btn os-btn-primary" onClick={() => void saveVisit()}>
            <Save size={16} />
            Guardar visita
          </button>
        </>
      }
    >
      <div className="os-visit-bar print:hidden">
        <div className="os-visit-progress">
          <div className="os-progress-top">
            <span>Datos clave del levantamiento</span>
            <strong>
              {doneCount} de {checks.length}
            </strong>
          </div>
          <div className="os-progress-track">
            <span
              className="os-progress-bar"
              style={{ width: `${(doneCount / checks.length) * 100}%` }}
            />
          </div>
          <div className="os-visit-checks">
            {checks.map((c) => (
              <button
                key={c.label}
                type="button"
                className="os-visit-check"
                data-done={c.done ? "true" : undefined}
                onClick={() => focusSection(c.section)}
              >
                {c.done ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={linked}
          onClick={() => setLink(!linked)}
          className="os-link-switch"
        >
          <span className="os-switch" aria-hidden>
            <span />
          </span>
          <span className="min-w-0">
            <span className="os-link-switch-title">
              {linked ? "Vinculada al cotizador" : "Sin vincular al cotizador"}
            </span>
            <span className="os-link-switch-hint">
              {linked
                ? "El cotizador usa los metros reales de cable y tubería."
                : "Al vincular, el cotizador deja el estimado por kWp."}
            </span>
          </span>
        </button>
      </div>

      <IntakePanel onOpenVisit={openFromIntake} onStartQuote={quoteFromIntake} />

      {visit.origin === "cliente" ? (
        <div className="print:hidden mb-4 rounded-2xl border border-[#c2410c]/40 bg-[#fff8f1] p-4 text-sm">
          <p className="font-semibold text-[#9a3412]">
            Visita preliminar · la llenó el cliente por enlace
            {visit.contactPhone ? ` · ${visit.contactPhone}` : ""}
            {visit.contactEmail ? ` · ${visit.contactEmail}` : ""}
          </p>
          <p className="mt-1 text-[#6b4a2f]">
            Estos datos no se han verificado en sitio. Revisa y corrige durante la visita, luego
            guarda.
          </p>
          {visit.toConfirm?.length ? (
            <ul className="mt-2 list-inside list-disc text-[#6b4a2f]">
              {visit.toConfirm.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-4">
        <VisitCard id="v-general" title="Datos generales" defaultOpen done={sectionDone("v-general")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cliente / proyecto">
              <input
                className={inputClass}
                value={visit.clientName}
                onChange={(e) => patch("clientName", e.target.value)}
              />
            </Field>
            <Field label="Fecha">
              <input
                type="date"
                className={inputClass}
                value={visit.visitDate}
                onChange={(e) => patch("visitDate", e.target.value)}
              />
            </Field>
            <Field label="Técnico responsable">
              <input
                className={inputClass}
                value={visit.technician}
                onChange={(e) => patch("technician", e.target.value)}
              />
            </Field>
            <Field label="Ubicación (nombre del predio / ciudad)">
              <input
                className={inputClass}
                placeholder="Ej. Finca El Sol, Rionegro"
                value={visit.location}
                onChange={(e) => patch("location", e.target.value)}
              />
            </Field>
            <div className="sm:col-span-2">
              <p className="mb-1 text-sm font-medium text-[#12241c]">
                Punto exacto en el mapa
              </p>
              <SiteMapPicker
                lat={visit.lat}
                lon={visit.lon}
                onPick={(lat, lon) =>
                  setVisit((prev) => ({
                    ...prev,
                    lat: Math.round(lat * 1e5) / 1e5,
                    lon: Math.round(lon * 1e5) / 1e5,
                  }))
                }
              />
              {typeof visit.lat === "number" && typeof visit.lon === "number" ? (
                <p className="mt-1 text-xs font-medium text-[#1f6b45]">
                  Lat {visit.lat} · Lon {visit.lon} · se envía al cotizador /
                  IDEAM al vincular
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#6d7c74]">
                  Aún no hay pin. Busca, usa el GPS o toca el mapa.
                </p>
              )}
            </div>
          </div>
        </VisitCard>

        <VisitCard id="v-electrico" title="Sistema eléctrico existente" done={sectionDone("v-electrico")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo de red">
              <select
                className={inputClass}
                value={visit.gridType}
                onChange={(e) => patch("gridType", e.target.value as GridType)}
              >
                {(Object.keys(GRID_LABELS) as GridType[]).map((k) => (
                  <option key={k} value={k}>
                    {GRID_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Breaker principal TNM (A)">
              <input
                type="number"
                min={0}
                className={inputClass}
                value={visit.mainBreakerAmps}
                onChange={(e) =>
                  patch("mainBreakerAmps", Number(e.target.value) || 0)
                }
              />
            </Field>
            <Field label="Espacio en tablero">
              <input
                className={inputClass}
                placeholder="Polos libres, marca, observaciones"
                value={visit.panelSpace}
                onChange={(e) => patch("panelSpace", e.target.value)}
              />
            </Field>
            <Field label="Estado puesta a tierra (SPT)">
              <select
                className={inputClass}
                value={visit.groundingStatus}
                onChange={(e) =>
                  patch(
                    "groundingStatus",
                    e.target.value as SiteVisit["groundingStatus"]
                  )
                }
              >
                <option value="bueno">Bueno</option>
                <option value="regular">Regular</option>
                <option value="deficiente">Deficiente</option>
                <option value="ausente">No hay SPT</option>
              </select>
            </Field>
            <Field label="Tipo de medidor">
              <select
                className={inputClass}
                value={visit.meterType}
                onChange={(e) =>
                  patch("meterType", e.target.value as SiteVisit["meterType"])
                }
              >
                <option value="convencional">Convencional</option>
                <option value="bidireccional">Bidireccional</option>
                <option value="prepago">Prepago</option>
                <option value="inteligente">Inteligente / AMI</option>
              </select>
            </Field>
          </div>
        </VisitCard>

        <VisitCard id="v-techo" title="Zona de paneles / techo" done={sectionDone("v-techo")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tipo de cubierta">
              <select
                className={inputClass}
                value={visit.roofType}
                onChange={(e) =>
                  patch("roofType", e.target.value as RoofCoverType)
                }
              >
                {(Object.keys(ROOF_LABELS) as RoofCoverType[]).map((k) => (
                  <option key={k} value={k}>
                    {ROOF_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Estado estructural">
              <select
                className={inputClass}
                value={visit.structuralState}
                onChange={(e) =>
                  patch(
                    "structuralState",
                    e.target.value as SiteVisit["structuralState"]
                  )
                }
              >
                <option value="bueno">Bueno</option>
                <option value="regular">Regular</option>
                <option value="refuerzo">Requiere refuerzo</option>
              </select>
            </Field>
            <Field label="Orientación">
              <input
                className={inputClass}
                value={visit.orientation}
                onChange={(e) => patch("orientation", e.target.value)}
              />
            </Field>
            <Field label="Inclinación (°)">
              <input
                type="number"
                className={inputClass}
                value={visit.tiltDeg}
                onChange={(e) => patch("tiltDeg", Number(e.target.value) || 0)}
              />
            </Field>
            <Field label="Área útil (m²)">
              <input
                type="number"
                min={0}
                className={inputClass}
                value={visit.usefulAreaM2}
                onChange={(e) =>
                  patch("usefulAreaM2", Number(e.target.value) || 0)
                }
              />
            </Field>
            <Field label="Sombras">
              <select
                className={inputClass}
                value={visit.shading}
                onChange={(e) =>
                  patch("shading", e.target.value as SiteVisit["shading"])
                }
              >
                <option value="ninguna">Ninguna</option>
                <option value="parcial">Parcial</option>
                <option value="critica">Crítica</option>
              </select>
            </Field>
          </div>
        </VisitCard>

        <VisitCard title="Recorridos y canalización">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Distancia paneles → inversor (m)">
              <input
                type="number"
                min={0}
                className={inputClass}
                value={visit.dcRunM}
                onChange={(e) => patch("dcRunM", Number(e.target.value) || 0)}
              />
            </Field>
            <Field label="Distancia inversor → tablero AC (m)">
              <input
                type="number"
                min={0}
                className={inputClass}
                value={visit.acRunM}
                onChange={(e) => patch("acRunM", Number(e.target.value) || 0)}
              />
            </Field>
            <Field label="Tipo de canalización">
              <select
                className={inputClass}
                value={visit.canalType}
                onChange={(e) =>
                  patch("canalType", e.target.value as CanalType)
                }
              >
                {(Object.keys(CANAL_LABELS) as CanalType[]).map((k) => (
                  <option key={k} value={k}>
                    {CANAL_LABELS[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Superficie del inversor">
              <select
                className={inputClass}
                value={visit.inverterSurface}
                onChange={(e) =>
                  patch(
                    "inverterSurface",
                    e.target.value as SiteVisit["inverterSurface"]
                  )
                }
              >
                <option value="muro">Muro</option>
                <option value="piso">Piso</option>
                <option value="cuarto">Cuarto técnico</option>
                <option value="poste">Poste / estructura</option>
              </select>
            </Field>
            <Field label="Señal WiFi">
              <select
                className={inputClass}
                value={visit.wifi}
                onChange={(e) =>
                  patch("wifi", e.target.value as SiteVisit["wifi"])
                }
              >
                <option value="si">Sí, estable</option>
                <option value="parcial">Parcial / intermitente</option>
                <option value="no">No hay</option>
              </select>
            </Field>
          </div>
        </VisitCard>

        <VisitCard title="Logística y SST">
          <Field label="Acceso al techo">
            <select
              className={inputClass}
              value={visit.roofAccess}
              onChange={(e) =>
                patch("roofAccess", e.target.value as SiteVisit["roofAccess"])
              }
            >
              <option value="escalera">Escalera de gato / fija</option>
              <option value="interno">Acceso interno</option>
              <option value="andamio">Requiere andamio</option>
              <option value="dificil">Difícil / restringido</option>
            </select>
          </Field>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Check
              checked={visit.needLifting}
              onChange={(v) => patch("needLifting", v)}
              label="Necesita izaje / grúa"
            />
            <Check
              checked={visit.needScaffold}
              onChange={(v) => patch("needScaffold", v)}
              label="Necesita andamios"
            />
            <Check
              checked={visit.needLifeline}
              onChange={(v) => patch("needLifeline", v)}
              label="Línea de vida / trabajo en altura"
            />
          </div>
          <Field label="Notas de campo">
            <textarea
              className={`${inputClass} mt-3 min-h-24`}
              value={visit.notes}
              onChange={(e) => patch("notes", e.target.value)}
            />
          </Field>
        </VisitCard>

        <VisitCard id="v-recibo" title="Recibo de energía" done={sectionDone("v-recibo")}>
          <EnergyBillPanel
            bill={visit.energyBill ?? emptyEnergyBill()}
            onChange={(energyBill) => patch("energyBill", energyBill)}
          />
        </VisitCard>

        <VisitCard id="v-fotos" title="Registro fotográfico" done={sectionDone("v-fotos")}>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            onChange={(e) => {
              void onPhotos(e.target.files);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-xl bg-[#1f6b45] px-4 py-3 text-sm font-semibold text-white shadow-sm print:hidden"
            onClick={() => photoInputRef.current?.click()}
          >
            Agregar fotos del sitio
          </button>
          <p className="mt-2 text-[11px] text-[#6d7c74] print:hidden">
            Hasta 8 fotos, comprimidas para caber en el navegador. Fachada,
            tablero, cubierta, inversor y sombras.
          </p>
          {visit.photos.length ? (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {visit.photos.map((p) => (
                <div key={p.id} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.dataUrl}
                    alt={p.name}
                    className="h-28 w-full rounded-xl object-cover ring-1 ring-[#e4dfd4]"
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1 rounded-full bg-white/90 px-2 text-xs print:hidden"
                    onClick={() =>
                      patch(
                        "photos",
                        visit.photos.filter((x) => x.id !== p.id)
                      )
                    }
                  >
                    Quitar
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-[#6d7c74]">Sin fotos aún.</p>
          )}
        </VisitCard>

        <VisitCard title="Hallazgos adicionales">
          <Field label="Cosas que no están en el formulario">
            <textarea
              className={`${inputClass} min-h-24`}
              placeholder="Ej. vecino con queja de sombras, medidor en poste, teja de asbesto, acceso por predio ajeno…"
              value={visit.extraNotes ?? ""}
              onChange={(e) => patch("extraNotes", e.target.value)}
            />
          </Field>
        </VisitCard>
      </div>

      <div className="os-mobilebar print:hidden">
        <button
          type="button"
          className="os-btn os-btn-ghost"
          onClick={() => {
            focusSection("v-fotos");
            photoInputRef.current?.click();
          }}
        >
          <Camera size={16} />
          Fotos
        </button>
        <button type="button" className="os-btn os-btn-ghost" onClick={goQuote}>
          <Calculator size={16} />
          Cotizar
        </button>
        <button type="button" className="os-btn os-btn-primary" onClick={() => void saveVisit()}>
          <Save size={16} />
          Guardar
        </button>
      </div>

      {flash ? (
        <div className="os-toast print:hidden" role="status">
          {flash}
        </div>
      ) : null}
    </AppShell>
  );
}

const OPEN_SECTION_EVENT = "genera:visit-section";

function VisitCard({
  id,
  title,
  defaultOpen = false,
  done = false,
  children,
}: {
  id?: string;
  title: string;
  defaultOpen?: boolean;
  done?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    if (!id) return;
    const onOpen = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) setOpen(true);
    };
    window.addEventListener(OPEN_SECTION_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_SECTION_EVENT, onOpen);
  }, [id]);
  return (
    <section
      id={id}
      className="os-fold os-panel os-visit-card rounded-2xl border border-[#ddd6c8] bg-white p-4 shadow-sm"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 text-left print:hidden"
      >
        <h3 className="flex items-center gap-2 text-sm font-semibold tracking-wide text-[#1f6b45] uppercase">
          {title}
          {done ? (
            <span className="os-visit-done" title="Sección completa">
              <CheckCircle2 size={15} />
            </span>
          ) : null}
        </h3>
        <span
          aria-hidden
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#fbfaf6] text-lg font-semibold text-[#1f6b45]"
        >
          {open ? "−" : "+"}
        </span>
      </button>
      <h3 className="mb-3 hidden text-sm font-semibold tracking-wide text-[#1f6b45] uppercase print:block">
        {title}
      </h3>
      <div className={open ? "mt-3" : "mt-3 hidden print:block"}>{children}</div>
    </section>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-[#12241c]">{label}</span>
      {children}
    </label>
  );
}

function Check({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex items-center gap-2 rounded-xl bg-[#f7f4ee] px-3 py-2 text-sm font-medium">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}
