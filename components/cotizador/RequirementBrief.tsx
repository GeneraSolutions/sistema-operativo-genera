"use client";

import { useEffect, useRef, useState } from "react";
import { BookOpen, Check, Mic, Sparkles, Trash2 } from "lucide-react";
import {
  draftRequirement,
  type BriefQuotePreview,
  type RequirementDraft,
} from "@/lib/requirement-brief";
import {
  addSizingLesson,
  describeSizingPrefs,
  loadSizingDoctrine,
  mergeSizingDoctrine,
  persistSizingDoctrineCloud,
  prefsFromDoctrine,
  removeSizingLesson,
  saveSizingCharter,
  SOFIA_CHARTER,
  writeSizingDoctrine,
  type SizingDoctrine,
} from "@/lib/sizing-doctrine";
import type { InventoryItem } from "@/types/inventory";

type Dictation = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>> & { length: number };
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function RequirementBrief({
  inventory,
  peakSunHours,
  onApply,
  estimate,
  seed,
}: {
  inventory: InventoryItem[];
  peakSunHours: number;
  onApply: (draft: RequirementDraft) => void;
  estimate: (draft: RequirementDraft) => BriefQuotePreview | null;
  /** Pedido sembrado desde el recibo u otra fuente. Cambia `key` para reaplicar. */
  seed?: { key: number; text: string; source?: string } | null;
}) {
  const [open, setOpen] = useState(true);
  const [basisOpen, setBasisOpen] = useState(false);
  const [teachOpen, setTeachOpen] = useState(false);
  const [text, setText] = useState("");
  const [opinion, setOpinion] = useState("");
  const [lesson, setLesson] = useState("");
  const [charter, setCharter] = useState(SOFIA_CHARTER);
  const [charterOk, setCharterOk] = useState("");
  const [doctrine, setDoctrine] = useState<SizingDoctrine>({
    charter: "",
    lessons: [],
    prefs: {},
  });
  const [draft, setDraft] = useState<RequirementDraft | null>(null);
  const [applied, setApplied] = useState(false);
  const [miss, setMiss] = useState("");
  const [teachMiss, setTeachMiss] = useState("");
  const [teachOk, setTeachOk] = useState("");
  const [seedNote, setSeedNote] = useState("");
  const [hearing, setHearing] = useState<"pedido" | "opinion" | "lesson" | null>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const onApplyRef = useRef(onApply);
  onApplyRef.current = onApply;

  useEffect(() => {
    const localDoctrine = loadSizingDoctrine();
    setDoctrine(localDoctrine);
    setCharter(localDoctrine.charter.trim() || SOFIA_CHARTER);
    void fetch("/api/archivo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.sizingDoctrine) return;
        const merged = mergeSizingDoctrine(
          loadSizingDoctrine(),
          data.sizingDoctrine as SizingDoctrine,
          inventory
        );
        writeSizingDoctrine(merged);
        setDoctrine(merged);
        setCharter(merged.charter.trim() || SOFIA_CHARTER);
      })
      .catch(() => undefined);
    // inventory solo para recompilar prefs al bajar la nube
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!seed?.text?.trim()) return;
    const nextDoctrine = loadSizingDoctrine();
    setDoctrine(nextDoctrine);
    setText(seed.text);
    setOpinion("");
    setMiss("");
    setApplied(false);
    setBasisOpen(false);
    setOpen(true);
    const next = draftRequirement(
      seed.text,
      inventory,
      peakSunHours,
      "",
      nextDoctrine.prefs
    );
    setDraft(next);
    if (next.ok) {
      onApplyRef.current(next);
      setApplied(true);
      setSeedNote(
        seed.source
          ? `La Ing. Sofía Vargas ya dimensionó desde el ${seed.source}. Los equipos quedaron en Equipos e instalación.`
          : "La Ing. Sofía Vargas ya dejó los equipos en Equipos e instalación."
      );
    } else {
      setApplied(false);
      setSeedNote(
        seed.source
          ? `Pedido tomado del ${seed.source}. Revise el dictamen: faltan datos para armar los equipos.`
          : "Revise el dictamen: faltan datos para armar los equipos."
      );
    }
    requestAnimationFrame(() => {
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, [seed?.key, seed?.text, seed?.source, inventory, peakSunHours]);

  function prefs() {
    return prefsFromDoctrine(doctrine, inventory);
  }

  function saveCharter() {
    const next = saveSizingCharter(charter.trim() || SOFIA_CHARTER, inventory);
    setDoctrine(next);
    setCharter(next.charter.trim() || SOFIA_CHARTER);
    setCharterOk("Sofía ya usa estas instrucciones fijas.");
    setTeachMiss("");
    void persistSizingDoctrineCloud(next);
    if (!text.trim()) return;
    const sized = draftRequirement(text, inventory, peakSunHours, opinion, next.prefs);
    setDraft(sized);
    if (sized.ok) {
      onApply(sized);
      setApplied(true);
    } else {
      setApplied(false);
    }
  }

  function dictate(target: "pedido" | "opinion" | "lesson") {
    if (hearing === target) {
      recRef.current?.stop();
      setHearing(null);
      return;
    }
    const host = window as Window & {
      SpeechRecognition?: new () => Dictation;
      webkitSpeechRecognition?: new () => Dictation;
    };
    const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Ctor) {
      setMiss("Este navegador no dicta. Ábralo en Chrome o Edge y permita el micrófono.");
      return;
    }
    recRef.current?.stop();
    const rec = new Ctor();
    rec.lang = "es-CO";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const chunk = Array.from({ length: event.results.length }, (_, index) =>
        event.results[index][0].transcript
      )
        .join(" ")
        .trim();
      if (!chunk) return;
      const write =
        target === "pedido" ? setText : target === "opinion" ? setOpinion : setLesson;
      write((prev) => (prev.trim() ? `${prev.trim()} ${chunk}` : chunk));
      setApplied(false);
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed") {
        setMiss("El micrófono está bloqueado. Permítalo en el navegador y vuelva a pulsar.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setMiss("No alcancé a oír. Intente de nuevo, cerca del micrófono.");
      }
      setHearing(null);
    };
    rec.onend = () => setHearing(null);
    recRef.current = rec;
    setMiss("");
    setHearing(target);
    try {
      rec.start();
    } catch {
      setHearing(null);
      setMiss("El micrófono no arrancó. Cierre otra pestaña que lo esté usando.");
    }
  }

  function review() {
    setMiss("");
    setBasisOpen(false);
    setSeedNote("");
    const next = draftRequirement(text, inventory, peakSunHours, "", prefs());
    setDraft(next);
    if (next.ok) {
      onApply(next);
      setApplied(true);
    } else {
      setApplied(false);
    }
  }

  function correct() {
    const next = draftRequirement(text, inventory, peakSunHours, opinion, prefs());
    if (!next.revisionHeard.length) {
      setMiss(
        "No cambié la base. Diga el consumo, los paneles, los kWp, la ciudad, el inversor o si va sin batería."
      );
      setApplied(false);
      return;
    }
    setMiss("");
    setDraft(next);
    setBasisOpen(false);
    if (next.ok) {
      onApply(next);
      setApplied(true);
    } else {
      setApplied(false);
    }
  }

  function teach() {
    const source = lesson.trim();
    if (!source) return;
    const result = addSizingLesson(source, inventory);
    if (!result.heard.length || (result.heard.length === 1 && result.heard[0] === "doctrina")) {
      setTeachMiss("");
      setTeachOk(
        "Quedó como doctrina. Sofía la tiene en cuenta. Para que cambie cantidades, nombre panel, inversor, híbrido, batería, cobertura %, noche % o paneles de más."
      );
    } else {
      setTeachMiss("");
      setTeachOk(`Doctrina aplicada: ${result.heard.join("; ")}.`);
    }
    setDoctrine(result.doctrine);
    void persistSizingDoctrineCloud(result.doctrine);
    setLesson("");
    if (text.trim()) {
      const sized = draftRequirement(
        text,
        inventory,
        peakSunHours,
        opinion,
        result.doctrine.prefs
      );
      setDraft(sized);
      if (sized.ok) {
        onApply(sized);
        setApplied(true);
      } else {
        setApplied(false);
      }
    }
  }

  function forget(id: string) {
    const next = removeSizingLesson(id, inventory);
    setDoctrine(next);
    void persistSizingDoctrineCloud(next);
    setTeachOk("");
    setTeachMiss("");
    if (text.trim()) {
      const sized = draftRequirement(text, inventory, peakSunHours, opinion, next.prefs);
      setDraft(sized);
      if (sized.ok) {
        onApply(sized);
        setApplied(true);
      } else {
        setApplied(false);
      }
    }
  }

  const preview = draft?.ok ? estimate(draft) : null;
  const money = new Intl.NumberFormat("es-CO", {
    style: "currency",
    currency: "COP",
    maximumFractionDigits: 0,
  });
  const num = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
  const sunHours = draft
    ? draft.peakSunHours.toLocaleString("es-CO", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : "";
  const doctrineLines = describeSizingPrefs(doctrine.prefs, inventory);

  return (
    <section className="os-brief print:hidden" ref={rootRef}>
      <button
        type="button"
        className="os-brief-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="os-kits-label">
          <Sparkles size={15} />
          Armar desde el pedido
        </span>
        <span className="os-brief-sign" aria-hidden>
          {open ? "−" : "+"}
        </span>
      </button>
      {!open && preview && draft?.monthlyKwh ? (
        <p className="os-brief-collapsed">
          {draft.systemKwp.toLocaleString("es-CO")} kWp · {money.format(preview.totalClientCOP)}
          {draft.cityName ? ` · ${draft.cityName}` : ""}
        </p>
      ) : null}
      {open ? (
        <div className="os-brief-body">
          <p className="os-brief-lead">
            La Ing. Sofía Vargas dimensiona de una vez con el recibo de energía o con este pedido,
            el inventario y su doctrina. Usted revisa y deja la cotización cuando esté de acuerdo.
          </p>
          {seedNote ? <p className="os-brief-ok">{seedNote}</p> : null}
          <textarea
            className="os-brief-input"
            rows={3}
            value={text}
            placeholder="Necesitamos suplir 300 kWh mensuales para una casa de uso más nocturno, de 6 pm a 11 pm. Tiene nevera, 10 bombillos LED, licuadora y lavadora."
            onChange={(event) => {
              setText(event.target.value);
              setApplied(false);
              setSeedNote("");
            }}
          />
          <div className="os-brief-actions">
            <button
              type="button"
              className={`os-btn os-btn-ghost${hearing === "pedido" ? " is-on" : ""}`}
              onClick={() => dictate("pedido")}
            >
              <Mic size={16} />
              {hearing === "pedido" ? "Escuchando…" : "Decirlo"}
            </button>
            <button type="button" className="os-btn os-btn-ghost" onClick={review} disabled={!text.trim()}>
              Sofía, dimensiona ahora
            </button>
          </div>
          {draft ? (
            <div className="os-brief-result">
              {preview && draft.monthlyKwh ? (
                <div className="os-brief-decision">
                  <p>
                    {draft.cityName
                      ? `${draft.cityName}${draft.stationName ? ` · ${draft.stationName}` : ""} · ${sunHours} h de sol`
                      : `${sunHours} h de sol, las del cotizador`}
                  </p>
                  <p className="os-brief-cover">
                    {preview.monthlyGenKwh.toLocaleString("es-CO")} kWh al mes para una factura de{" "}
                    {draft.monthlyKwh.toLocaleString("es-CO")} kWh.
                    {preview.monthlyGenKwh >= draft.monthlyKwh
                      ? " La planta queda por encima de la factura."
                      : " La planta queda por debajo de la factura."}
                  </p>
                  <strong>{money.format(preview.totalClientCOP)}</strong>
                  <p>
                    {draft.systemKwp.toLocaleString("es-CO")} kWp · Subtotal{" "}
                    {money.format(preview.subtotalCOP)} · IVA {money.format(preview.ivaCOP)}.
                    Ahorro del primer año {money.format(preview.annualSavingsCOP)}. Retorno simple{" "}
                    {num.format(preview.paybackYears)} años, con la tarifa del cotizador.
                  </p>
                  {draft.equipment.length ? (
                    <ul className="os-brief-decision-gear">
                      {draft.equipment.map((item) => (
                        <li key={item.role}>
                          {item.qty} × {item.label}
                          <span>{item.role}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {draft.revisionHeard.length ? (
                    <p>Corregido: {draft.revisionHeard.join("; ")}.</p>
                  ) : null}
                </div>
              ) : null}
              {draft.gaps.length ? (
                <ul className="os-brief-gaps">
                  {draft.gaps.map((gap) => (
                    <li key={gap}>{gap}</li>
                  ))}
                </ul>
              ) : null}
              <div className="os-brief-opinion">
                <label htmlFor="os-brief-opinion">Su punto de vista</label>
                <textarea
                  id="os-brief-opinion"
                  className="os-brief-input"
                  rows={2}
                  value={opinion}
                  placeholder="La noche son 8 kWh, no 5. Déjelo en 8 paneles y sin batería si el local es de día."
                  onChange={(event) => {
                    setOpinion(event.target.value);
                    setMiss("");
                    setApplied(false);
                  }}
                />
                <div className="os-brief-actions">
                  <button
                    type="button"
                    className={`os-btn os-btn-ghost${hearing === "opinion" ? " is-on" : ""}`}
                    onClick={() => dictate("opinion")}
                  >
                    <Mic size={16} />
                    {hearing === "opinion" ? "Escuchando…" : "Decirlo"}
                  </button>
                  <button
                    type="button"
                    className="os-btn os-btn-primary"
                    onClick={correct}
                    disabled={!opinion.trim()}
                  >
                    Corregir y seguir
                  </button>
                </div>
                {miss ? <p className="os-brief-miss">{miss}</p> : null}
              </div>
              <button
                type="button"
                className="os-brief-toggle os-brief-toggle-sub"
                aria-expanded={basisOpen}
                onClick={() => setBasisOpen((value) => !value)}
              >
                <span>En qué se basó</span>
                <span className="os-brief-sign" aria-hidden>
                  {basisOpen ? "−" : "+"}
                </span>
              </button>
              {basisOpen ? (
                <>
                  {draft.steps.length ? (
                    <ol className="os-brief-steps">
                      {draft.steps.map((step) => (
                        <li key={step.title}>
                          <strong>{step.title}</strong>
                          <span>{step.body}</span>
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {draft.equipment.length ? (
                    <ul className="os-brief-gear">
                      {draft.equipment.map((item) => (
                        <li key={item.role}>
                          <span>{item.role}</span>
                          <b>
                            {item.qty} × {item.label}
                          </b>
                          <em>{item.detail}</em>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {draft.assumptions.length ? (
                    <ul className="os-brief-notes">
                      {draft.assumptions.map((note) => (
                        <li key={note}>{note}</li>
                      ))}
                    </ul>
                  ) : null}
                </>
              ) : null}
              {draft.ok ? (
                <div className="os-brief-actions">
                  <button
                    type="button"
                    className="os-btn os-btn-primary"
                    onClick={() => {
                      onApply(draft);
                      setApplied(true);
                    }}
                  >
                    <Check size={16} />
                    Dejarla en el cotizador
                  </button>
                  {applied ? (
                    <p className="os-brief-ok">
                      Equipos e instalación ya tiene los ítems del inventario con sus
                      cantidades. Revise el paso 2. Aún no está guardada ni enviada.
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            className="os-brief-toggle os-brief-toggle-sub"
            aria-expanded={teachOpen}
            onClick={() => setTeachOpen((value) => !value)}
          >
            <span className="os-brief-teach-label">
              <BookOpen size={15} />
              Instrucciones de Sofía
            </span>
            <span className="os-brief-sign" aria-hidden>
              {teachOpen ? "−" : "+"}
            </span>
          </button>
          {teachOpen ? (
            <div className="os-brief-teach">
              <p className="os-brief-lead">
                Estas son las instrucciones fijas. Sofía dimensiona con ellas cada recibo y cada
                pedido. Lo que agregue abajo también queda como doctrina.
              </p>
              <textarea
                className="os-brief-input"
                rows={8}
                value={charter}
                onChange={(event) => {
                  setCharter(event.target.value);
                  setCharterOk("");
                }}
              />
              <div className="os-brief-actions">
                <button type="button" className="os-btn os-btn-primary" onClick={saveCharter}>
                  Guardar instrucciones fijas
                </button>
              </div>
              {charterOk ? <p className="os-brief-ok">{charterOk}</p> : null}
              <p className="os-brief-lead">Instrucción adicional. También es doctrina.</p>
              {doctrineLines.length ? (
                <ul className="os-brief-doctrine">
                  {doctrineLines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="os-brief-teach-empty">
                  Todavía no hay una instrucción adicional. Las fijas de arriba ya mandan.
                  Ejemplos: «Usa paneles Jinko 550 W», «Inversor Deye siempre híbrido», «Cobertura
                  al 110%», «Noche al 40%», «Sin batería».
                </p>
              )}
              <textarea
                className="os-brief-input"
                rows={2}
                value={lesson}
                placeholder="Prefiere inversor Deye híbrido. Cobertura al 110%. Un panel de más."
                onChange={(event) => {
                  setLesson(event.target.value);
                  setTeachMiss("");
                  setTeachOk("");
                }}
              />
              <div className="os-brief-actions">
                <button
                  type="button"
                  className={`os-btn os-btn-ghost${hearing === "lesson" ? " is-on" : ""}`}
                  onClick={() => dictate("lesson")}
                >
                  <Mic size={16} />
                  {hearing === "lesson" ? "Escuchando…" : "Decirlo"}
                </button>
                <button
                  type="button"
                  className="os-btn os-btn-ghost"
                  onClick={teach}
                  disabled={!lesson.trim()}
                >
                  Guardar como doctrina
                </button>
              </div>
              {teachOk ? <p className="os-brief-ok">{teachOk}</p> : null}
              {teachMiss ? <p className="os-brief-miss">{teachMiss}</p> : null}
              {doctrine.lessons.length ? (
                <ul className="os-brief-lessons">
                  {doctrine.lessons.map((row) => (
                    <li key={row.id}>
                      <div>
                        <p>{row.text}</p>
                        <span>{row.heard.join(" · ")}</span>
                      </div>
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        title="Quitar lección"
                        onClick={() => forget(row.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
