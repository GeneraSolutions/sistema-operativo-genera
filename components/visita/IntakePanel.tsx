"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Calculator,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Inbox,
  Link2,
  Loader2,
  MessageCircle,
  Pause,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import {
  importLeadIfMissing,
} from "@/lib/pipeline";
import { importSavedVisit } from "@/lib/saved-visits";
import {
  intakeAreaHint,
  intakeEstimatedKwp,
  intakeFollowUpMessage,
  intakeSummaryLines,
  intakeToConfirm,
  intakeToLead,
  intakeToVisit,
  whatsappNumber,
  type Intake,
  type IntakeLink,
  type IntakeMode,
  type IntakeSummary,
} from "@/lib/intake";

type Props = {
  /** Abre la visita ya importada en el formulario de la página. */
  onOpenVisit: (visitId: string) => void;
  /** Arranca una cotización con esa visita y lead. */
  onStartQuote: (visitId: string, leadId: string, kwp: number) => void;
};

const POLL_MS = 20_000;

function ago(iso: string) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

function linkUrl(id: string) {
  return `${window.location.origin}/solicitud/${id}`;
}

export function IntakePanel({ onOpenVisit, onStartQuote }: Props) {
  const [open, setOpen] = useState(false);
  const [intakes, setIntakes] = useState<IntakeSummary[]>([]);
  const [links, setLinks] = useState<IntakeLink[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [flash, setFlash] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newClient, setNewClient] = useState("");
  const [newMode, setNewMode] = useState<IntakeMode>("cliente");
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const [detail, setDetail] = useState<Intake | null>(null);
  const knownIds = useRef<Set<string> | null>(null);

  const say = (msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(""), 3500);
  };

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/solicitudes", { cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 403 ? "Sin permiso." : "No se pudo cargar.");
      const data = (await res.json()) as { intakes: IntakeSummary[]; links: IntakeLink[] };
      const ids = new Set(data.intakes.map((i) => i.id));
      if (knownIds.current) {
        const fresh = data.intakes.filter((i) => !knownIds.current!.has(i.id));
        if (fresh.length) {
          say(
            fresh.length === 1
              ? `Nueva solicitud: ${fresh[0].answers.name}`
              : `${fresh.length} solicitudes nuevas`
          );
          setOpen(true);
        }
      }
      knownIds.current = ids;
      setIntakes(data.intakes);
      setLinks(data.links);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cargar.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const fresh = intakes.filter((i) => i.status === "nuevo");
  const visible = intakes.filter((i) => i.status !== "archivado");

  async function fetchFull(id: string): Promise<Intake | null> {
    const res = await fetch(`/api/solicitudes/${id}`, { cache: "no-store" });
    if (!res.ok) {
      say("No se pudo traer la solicitud.");
      return null;
    }
    return ((await res.json()) as { intake: Intake }).intake;
  }

  function importLocally(intake: Intake) {
    const visit = intakeToVisit(intake);
    importSavedVisit({
      id: intake.visitId,
      savedAt: intake.createdAt,
      linked: false,
      visit,
    });
    importLeadIfMissing(intakeToLead(intake));
  }

  async function markHandled(id: string) {
    await fetch(`/api/solicitudes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "atendido" }),
    }).catch(() => undefined);
  }

  async function openVisit(i: IntakeSummary) {
    setBusyId(i.id);
    const full = await fetchFull(i.id);
    if (full) {
      importLocally(full);
      void markHandled(i.id).then(refresh);
      onOpenVisit(full.visitId);
    }
    setBusyId("");
  }

  async function startQuote(i: IntakeSummary) {
    setBusyId(i.id);
    const full = await fetchFull(i.id);
    if (full) {
      importLocally(full);
      void markHandled(i.id).then(refresh);
      onStartQuote(full.visitId, full.leadId, intakeEstimatedKwp(full.answers));
    }
    setBusyId("");
  }

  async function showDetail(i: IntakeSummary) {
    setBusyId(i.id);
    const full = await fetchFull(i.id);
    setBusyId("");
    if (full) setDetail(full);
  }

  async function setStatus(id: string, status: "nuevo" | "atendido" | "archivado") {
    await fetch(`/api/solicitudes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    void refresh();
  }

  async function remove(i: IntakeSummary) {
    const ok = window.confirm(
      `¿Eliminar la solicitud de ${i.answers.name}?\n\nTambién se borran su lead y su visita preliminar.`
    );
    if (!ok) return;
    const res = await fetch(`/api/solicitudes/${i.id}?registros=1`, { method: "DELETE" });
    say(res.ok ? "Solicitud eliminada." : "No se pudo eliminar.");
    void refresh();
  }

  async function createLink() {
    setCreating(true);
    try {
      const res = await fetch("/api/solicitudes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: newMode, label: newLabel, clientName: newClient }),
      });
      const data = (await res.json()) as { link?: IntakeLink; error?: string };
      if (!res.ok || !data.link) throw new Error(data.error || "No se pudo crear.");
      setShowCreate(false);
      setNewLabel("");
      setNewClient("");
      await navigator.clipboard?.writeText(linkUrl(data.link.id)).catch(() => undefined);
      setCopiedId(data.link.id);
      window.setTimeout(() => setCopiedId(""), 2500);
      say("Enlace creado y copiado. Pégalo en WhatsApp.");
      void refresh();
    } catch (err) {
      say(err instanceof Error ? err.message : "No se pudo crear.");
    } finally {
      setCreating(false);
    }
  }

  async function copyLink(link: IntakeLink) {
    try {
      await navigator.clipboard.writeText(linkUrl(link.id));
      setCopiedId(link.id);
      window.setTimeout(() => setCopiedId(""), 2000);
    } catch {
      window.prompt("Copia este enlace:", linkUrl(link.id));
    }
  }

  function shareLink(link: IntakeLink) {
    const first = link.clientName?.split(/\s+/)[0];
    const text = `${first ? `Hola ${first}, ` : "Hola, "}para prepararte la cotización solar necesitamos unos datos básicos. Llénalo aquí (unos 5 min, desde el celular): ${linkUrl(link.id)}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  }

  async function toggleLink(link: IntakeLink) {
    await fetch(`/api/solicitudes/enlaces/${link.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !link.active }),
    });
    void refresh();
  }

  async function removeLink(link: IntakeLink) {
    if (!window.confirm(`¿Eliminar el enlace “${link.label}”? Quien lo tenga ya no podrá usarlo.`)) return;
    await fetch(`/api/solicitudes/enlaces/${link.id}`, { method: "DELETE" });
    void refresh();
  }

  function askMissing(i: IntakeSummary) {
    const phone = whatsappNumber(i.answers.phone);
    const text = intakeFollowUpMessage({
      answers: i.answers,
      photos: i.photoKinds.map((kind) => ({ kind })),
    });
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener"
    );
  }

  return (
    <section className="print:hidden mb-4 rounded-2xl border border-[#ddd6c8] bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-4 text-left"
      >
        <span className="flex items-center gap-2.5">
          <Inbox size={18} className="text-[#1f6b45]" />
          <span className="text-sm font-semibold uppercase tracking-wide text-[#1f6b45]">
            Solicitudes por enlace
          </span>
          {fresh.length ? (
            <span className="rounded-full bg-[#c2410c] px-2 py-0.5 text-xs font-bold text-white">
              {fresh.length} {fresh.length === 1 ? "nueva" : "nuevas"}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-3 text-xs text-[#6d7c74]">
          <span className="hidden sm:inline">
            El cliente llena el formulario y llega aquí al instante
          </span>
          <ChevronDown size={16} className={open ? "rotate-180 transition" : "transition"} />
        </span>
      </button>

      {flash ? (
        <p className="mx-4 mb-3 rounded-xl bg-[#e8f3ec] px-3 py-2 text-sm font-medium text-[#1f6b45]">
          {flash}
        </p>
      ) : null}

      {open ? (
        <div className="space-y-5 border-t border-[#eee8da] p-4">
          {error ? <p className="text-sm font-medium text-[#b91c1c]">{error}</p> : null}

          {/* ── Enlaces para compartir ── */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#12241c]">
                <Link2 size={15} /> Enlaces para compartir
              </h4>
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="os-btn os-btn-ghost"
              >
                <Plus size={15} /> Nuevo enlace
              </button>
            </div>

            {showCreate ? (
              <div className="grid gap-3 rounded-xl bg-[#f7f4ee] p-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Para quién es (interno)</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5 text-sm"
                    placeholder="Ej. Juan Pérez · Medellín"
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Nombre del cliente (opcional)</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5 text-sm"
                    placeholder="Prellena el formulario"
                    value={newClient}
                    onChange={(e) => setNewClient(e.target.value)}
                  />
                </label>
                <div className="sm:col-span-2">
                  <span className="mb-1 block text-sm font-medium">Tipo de formulario</span>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["cliente", "Cliente final", "Preguntas básicas, sin tecnicismos"],
                        ["tecnico", "Aliado técnico", "Suma breaker, tablero, puesta a tierra y medidor"],
                      ] as const
                    ).map(([id, title, hint]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setNewMode(id)}
                        className={`rounded-xl border px-3 py-2 text-left text-sm ${
                          newMode === id
                            ? "border-[#1f6b45] bg-[#e8f3ec]"
                            : "border-[#d8d2c4] bg-white"
                        }`}
                      >
                        <span className="block font-semibold">{title}</span>
                        <span className="block text-xs text-[#6d7c74]">{hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="button"
                    disabled={creating}
                    onClick={() => void createLink()}
                    className="os-btn os-btn-primary"
                  >
                    {creating ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />}
                    Crear y copiar enlace
                  </button>
                </div>
              </div>
            ) : null}

            {loaded && !links.length ? (
              <p className="text-sm text-[#6d7c74]">
                Aún no hay enlaces. Crea uno y envíalo por WhatsApp a tu cliente o aliado.
              </p>
            ) : null}
            <ul className="space-y-2">
              {links.map((l) => {
                const count = intakes.filter((i) => i.linkId === l.id).length;
                return (
                  <li
                    key={l.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      l.active ? "border-[#e0dac9] bg-[#fbfaf6]" : "border-dashed border-[#d8d2c4] opacity-70"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#12241c]">
                        {l.label}
                        <span className="ml-2 rounded-full bg-[#efe9d9] px-2 py-0.5 text-[11px] font-medium text-[#4d5c55]">
                          {l.mode === "tecnico" ? "Aliado técnico" : "Cliente"}
                        </span>
                        {!l.active ? (
                          <span className="ml-1 text-[11px] font-medium text-[#9a3412]">pausado</span>
                        ) : null}
                      </p>
                      <p className="text-xs text-[#6d7c74]">
                        {count} {count === 1 ? "respuesta" : "respuestas"} · creado {ago(l.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" className="os-btn os-btn-ghost" onClick={() => void copyLink(l)}>
                        {copiedId === l.id ? <Check size={14} /> : <Copy size={14} />}
                        {copiedId === l.id ? "Copiado" : "Copiar"}
                      </button>
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        onClick={() => shareLink(l)}
                        disabled={!l.active}
                      >
                        <MessageCircle size={14} /> WhatsApp
                      </button>
                      <a
                        className="os-btn os-btn-ghost"
                        href={`/solicitud/${l.id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <ExternalLink size={14} /> Ver
                      </a>
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        title={l.active ? "Pausar enlace" : "Reactivar enlace"}
                        onClick={() => void toggleLink(l)}
                      >
                        {l.active ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        title="Eliminar enlace"
                        onClick={() => void removeLink(l)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* ── Bandeja ── */}
          <div className="space-y-2.5">
            <h4 className="flex items-center gap-1.5 text-sm font-semibold text-[#12241c]">
              <Inbox size={15} /> Recibidas
            </h4>
            {loaded && !visible.length ? (
              <p className="text-sm text-[#6d7c74]">
                Cuando alguien llene el formulario aparecerá aquí como posible cliente.
              </p>
            ) : null}
            <ul className="space-y-2.5">
              {visible.map((i) => {
                const kwp = intakeEstimatedKwp(i.answers);
                const missing = intakeToConfirm(
                  i.answers,
                  i.photoKinds.map((kind) => ({ kind }))
                ).length;
                const hint = intakeAreaHint(i.answers);
                const busy = busyId === i.id;
                return (
                  <li
                    key={i.id}
                    className={`rounded-xl border p-3 ${
                      i.status === "nuevo" ? "border-[#c2410c]/50 bg-[#fff8f1]" : "border-[#e0dac9] bg-[#fbfaf6]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#12241c]">
                          {i.answers.name}
                          <span className="ml-2 text-xs font-normal text-[#6d7c74]">
                            {i.answers.city} · {ago(i.createdAt)}
                          </span>
                        </p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4d5c55]">
                          <span>{i.answers.phone}</span>
                          {kwp ? <span className="font-semibold text-[#1f6b45]">≈ {kwp} kWp</span> : null}
                          {i.answers.kwhMonth ? <span>{i.answers.kwhMonth} kWh/mes</span> : null}
                          <span
                            className={hint.level === "tight" ? "font-medium text-[#9a3412]" : undefined}
                          >
                            {hint.text}
                          </span>
                          <span>{i.photoCount} fotos</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="rounded-full bg-[#efe9d9] px-2 py-0.5 text-[11px] font-medium text-[#4d5c55]">
                          {i.mode === "tecnico" ? "Aliado" : "Cliente"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            missing ? "bg-[#fff1d6] text-[#9a3412]" : "bg-[#e8f3ec] text-[#1f6b45]"
                          }`}
                        >
                          {missing ? `${missing} por confirmar` : "completa"}
                        </span>
                      </div>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        className="os-btn os-btn-primary"
                        onClick={() => void startQuote(i)}
                      >
                        {busy ? <Loader2 size={14} className="animate-spin" /> : <Calculator size={14} />}
                        Iniciar cotización
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="os-btn os-btn-ghost"
                        onClick={() => void openVisit(i)}
                      >
                        Abrir en visita
                      </button>
                      <button type="button" className="os-btn os-btn-ghost" onClick={() => void showDetail(i)}>
                        Ver respuestas
                      </button>
                      <button type="button" className="os-btn os-btn-ghost" onClick={() => askMissing(i)}>
                        <MessageCircle size={14} /> Pedir lo que falta
                      </button>
                      {i.status === "nuevo" ? (
                        <button
                          type="button"
                          className="os-btn os-btn-ghost"
                          onClick={() => void setStatus(i.id, "atendido")}
                        >
                          <Check size={14} /> Atendida
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="os-btn os-btn-ghost"
                          onClick={() => void setStatus(i.id, "archivado")}
                        >
                          Archivar
                        </button>
                      )}
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        title="Eliminar solicitud, lead y visita"
                        onClick={() => void remove(i)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}

      {detail ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center"
          onClick={() => setDetail(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[#12241c]">{detail.answers.name}</h3>
                <p className="text-sm text-[#6d7c74]">
                  {detail.answers.phone}
                  {detail.answers.email ? ` · ${detail.answers.email}` : ""}
                  {detail.answers.city ? ` · ${detail.answers.city}` : ""}
                </p>
              </div>
              <button type="button" className="os-btn os-btn-ghost" onClick={() => setDetail(null)}>
                Cerrar
              </button>
            </div>
            <ul className="space-y-1 text-sm">
              {intakeSummaryLines(detail).map((line) => {
                const idx = line.indexOf(":");
                return (
                  <li key={line} className="flex gap-2 border-b border-[#f0ebdd] py-1">
                    <span className="w-44 shrink-0 text-[#6d7c74]">{line.slice(0, idx)}</span>
                    <span className="font-medium text-[#12241c]">{line.slice(idx + 1).trim()}</span>
                  </li>
                );
              })}
            </ul>
            {intakeToConfirm(detail.answers, detail.photos).length ? (
              <div className="mt-4 rounded-xl bg-[#fff4e5] p-3 text-sm text-[#9a3412]">
                <p className="mb-1 font-semibold">Por confirmar en la visita</p>
                <ul className="list-inside list-disc">
                  {intakeToConfirm(detail.answers, detail.photos).map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {detail.photos.length ? (
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {detail.photos.map((p) => (
                  <figure key={p.id} className="space-y-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.dataUrl} alt={p.kind} className="aspect-square w-full rounded-lg object-cover" />
                    <figcaption className="text-center text-[11px] capitalize text-[#6d7c74]">{p.kind}</figcaption>
                  </figure>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
