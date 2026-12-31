"use client";

import { useEffect, useRef, useState } from "react";
import {
  clearQuoteDraft,
  listQuoteDrafts,
  loadQuoteDraft,
  quoteFingerprint,
  saveQuoteDraft,
  type QuoteDraft,
  type QuoteDraftDesk,
} from "@/lib/quote-draft";
import { fillBillPhotosFrom } from "@/lib/quote-media";
import { fetchFreshQuote, saveQuoteEverywhere, syncQuotes, type QuoteSaveResult } from "@/lib/quote-sync";
import { sessionGet, sessionRemove, sessionSet } from "@/lib/safe-storage";
import {
  ACTIVE_QUOTE_KEY,
  getSavedQuote,
  loadPendingQuotes,
  loadSavedQuotes,
  pinActiveQuote,
  quoteDeskPath,
  restoreBillPhotos,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { parseQuoteNumber } from "@/lib/quote-number";
import { OPEN_QUOTE_KEY } from "@/lib/saved-visits";
import { SETTINGS_SYNCED_EVENT, syncSharedSettings } from "@/lib/shared-settings-sync";

export function deskOf(q: SavedQuote): QuoteDraftDesk {
  return q.kind === "equipos" || q.kind === "servicios" || q.kind === "kits" ? q.kind : "epc";
}

interface Options {
  desk: QuoteDraftDesk;
  /** Contenido actual del formulario. */
  snapshot: () => SavedQuote | null;
  /** Datos extra del formulario que también van al borrador. */
  extra?: () => unknown;
  step?: () => number | null;
  /** Vuelca una cotización en el formulario. */
  /** Devuelve true si al abrir entró trabajo nuevo que hay que conservar. */
  load: (quote: SavedQuote, draft?: QuoteDraft) => boolean | void;
  /** Prepara un formulario nuevo. Devuelve true si ya trae trabajo que conservar. */
  startNew: () => boolean | void;
  /** Antes de abrir nada. */
  prepare?: () => void;
  /** true si la dirección pide empezar de cero. */
  wantsNew?: (params: URLSearchParams) => boolean;
  /** Si existe, empezar de cero recarga la página en esta dirección. */
  newHref?: string;
  onList: (quotes: SavedQuote[]) => void;
  /** El número ya asignado, aunque el borrador local todavía no lo traiga. */
  onNumber?: (quoteNumber: string) => void;
  /** Lista del servidor, solo si hay una cotización nueva sin tocar. */
  onRemoteList?: (quotes: SavedQuote[]) => void;
  /** Llegaron ajustes compartidos. `untouched` indica que el usuario aún no edita. */
  onSettings?: (info: { untouched: boolean; current: SavedQuote | null }) => void;
}

interface State {
  id: string;
  base: string | null;
  current: SavedQuote | null;
  baseline: string | null;
  touched: boolean;
  hasDraft: boolean;
  lastWritten: string | null;
  ready: boolean;
  gen: number;
}

const EVENTS = ["pointerdown", "keydown", "input", "change", "drop", "paste"] as const;

function setUrlQuote(id: string | null) {
  const url = new URL(window.location.href);
  for (const key of ["nueva", "visita", "kwp", "cliente", "ciudad", "tarifa", "ley1715", "desde"]) {
    url.searchParams.delete(key);
  }
  if (id) url.searchParams.set("quote", id);
  else url.searchParams.delete("quote");
  const next = `${url.pathname}${url.search}`;
  if (next !== `${window.location.pathname}${window.location.search}`) {
    window.history.replaceState(null, "", next);
  }
}

function forgetPin() {
  sessionRemove(OPEN_QUOTE_KEY);
  sessionRemove(ACTIVE_QUOTE_KEY);
}

export function useQuoteSession(options: Options) {
  const opts = useRef(options);
  opts.current = options;
  const st = useRef<State>({
    id: "",
    base: null,
    current: null,
    baseline: null,
    touched: false,
    hasDraft: false,
    lastWritten: null,
    ready: false,
    gen: 0,
  });
  const saving = useRef(false);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [others, setOthers] = useState<QuoteDraft[]>([]);
  const [remote, setRemote] = useState<SavedQuote | null>(null);
  const [notice, setNotice] = useState("");
  const [draftFailed, setDraftFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [, setTick] = useState(0);

  function read(): { quote: SavedQuote; extra: unknown; print: string } | null {
    try {
      const quote = opts.current.snapshot();
      if (!quote) return null;
      quote.id = st.current.id;
      const extra = opts.current.extra?.();
      return { quote, extra, print: quoteFingerprint(quote, extra) };
    } catch {
      return null;
    }
  }

  function isDirty(): boolean {
    const s = st.current;
    if (s.hasDraft) return true;
    if (!s.touched || s.baseline == null) return false;
    const now = read();
    return Boolean(now && now.print !== s.baseline);
  }

  function flush() {
    const s = st.current;
    if (!s.ready || !s.id) return;
    const now = read();
    if (!now) return;
    if (!s.touched && !s.hasDraft) {
      s.baseline = now.print;
      return;
    }
    if (now.print === s.baseline) {
      if (s.hasDraft) {
        clearQuoteDraft(s.id);
        s.hasDraft = false;
        s.lastWritten = null;
      }
      return;
    }
    const step = opts.current.step?.() ?? null;
    const mark = `${step}|${now.print}`;
    if (mark === s.lastWritten) return;
    const ok = saveQuoteDraft({
      desk: opts.current.desk,
      step,
      base: s.base,
      quote: { ...now.quote, rev: 2 },
      extra: now.extra,
    });
    setDraftFailed(!ok);
    if (ok) {
      s.hasDraft = true;
      s.lastWritten = mark;
    }
  }

  function refreshOthers() {
    setOthers(listQuoteDrafts(opts.current.desk).filter((d) => d.quote.id !== st.current.id));
  }

  function begin(id: string, base: string | null, current: SavedQuote | null, dirty: boolean) {
    const s = st.current;
    Object.assign(s, {
      id,
      base,
      current,
      baseline: null,
      touched: dirty,
      hasDraft: dirty,
      lastWritten: null,
      ready: true,
    });
    setRecovered(false);
    setRemote(null);
    setNotice("");
    setLoading(false);
    setReady(true);
    setTick((n) => n + 1);
    refreshOthers();
  }

  function applyNumber(quote?: SavedQuote | null) {
    const quoteNumber = quote?.quoteNumber;
    if (parseQuoteNumber(quoteNumber)) opts.current.onNumber?.(quoteNumber!);
  }

  function withSavedNumber(quote: SavedQuote, saved: SavedQuote | null): SavedQuote {
    if (parseQuoteNumber(quote.quoteNumber) || !parseQuoteNumber(saved?.quoteNumber)) return quote;
    return { ...quote, quoteNumber: saved!.quoteNumber };
  }

  function showSaved(quote: SavedQuote) {
    const pending = loadPendingQuotes()[quote.id];
    begin(quote.id, pending ? pending.base : quote.savedAt, quote, false);
    if (opts.current.load(quote)) st.current.touched = st.current.hasDraft = true;
    applyNumber(quote);
    pinActiveQuote(quote.id);
    sessionSet(OPEN_QUOTE_KEY, quote.id);
    setUrlQuote(quote.id);
  }

  function showDraft(draft: QuoteDraft, saved: SavedQuote | null) {
    const quote = withSavedNumber(fillBillPhotosFrom(draft.quote, saved), saved);
    const pending = loadPendingQuotes()[quote.id];
    // Borradores del formato anterior no traen base.
    const base = pending ? pending.base : draft.base ?? (draft.quote.rev === 2 ? null : saved?.savedAt ?? null);
    begin(quote.id, base, saved ?? quote, true);
    opts.current.load(quote, draft);
    applyNumber(quote);
    applyNumber(saved);
    setRecovered(true);
    setUrlQuote(quote.id);
    if (saved) {
      pinActiveQuote(quote.id);
      sessionSet(OPEN_QUOTE_KEY, quote.id);
      if (!pending && saved.savedAt !== base) setRemote(saved);
    } else forgetPin();
  }

  function showNew() {
    forgetPin();
    begin(crypto.randomUUID(), null, null, false);
    const keep = opts.current.startNew();
    if (keep) st.current.touched = st.current.hasDraft = true;
    setUrlQuote(null);
  }

  function wrongDesk(quote: SavedQuote, explicit: boolean): boolean {
    if (deskOf(quote) === opts.current.desk) return false;
    if (explicit) window.location.replace(quoteDeskPath(quote));
    return true;
  }

  /** Compara lo abierto con la versión vigente del servidor. */
  function reconcile(quote: SavedQuote | null) {
    const s = st.current;
    if (!quote || quote.id !== s.id || saving.current) return;
    if (loadPendingQuotes()[quote.id]) return;
    if (quote.savedAt === s.base) return;
    if (quote.saveId && quote.saveId === s.current?.saveId) {
      // Era nuestro propio guardado pendiente, que ya subió.
      s.base = quote.savedAt;
      s.current = quote;
      s.lastWritten = null;
      flush();
      return;
    }
    if (isDirty()) {
      setRemote(quote);
      return;
    }
    showSaved(quote);
    setNotice("Se cargó la versión más reciente de esta cotización.");
  }

  async function open(id: string, explicit: boolean) {
    try {
      await openInner(id, explicit);
    } catch (error) {
      console.error("[cotizador]", error);
      showNew();
      setNotice("No se pudo abrir esa cotización.");
    }
  }

  async function openInner(id: string, explicit: boolean) {
    const gen = ++st.current.gen;
    let draft = loadQuoteDraft(id);
    if (draft && draft.desk !== opts.current.desk) {
      if (explicit) return void window.location.replace(quoteDeskPath(draft.quote));
      draft = null;
    }
    const cached = getSavedQuote(id) ?? null;
    if (cached && wrongDesk(cached, explicit)) {
      if (!explicit) showNew();
      return;
    }
    if (draft) {
      const quote = await restoreBillPhotos(draft.quote);
      if (gen !== st.current.gen) return;
      showDraft({ ...draft, quote }, cached);
      const fresh = await fetchFreshQuote(id);
      if (gen === st.current.gen && fresh.online) {
        applyNumber(fresh.quote);
        reconcile(fresh.quote);
      }
      return;
    }
    // Se espera la versión del servidor para no mostrar valores viejos.
    st.current.ready = false;
    setLoading(true);
    const fresh = await fetchFreshQuote(id, cached ? 6_000 : 20_000);
    if (gen !== st.current.gen) return;
    if (fresh.quote) {
      if (wrongDesk(fresh.quote, explicit)) {
        if (!explicit) showNew();
        return;
      }
      showSaved(fresh.quote);
      if (!fresh.online) {
        setNotice("Sin conexión con el servidor: se muestra la copia de este equipo.");
        void fetchFreshQuote(id, 25_000).then((late) => {
          if (gen === st.current.gen && late.online) {
            setNotice("");
            reconcile(late.quote);
          }
        });
      }
      return;
    }
    showNew();
    if (explicit) {
      setNotice(
        fresh.online
          ? "Esa cotización ya no existe en el archivo. Se abrió una nueva."
          : "No se pudo descargar esa cotización. Revise la conexión y ábrala de nuevo."
      );
    }
  }

  function boot() {
    const params = new URLSearchParams(window.location.search);
    opts.current.prepare?.();
    opts.current.onList(loadSavedQuotes());
    void syncSharedSettings();
    void syncQuotes().then((list) => {
      if (!list) return;
      opts.current.onList(list);
      const s = st.current;
      if (s.ready && !s.current && !isDirty()) {
        s.touched = false;
        opts.current.onRemoteList?.(list);
      }
      const mine = list.find((q) => q.id === s.id);
      if (s.ready && mine) {
        applyNumber(mine);
        reconcile(mine);
      }
    });
    st.current.gen++;
    if (params.get("nueva") === "1" || opts.current.wantsNew?.(params)) return showNew();
    const urlId = params.get("quote");
    if (urlId) return void open(urlId, true);
    const pinned = sessionGet(OPEN_QUOTE_KEY) || sessionGet(ACTIVE_QUOTE_KEY);
    const pinnedQuote = pinned ? getSavedQuote(pinned) : undefined;
    if (pinnedQuote && deskOf(pinnedQuote) === opts.current.desk) return void open(pinnedQuote.id, false);
    const latest = listQuoteDrafts(opts.current.desk)[0];
    if (latest) return void open(latest.quote.id, false);
    showNew();
  }

  const recover = () => begin(crypto.randomUUID(), null, null, false);
  const api = useRef({ flush, boot, reconcile, isDirty, recover });
  api.current = { flush, boot, reconcile, isDirty, recover };

  useEffect(() => {
    const state = st.current;
    const timer = window.setTimeout(() => {
      try {
        api.current.boot();
      } catch (error) {
        console.error("[cotizador]", error);
        api.current.recover();
      }
    }, 0);
    const touch = (e: Event) => {
      const target = e.target as Element | null;
      if (target?.closest?.("[data-quote-session]")) return;
      st.current.touched = true;
    };
    const hide = () => api.current.flush();
    const visible = () => {
      api.current.flush();
      if (document.visibilityState !== "visible") return;
      void syncSharedSettings();
      const s = st.current;
      if (!s.ready || !s.base) return;
      const gen = s.gen;
      void fetchFreshQuote(s.id).then((fresh) => {
        if (gen !== st.current.gen || !fresh.online) return;
        applyNumber(fresh.quote);
        api.current.reconcile(fresh.quote);
      });
    };
    const online = () =>
      void syncQuotes().then((list) => {
        if (!list) return;
        opts.current.onList(list);
        const s = st.current;
        const mine = list.find((q) => q.id === s.id) ?? null;
        applyNumber(mine);
        if (s.ready) api.current.reconcile(mine);
      });
    const settings = () =>
      opts.current.onSettings?.({ untouched: !api.current.isDirty(), current: st.current.current });
    for (const ev of EVENTS) window.addEventListener(ev, touch, true);
    window.addEventListener("pagehide", hide);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("online", online);
    window.addEventListener(SETTINGS_SYNCED_EVENT, settings);
    return () => {
      window.clearTimeout(timer);
      // También corre si la pantalla falla: el borrador queda escrito.
      api.current.flush();
      state.gen++;
      state.ready = false;
      for (const ev of EVENTS) window.removeEventListener(ev, touch, true);
      window.removeEventListener("pagehide", hide);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("online", online);
      window.removeEventListener(SETTINGS_SYNCED_EVENT, settings);
    };
  }, []);

  // Tras cada cambio se escribe el borrador de inmediato.
  useEffect(() => {
    api.current.flush();
  });

  async function save(patch?: Partial<SavedQuote>, force = false): Promise<QuoteSaveResult | null> {
    const s = st.current;
    if (!s.ready || saving.current) return null;
    const now = read();
    if (!now) return null;
    saving.current = true;
    setBusy(true);
    flush();
    const gen = s.gen;
    const result = await saveQuoteEverywhere({ ...now.quote, ...patch }, s.base, { force });
    saving.current = false;
    setBusy(false);
    opts.current.onList(loadSavedQuotes());
    const kept = result.status === "saved" || result.status === "pending";
    if (gen !== st.current.gen) {
      if (kept) clearQuoteDraft(now.quote.id);
      return result;
    }
    if (result.status === "conflict") {
      setRemote(result.remote);
      s.touched = true;
      return result;
    }
    if (!kept) {
      s.touched = s.hasDraft = true;
      s.baseline = null;
      flush();
      return result;
    }
    const after = read();
    s.current = result.quote;
    if (result.status === "saved") s.base = result.quote.savedAt;
    else s.base = loadPendingQuotes()[s.id]?.base ?? null;
    s.baseline = patch && after ? after.print : now.print;
    s.hasDraft = false;
    s.lastWritten = null;
    s.touched = Boolean(after && after.print !== s.baseline);
    clearQuoteDraft(s.id);
    flush();
    setRecovered(false);
    setRemote(null);
    setNotice("");
    pinActiveQuote(s.id);
    sessionSet(OPEN_QUOTE_KEY, s.id);
    setUrlQuote(s.id);
    return result;
  }

  /** Lo que está en pantalla pasa a ser otra cotización; la original no cambia. */
  function detach(always = false) {
    const s = st.current;
    if (!always && !s.base && !getSavedQuote(s.id)) {
      s.touched = true;
      return;
    }
    flush();
    s.gen++;
    s.id = crypto.randomUUID();
    s.base = null;
    s.current = null;
    s.baseline = null;
    s.touched = s.hasDraft = true;
    s.lastWritten = null;
    forgetPin();
    setUrlQuote(s.id);
    setRecovered(false);
    setRemote(null);
    setNotice("");
    refreshOthers();
    setTick((n) => n + 1);
  }

  function switchTo(id: string) {
    flush();
    void open(id, true);
  }

  function leaveForNew(): boolean {
    const href = opts.current.newHref;
    if (!href) return false;
    st.current.ready = false;
    forgetPin();
    window.location.assign(href);
    return true;
  }

  /** El formulario ya cambió a otro contenido: pasa a ser una cotización nueva. */
  function restart() {
    flush();
    st.current.gen++;
    forgetPin();
    begin(crypto.randomUUID(), null, null, false);
    setUrlQuote(null);
  }

  function startNew() {
    flush();
    if (leaveForNew()) return;
    st.current.gen++;
    showNew();
  }

  function discard() {
    const s = st.current;
    clearQuoteDraft(s.id);
    s.hasDraft = false;
    s.touched = false;
    s.baseline = null;
    const saved = remote ?? getSavedQuote(s.id);
    s.gen++;
    if (saved) void open(saved.id, true);
    else if (!leaveForNew()) showNew();
  }

  return {
    ready,
    loading,
    busy,
    recovered,
    others,
    remote,
    notice,
    draftFailed,
    id: () => st.current.id,
    save,
    detach,
    restart,
    switchTo,
    startNew,
    discard,
    dismiss: () => {
      setRecovered(false);
      setNotice("");
    },
    dropOther: (id: string) => {
      clearQuoteDraft(id);
      refreshOthers();
    },
    saveAsCopy: () => {
      const old = st.current.id;
      detach(true);
      clearQuoteDraft(old);
      refreshOthers();
      return save({ commercialProposalId: undefined });
    },
  };
}

export type QuoteSession = ReturnType<typeof useQuoteSession>;

export function saveMessage(result: QuoteSaveResult, ok: string): string {
  if (result.status === "saved") return ok;
  if (result.status === "pending")
    return `${result.reason} Quedó guardada en este equipo y se subirá sola cuando vuelva la conexión.`;
  if (result.status === "conflict")
    return "No se guardó: esta cotización cambió en otro equipo. Elija qué hacer en el aviso.";
  return `No se pudo guardar. ${result.reason} Su trabajo sigue en pantalla.`;
}

const link = "font-semibold underline";

function when(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("es-CO", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function QuoteSessionBanner({
  session,
  onSaved,
  onCopy,
}: {
  session: QuoteSession;
  onSaved?: (result: QuoteSaveResult) => void;
  onCopy?: () => void;
}) {
  const report = (p: Promise<QuoteSaveResult | null>) =>
    void p.then((r) => {
      if (r) onSaved?.(r);
    });
  return (
    <div data-quote-session data-ready={session.ready && !session.loading ? "1" : "0"} className="print:hidden">
      {session.loading || !session.ready ? (
        <div
          role="status"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#f4efe4]/85 text-sm font-semibold text-[#12241c]"
        >
          {session.loading ? "Cargando la versión más reciente de la cotización…" : "Preparando cotización…"}
        </div>
      ) : null}
      {session.draftFailed ? (
        <div className="os-alert mb-3" data-tone="danger" role="alert">
          <p className="os-alert-text">
            Este navegador no tiene espacio para el borrador automático. Pulse Guardar antes de salir.
          </p>
        </div>
      ) : null}
      {session.remote ? (
        <div className="os-alert mb-3" data-tone="warn" role="alert">
          <div>
            <p className="os-alert-title">Esta cotización se guardó en otro equipo</p>
            <p className="os-alert-text">
              Hay una versión del {when(session.remote.savedAt)}
              {session.remote.savedByName ? ` (${session.remote.savedByName})` : ""}. Sus cambios siguen aquí.
            </p>
            <p className="os-alert-text mt-1 flex flex-wrap gap-3">
              <button type="button" className={link} disabled={session.busy} onClick={() => { onCopy?.(); report(session.saveAsCopy()); }}>
                Guardar lo mío como copia
              </button>
              <button type="button" className={link} disabled={session.busy} onClick={() => session.discard()}>
                Ver la versión del otro equipo
              </button>
              <button
                type="button"
                className={link}
                disabled={session.busy}
                onClick={() => {
                  if (confirm("¿Reemplazar la versión del otro equipo con lo que tiene en pantalla?")) {
                    report(session.save(undefined, true));
                  }
                }}
              >
                Reemplazarla con la mía
              </button>
            </p>
          </div>
        </div>
      ) : session.recovered ? (
        <div className="os-alert mb-3" data-tone="info" role="status">
          <div>
            <p className="os-alert-title">Recuperamos tu cotización en curso</p>
            <p className="os-alert-text">
              Estos cambios están solo en este equipo. Pulse Guardar para verlos en los demás.
            </p>
            <p className="os-alert-text mt-1 flex flex-wrap gap-3">
              <button type="button" className={link} onClick={session.dismiss}>Entendido</button>
              <button type="button" className={link} onClick={session.startNew}>Empezar otra</button>
              <button
                type="button"
                className={link}
                onClick={() => {
                  if (confirm("¿Descartar los cambios sin guardar?")) session.discard();
                }}
              >
                Descartar cambios
              </button>
            </p>
          </div>
        </div>
      ) : null}
      {session.notice ? (
        <div className="os-alert mb-3" data-tone="info" role="status">
          <p className="os-alert-text">
            {session.notice}{" "}
            <button type="button" className={link} onClick={session.dismiss}>Entendido</button>
          </p>
        </div>
      ) : null}
      {session.others.length ? (
        <div className="os-alert mb-3" data-tone="info" role="status">
          <div>
            <p className="os-alert-title">Tiene trabajo sin guardar en este equipo</p>
            {session.others.slice(0, 3).map((d) => (
              <p key={d.quote.id} className="os-alert-text mt-1 flex flex-wrap gap-3">
                <span>{d.quote.clientName?.trim() || d.quote.name || "Sin nombre"} · {when(d.savedAt)}</span>
                <button type="button" className={link} onClick={() => session.switchTo(d.quote.id)}>Continuar</button>
                <button
                  type="button"
                  className={link}
                  onClick={() => {
                    if (confirm("¿Descartar ese borrador?")) session.dropOther(d.quote.id);
                  }}
                >
                  Descartar
                </button>
              </p>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
