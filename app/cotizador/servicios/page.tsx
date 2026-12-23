"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ClientIdFields } from "@/components/ClientIdFields";
import { ClientRutPanel } from "@/components/ClientRutPanel";
import { ContractCedulaCheck } from "@/components/deliverables/ContractCedulaCheck";
import { ParticularTermsEditor } from "@/components/deliverables/ParticularTermsEditor";
import { ClientQuoteShare } from "@/components/cotizador/ClientQuoteShare";
import { EpcProposalView } from "@/components/proposal/EpcProposalView";
import { isAliadoRole } from "@/lib/auth/roles";
import {
  clientWithholdsFromParty,
  displayClientName,
  emptyClientParty,
  withholdingNote,
  type ClientIdType,
  type ClientParty,
} from "@/lib/client-party";
import {
  DEFAULT_TAX_CONFIG,
  loadTaxConfig,
  type ColombiaTaxConfig,
} from "@/lib/colombia-tax";
import { saleFromCost } from "@/lib/eng-labor-addons";
import { IVA_RATE } from "@/lib/pricing";
import {
  blankServiceLine,
  buildServiceProposal,
  MAX_SERVICE_LINES,
  serviceLineFromInventory,
  serviceQuoteTotals,
} from "@/lib/service-quote";
import {
  contractReleased,
  datasheetsReleased,
  resolveClientDeliverables,
} from "@/lib/proposal-bonuses";
import { saveProposal } from "@/lib/proposal-store";
import {
  categoryLabel,
  groupInventoryByCategory,
  loadCustomCategories,
  loadInventory,
} from "@/lib/inventory";
import {
  ACTIVE_QUOTE_KEY,
  getStoredQuoteLines,
  loadSavedQuotes,
  mergeQuotes,
  pinActiveQuote,
  putQuoteLines,
  quotesForCotizador,
  saveQuoteSnapshot,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { OPEN_QUOTE_KEY } from "@/lib/saved-visits";
import {
  clearQuoteDraft,
  loadQuoteDraft,
  saveQuoteDraft,
} from "@/lib/quote-draft";
import {
  blankServiceWarranties,
  cloneWarranties,
  serviceWarrantiesFromSaved,
  type SystemWarranties,
  type WarrantyItem,
} from "@/lib/warranties";
import type { CustomCategory, InventoryItem } from "@/types/inventory";
import type {
  ParticularTerm,
  PaymentKind,
  ProposalToggles,
} from "@/types/proposal";
import type { QuoteLineInput } from "@/lib/quote-engine";

function localISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const field =
  "w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5";

const DEFAULT_SERVICE_DESCRIPTION =
  "Instalación de sistema fotovoltaico según visita y alcance acordado con el cliente.";

function serviceDraftHasWork(quote: SavedQuote) {
  const name = (quote.clientName || "").trim();
  const blank = blankServiceWarranties();
  const warrantiesChanged = Boolean(
    quote.warranties &&
      ((quote.warranties.notes || "").trim() ||
        quote.warranties.items.length !== blank.items.length ||
        quote.warranties.items.some((item, index) => {
          const base = blank.items[index];
          if (!base) return true;
          return (
            item.enabled !== base.enabled ||
            item.label !== base.label ||
            item.years !== base.years ||
            item.detail !== base.detail
          );
        }))
  );
  return Boolean(
    (name && name !== "Cliente") ||
      (quote.clientPhone || "").trim() ||
      (quote.clientEmail || "").trim() ||
      (quote.clientAddress || "").trim() ||
      (quote.clientCity || "").trim() ||
      (quote.clientNit || "").trim() ||
      (quote.quoteLines || []).length ||
      (quote.particularTerms || []).length ||
      (quote.serviceDescription || "").trim() !== DEFAULT_SERVICE_DESCRIPTION ||
      warrantiesChanged
  );
}

function CotizadorServiciosInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<{
    username: string;
    name: string;
    role: string;
  } | null>(null);
  const aliado = isAliadoRole(sessionUser?.role);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [customCats, setCustomCats] = useState<CustomCategory[]>([]);
  const [quoteLines, setQuoteLines] = useState<QuoteLineInput[]>([]);
  const [serviceDescription, setServiceDescription] = useState(
    DEFAULT_SERVICE_DESCRIPTION
  );
  const [addItemId, setAddItemId] = useState("");
  const [addItemQuery, setAddItemQuery] = useState("");
  const [openLineKey, setOpenLineKey] = useState<string | null>(null);
  const [productMenuOpen, setProductMenuOpen] = useState(false);
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const productMenuRef = useRef<HTMLDivElement>(null);
  const [clientName, setClientName] = useState("");
  const [clientCity, setClientCity] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [clientNit, setClientNit] = useState("");
  const [clientDv, setClientDv] = useState("");
  const [clientIdType, setClientIdType] = useState<ClientIdType>("nit");
  const [clientParty, setClientParty] = useState<ClientParty>(emptyClientParty);
  const [chargeIva, setChargeIva] = useState(true);
  const [clientWithholds, setClientWithholds] = useState(false);
  const [clientGranContribuyente, setClientGranContribuyente] = useState(false);
  const [taxConfig, setTaxConfig] = useState<ColombiaTaxConfig>(DEFAULT_TAX_CONFIG);
  const [validUntilDays, setValidUntilDays] = useState(15);
  const [issuedAt, setIssuedAt] = useState(() => localISODate());
  const [advancePercent, setAdvancePercent] = useState(50);
  const [paymentKind, setPaymentKind] = useState<PaymentKind>("two_shot");
  const [particularTerms, setParticularTerms] = useState<ParticularTerm[]>([]);
  const [warranties, setWarranties] = useState<SystemWarranties>(
    blankServiceWarranties
  );
  const [partnerCompanyName, setPartnerCompanyName] = useState("");
  const [partnerLogoDataUrl, setPartnerLogoDataUrl] = useState("");
  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>([]);
  const [saveFlash, setSaveFlash] = useState("");
  const [linkFlash, setLinkFlash] = useState("");
  const [publishingLink, setPublishingLink] = useState(false);
  const [commercialProposalId, setCommercialProposalId] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [recoveredDraft, setRecoveredDraft] = useState(false);
  const restoredDraft = useRef(false);
  const [toggles, setToggles] = useState<ProposalToggles>({
    showTir: false,
    showRoiPayback: false,
    showDeductionLey1715: false,
    showIvaAranceles: false,
    showDepreciacion: false,
    showCharts: false,
    deliverables: {
      fichas: false,
      explicacion: false,
      manual: false,
      "primera-factura": false,
      certificado: false,
      contrato: false,
    },
  });
  const editingQuoteId = useRef<string | undefined>(undefined);

  const visibleQuotes = quotesForCotizador(savedQuotes, {
    aliado,
    username: sessionUser?.username,
    kind: "servicios",
  });
  const activeInventory = inventory.filter((i) => i.active);
  const grouped = useMemo(
    () => groupInventoryByCategory(activeInventory, customCats, addItemQuery),
    [inventory, customCats, addItemQuery]
  );

  const selectedProduct = activeInventory.find((item) => item.id === addItemId);
  const productLabel = selectedProduct
    ? `${selectedProduct.brand} · ${selectedProduct.model || selectedProduct.name}`
    : grouped.length
      ? "Seleccionar…"
      : "Sin coincidencias";

  useEffect(() => {
    if (!addItemQuery.trim()) return;
    setProductMenuOpen(true);
    setOpenCategory((current) =>
      current && grouped.some((group) => group.id === current)
        ? current
        : (grouped[0]?.id ?? null)
    );
  }, [addItemQuery, grouped]);

  useEffect(() => {
    if (!productMenuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!productMenuRef.current?.contains(event.target as Node)) {
        setProductMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [productMenuOpen]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setSessionUser(data.user);
      })
      .catch(() => null);
  }, []);

  useEffect(() => {
    const items = loadInventory();
    setInventory(items);
    setCustomCats(loadCustomCategories());
    setTaxConfig(loadTaxConfig());
    const urlQuote = searchParams.get("quote");
    let openId: string | null =
      urlQuote ||
      (typeof window !== "undefined"
        ? sessionStorage.getItem(OPEN_QUOTE_KEY) ||
          sessionStorage.getItem(ACTIVE_QUOTE_KEY)
        : null);
    const localQuotes = loadSavedQuotes();
    for (const q of localQuotes) {
      if (q.quoteLines?.length) putQuoteLines(q.id, q.quoteLines);
    }
    setSavedQuotes(localQuotes);
    if (openId) {
      const requestedId = openId;
      const q = localQuotes.find((row) => row.id === requestedId);
      if (q?.kind === "kits") {
        if (urlQuote) {
          window.location.replace(
            `/cotizador/kits?quote=${encodeURIComponent(requestedId)}`
          );
          return;
        }
        openId = null;
      }
      const otherDesk =
        q?.kind === "equipos" ||
        q?.kind === "kits" ||
        q?.kind === "epc" ||
        Boolean(q && !q.kind && q.systemKwp);
      if (otherDesk && urlQuote) {
        window.location.replace(
          q?.kind === "equipos"
            ? `/cotizador/equipos?quote=${encodeURIComponent(requestedId)}`
            : `/cotizador?quote=${encodeURIComponent(requestedId)}`
        );
        return;
      }
      if (otherDesk) openId = null;
      else if (q?.kind === "servicios") loadQuote(q, items);
    }
    const draft = loadQuoteDraft("servicios");
    const draftIsService =
      draft?.quote &&
      (draft.quote.kind === "servicios" || draft.quote.kind == null);
    const restoreDraft =
      Boolean(draftIsService) &&
      Boolean(draft && serviceDraftHasWork(draft.quote)) &&
      (!urlQuote || draft?.quote.id === urlQuote || !openId);
    if (restoreDraft && draft) {
      loadQuote(draft.quote, items, draft.quote.quoteLines ?? []);
      restoredDraft.current = true;
      setRecoveredDraft(true);
      openId = draft.quote.id;
    }
    void fetch("/api/archivo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.quotes) return;
        const merged = mergeQuotes(loadSavedQuotes(), data.quotes);
        merged.forEach((row) => {
          try {
            saveQuoteSnapshot(row, { replaceLines: false });
          } catch {
            /* quota */
          }
        });
        setSavedQuotes(merged);
        if (openId && !restoredDraft.current) {
          const q = merged.find((row) => row.id === openId);
          if (q?.kind === "servicios") loadQuote(q, items);
        }
      });
    setHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const snapshotRef = useRef<() => SavedQuote>(() => undefined as never);
  snapshotRef.current = () => snapshotCurrent();

  function flushServiceDraft() {
    try {
      const quote = snapshotRef.current();
      if (!serviceDraftHasWork(quote)) return;
      saveQuoteDraft(quote, null, "servicios");
    } catch {
      /* el borrador nunca debe romper la pantalla */
    }
  }

  useEffect(() => {
    if (!hydrated) return;
    flushServiceDraft();
    // El borrador se escribe al momento: si la pantalla cae, Reintentar lo recupera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    hydrated,
    clientName,
    clientCity,
    clientEmail,
    clientPhone,
    clientAddress,
    clientNit,
    clientDv,
    clientIdType,
    clientParty,
    chargeIva,
    clientWithholds,
    clientGranContribuyente,
    validUntilDays,
    issuedAt,
    advancePercent,
    paymentKind,
    particularTerms,
    warranties,
    serviceDescription,
    quoteLines,
    commercialProposalId,
    toggles,
    partnerCompanyName,
    partnerLogoDataUrl,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    const flush = () => flushServiceDraft();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", flush);
    return () => {
      flush();
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", flush);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  function startBlankServiceQuote() {
    clearQuoteDraft("servicios");
    restoredDraft.current = false;
    setRecoveredDraft(false);
    editingQuoteId.current = undefined;
    setClientName("");
    setClientCity("");
    setClientEmail("");
    setClientPhone("");
    setClientAddress("");
    setClientNit("");
    setClientDv("");
    setClientIdType("nit");
    setClientParty(emptyClientParty());
    setChargeIva(true);
    setClientWithholds(false);
    setClientGranContribuyente(false);
    setValidUntilDays(15);
    setIssuedAt(localISODate());
    setAdvancePercent(50);
    setPaymentKind("two_shot");
    setParticularTerms([]);
    setWarranties(blankServiceWarranties());
    setServiceDescription(DEFAULT_SERVICE_DESCRIPTION);
    setQuoteLines([]);
    setCommercialProposalId("");
    setOpenLineKey(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("quote");
    window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  }

  const totals = useMemo(
    () =>
      serviceQuoteTotals(quoteLines, inventory, {
        chargeIva,
        clientWithholds,
        clientGranContribuyente,
        taxConfig,
      }),
    [
      quoteLines,
      inventory,
      chargeIva,
      clientWithholds,
      clientGranContribuyente,
      taxConfig,
    ]
  );

  const liveProposal = useMemo(() => {
    if (!hydrated) return null;
    const proposal = buildServiceProposal({
      id: "preview",
      issuedAt,
      validUntilDays,
      clientName,
      clientCity,
      clientEmail,
      clientPhone,
      clientAddress,
      clientNit,
      clientDv,
      clientIdType,
      withholdingsNote:
        clientNit || clientParty.nit
          ? withholdingNote({
              ...clientParty,
              agenteRetenedorFuente:
                clientWithholds || clientParty.agenteRetenedorFuente,
              granContribuyente: clientGranContribuyente,
            })
          : undefined,
      partnerLogoDataUrl: aliado ? partnerLogoDataUrl : undefined,
      companyName: aliado ? partnerCompanyName : undefined,
      paymentKind,
      advancePercent,
      totals,
      serviceDescription,
      warranties,
      particularTerms,
    });
    return { ...proposal, toggles };
  }, [
    hydrated,
    issuedAt,
    validUntilDays,
    clientName,
    clientCity,
    clientEmail,
    clientPhone,
    clientAddress,
    clientNit,
    clientDv,
    clientIdType,
    clientParty,
    clientWithholds,
    clientGranContribuyente,
    aliado,
    partnerLogoDataUrl,
    partnerCompanyName,
    paymentKind,
    advancePercent,
    totals,
    serviceDescription,
    warranties,
    particularTerms,
    toggles,
  ]);

  function applyParty(party: ClientParty) {
    setClientParty(party);
    const name = displayClientName(party);
    if (name) setClientName(name);
    if (party.city) setClientCity(party.city);
    if (party.email) setClientEmail(party.email);
    if (party.phone) setClientPhone(party.phone);
    if (party.address) setClientAddress(party.address);
    if (party.nit) setClientNit(party.nit);
    if (party.dv && party.idType !== "cc") setClientDv(party.dv);
    setClientIdType(party.idType || "nit");
    if (party.idType === "cc") setClientDv("");
    setClientWithholds(clientWithholdsFromParty(party));
    setClientGranContribuyente(
      party.granContribuyente || party.agenteRetenedorIva
    );
  }

  function patchWarranty(id: string, patch: Partial<WarrantyItem>) {
    setWarranties((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  function addWarrantyLine() {
    setWarranties((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: `custom-${crypto.randomUUID().slice(0, 8)}`,
          label: "Garantía adicional",
          years: 1,
          detail: "",
          enabled: true,
        },
      ],
    }));
  }

  function removeWarrantyLine(id: string) {
    setWarranties((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== id),
    }));
  }

  function patchLine(key: string, patch: Partial<QuoteLineInput>) {
    setQuoteLines((rows) =>
      rows.map((row) => (row.key === key ? { ...row, ...patch } : row))
    );
  }

  function addCustomLine() {
    if (quoteLines.length >= MAX_SERVICE_LINES) return;
    const line = blankServiceLine("Descripción del servicio");
    setQuoteLines((rows) => [...rows, line]);
    setOpenLineKey(line.key);
  }

  function addFromInventory(itemId: string) {
    const id = itemId || addItemId;
    const item = inventory.find((i) => i.id === id);
    if (!item || quoteLines.length >= MAX_SERVICE_LINES) return;
    const line = serviceLineFromInventory(item, 1);
    setQuoteLines((rows) => [...rows, line]);
    setOpenLineKey(line.key);
    setAddItemId("");
  }

  function loadQuote(
    q: SavedQuote,
    items?: InventoryItem[],
    linesOverride?: QuoteLineInput[]
  ) {
    editingQuoteId.current = q.id;
    pinActiveQuote(q.id);
    setClientName(q.clientName);
    setClientCity(q.clientCity);
    setClientEmail(q.clientEmail || "");
    setClientPhone(q.clientPhone || "");
    setClientAddress(q.clientAddress || "");
    setClientNit(q.clientNit || "");
    setClientDv(q.clientDv || "");
    setClientIdType(q.clientIdType || q.clientParty?.idType || "nit");
    if (q.clientParty) setClientParty({ ...emptyClientParty(), ...q.clientParty });
    setClientWithholds(q.clientWithholds ?? false);
    setClientGranContribuyente(q.clientGranContribuyente ?? false);
    setChargeIva(q.chargeIva);
    setValidUntilDays(q.validUntilDays ?? 15);
    setIssuedAt(q.issuedAt || localISODate());
    setAdvancePercent(q.advancePercent || 50);
    setPaymentKind(
      q.paymentKind === "one_shot" || q.paymentKind === "two_shot"
        ? q.paymentKind
        : "two_shot"
    );
    setCommercialProposalId(q.commercialProposalId ?? "");
    if (q.toggles) setToggles(q.toggles);
    setWarranties(serviceWarrantiesFromSaved(q.warranties));
    setParticularTerms(q.particularTerms ?? []);
    if (q.partnerCompanyName) setPartnerCompanyName(q.partnerCompanyName);
    if (q.partnerLogoDataUrl) setPartnerLogoDataUrl(q.partnerLogoDataUrl);
    setServiceDescription(q.serviceDescription || DEFAULT_SERVICE_DESCRIPTION);
    const lines =
      linesOverride ?? getStoredQuoteLines(q.id) ?? q.quoteLines ?? [];
    setQuoteLines(lines.slice(0, MAX_SERVICE_LINES));
    setOpenLineKey(null);
    void items;
  }

  function snapshotCurrent(name?: string): SavedQuote {
    if (!editingQuoteId.current) editingQuoteId.current = crypto.randomUUID();
    return {
      id: editingQuoteId.current,
      kind: "servicios",
      name:
        name ||
        `${clientName || "Servicios"} · ${quoteLines.length} ítem${
          quoteLines.length === 1 ? "" : "s"
        }`,
      savedAt: new Date().toISOString(),
      serviceDescription,
      clientName: clientName || "Cliente",
      clientCity,
      clientEmail,
      clientPhone,
      clientAddress,
      clientNit,
      clientDv,
      clientIdType,
      clientParty,
      systemKwp: 0,
      peakSunHours: 0,
      energyTariff: 0,
      includeBattery: false,
      batteryKwh: 0,
      mount: "cubierta",
      softCostPercent: 0,
      overheadPercent: 0,
      clientWithholds,
      clientGranContribuyente,
      chargeIva,
      applyLey1715: false,
      monthlyConsumption: 0,
      executionDays: 5,
      validUntilDays,
      issuedAt,
      advancePercent,
      paymentKind,
      twoStartPercent: advancePercent,
      equipmentIds: {},
      qty: {
        panels: 0,
        inverters: 0,
        batteries: 0,
        structure: 0,
        cabling: 0,
        protectionDc: 0,
        protectionAc: 0,
      },
      quoteLines,
      qtyLocked: true,
      toggles,
      warranties: cloneWarranties(warranties, { keepEmpty: true }),
      particularTerms,
      commercialProposalId: commercialProposalId || undefined,
      channel: aliado ? "aliado" : "genera",
      savedBy: sessionUser?.username,
      savedByName: sessionUser?.name,
      partnerCompanyName: aliado ? partnerCompanyName : undefined,
      partnerLogoDataUrl: aliado ? partnerLogoDataUrl : undefined,
    };
  }

  async function persistQuote(q: SavedQuote) {
    try {
      editingQuoteId.current = q.id;
      const saved = saveQuoteSnapshot({ ...q, qtyLocked: true }, { replaceLines: true });
      putQuoteLines(saved.id, saved.quoteLines ?? []);
      pinActiveQuote(saved.id);
      sessionStorage.setItem(OPEN_QUOTE_KEY, saved.id);
      const url = new URL(window.location.href);
      url.searchParams.set("quote", saved.id);
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
      setSavedQuotes(loadSavedQuotes());
      const res = await fetch("/api/archivo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quote: saved }),
      });
      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (data?.quotes) {
          const merged = mergeQuotes(loadSavedQuotes(), data.quotes);
          merged.forEach((row) => {
            try {
              saveQuoteSnapshot(row, { replaceLines: false });
            } catch {
              /* quota */
            }
          });
          saveQuoteSnapshot(saved, { replaceLines: true });
          putQuoteLines(saved.id, saved.quoteLines ?? []);
          setSavedQuotes(loadSavedQuotes());
        }
      }
      clearQuoteDraft("servicios");
      setRecoveredDraft(false);
      setSaveFlash(
        res.ok
          ? "Cotización de servicios guardada."
          : "Se guardó en este equipo, pero no llegó al servidor."
      );
    } catch {
      setSaveFlash("No se pudo guardar.");
    }
    window.setTimeout(() => setSaveFlash(""), 4000);
  }

  async function publishCommercial(opts?: {
    fichas?: boolean;
    contrato?: boolean;
    open?: boolean;
    doc?: "quote" | "contrato";
  }) {
    if (!liveProposal) return;
    const id = crypto.randomUUID();
    const fichas = opts?.fichas ?? datasheetsReleased(toggles);
    const contrato =
      opts?.contrato ??
      (opts?.doc === "contrato" ? true : contractReleased(toggles));
    const nextToggles = {
      ...toggles,
      deliverables: {
        ...resolveClientDeliverables(toggles),
        fichas,
        contrato,
      },
    };
    setToggles(nextToggles);
    const proposal = { ...liveProposal, id, toggles: nextToggles };
    saveProposal(proposal);
    setPublishingLink(true);
    try {
      const res = await fetch("/api/propuestas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(proposal),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setLinkFlash(data.error || "No se pudo publicar.");
        return;
      }
    } catch {
      setLinkFlash("Sin conexión para publicar.");
      return;
    } finally {
      setPublishingLink(false);
    }
    setCommercialProposalId(id);
    const saved = snapshotCurrent();
    saved.commercialProposalId = id;
    saved.toggles = nextToggles;
    void persistQuote(saved);
    const path =
      opts?.doc === "contrato"
        ? `/propuesta/epc/${id}/contrato`
        : `/propuesta/epc/${id}`;
    await navigator.clipboard?.writeText(`${window.location.origin}${path}`).catch(
      () => undefined
    );
    setLinkFlash(
      opts?.doc === "contrato"
        ? "Enlace nuevo del contrato copiado. El que ya envió no cambia. Envíe este."
        : "Enlace nuevo copiado. El que ya envió queda igual. Envíe este para que el cliente vea esta versión."
    );
    if (opts?.open !== false) {
      window.open(path, "_blank", "noopener,noreferrer");
    }
    window.setTimeout(() => setLinkFlash(""), 4500);
  }

  function setPayMode(value: "one_shot" | "two_shot") {
    setPaymentKind(value);
    setAdvancePercent(value === "one_shot" ? 100 : 50);
  }

  return (
    <AppShell
      title="Cotizador de servicios"
      subtitle="Instalación, cargadores u otros · descripción libre + inventario"
      actions={
        <>
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => void persistQuote(snapshotCurrent())}
          >
            Guardar cotización
          </button>
          <button
            type="button"
            className="os-btn os-btn-ghost"
            disabled={!liveProposal || publishingLink || quoteLines.length === 0}
            onClick={() => void publishCommercial()}
          >
            {publishingLink ? "Publicando…" : "Publicar enlace"}
          </button>
        </>
      }
    >
      {recoveredDraft ? (
        <div className="os-alert print:hidden mb-3" data-tone="info" role="status">
          <div>
            <p className="os-alert-title">Recuperamos tu cotización en curso</p>
            <p className="os-alert-text">
              Se guarda sola mientras trabajas. Si prefieres empezar de cero, usa el botón.{" "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => startBlankServiceQuote()}
              >
                Empezar en blanco
              </button>{" "}
              ·{" "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => setRecoveredDraft(false)}
              >
                Entendido
              </button>
            </p>
          </div>
        </div>
      ) : null}
      {saveFlash ? <p className="mb-3 text-sm text-[#1f6b45]">{saveFlash}</p> : null}
      {commercialProposalId ? <ClientQuoteShare proposalId={commercialProposalId} /> : null}
      {linkFlash ? <p className="mb-3 text-sm text-[#1f6b45]">{linkFlash}</p> : null}

      {visibleQuotes.length ? (
        <p className="os-page-intro mb-4 text-xs text-[#6b6458]">
          Recientes:{" "}
          {visibleQuotes.slice(0, 6).map((q) => (
            <button
              key={q.id}
              type="button"
              className="mr-2 underline"
              onClick={() => loadQuote(q)}
            >
              {q.name}
            </button>
          ))}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 space-y-5 lg:order-1">
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <ClientRutPanel
              party={clientParty}
              onChange={setClientParty}
              onApply={applyParty}
            />
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Cliente</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block font-medium">Nombre</span>
                <input
                  className={field}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Correo</span>
                <input
                  className={field}
                  type="email"
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Teléfono</span>
                <input
                  className={field}
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                />
              </label>
              <label className="block text-sm sm:col-span-2">
                <span className="mb-1 block font-medium">Dirección</span>
                <input
                  className={field}
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Ciudad</span>
                <input
                  className={field}
                  value={clientCity}
                  onChange={(e) => setClientCity(e.target.value)}
                />
              </label>
              <div className="sm:col-span-2">
                <ClientIdFields
                  idType={clientIdType}
                  number={clientNit}
                  dv={clientDv}
                  onType={(next) => {
                    setClientIdType(next);
                    if (next === "cc") setClientDv("");
                    setClientParty((p) => ({
                      ...p,
                      idType: next,
                      dv: next === "cc" ? "" : p.dv,
                      personType: next === "cc" ? "natural" : p.personType,
                    }));
                  }}
                  onNumber={(next) => {
                    setClientNit(next);
                    setClientParty((p) => ({ ...p, nit: next }));
                  }}
                  onDv={(next) => {
                    setClientDv(next);
                    setClientParty((p) => ({ ...p, dv: next }));
                  }}
                />
              </div>
            </div>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={clientWithholds}
                onChange={(e) => setClientWithholds(e.target.checked)}
              />
              Cliente agente retenedor
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={clientGranContribuyente}
                onChange={(e) => setClientGranContribuyente(e.target.checked)}
              />
              Gran contribuyente
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={chargeIva}
                onChange={(e) => setChargeIva(e.target.checked)}
              />
              Cobrar IVA en ítems gravados
            </label>
            <div className="mt-4">
              <ContractCedulaCheck
                clientName={clientName}
                clientIdType={clientIdType}
                clientNit={clientNit}
                clientDv={clientDv}
              />
            </div>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Descripción del alcance</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Usted la escribe. Sale en la propuesta al cliente.
            </p>
            <textarea
              className={`${field} mt-3 min-h-[120px]`}
              value={serviceDescription}
              onChange={(e) => setServiceDescription(e.target.value)}
              placeholder="Ej.: Instalación de cargadores Wallbox 7 kW en parqueadero, con canalización y puesta a tierra…"
            />
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">
                Ítems ({quoteLines.length}/{MAX_SERVICE_LINES})
              </h2>
              <button
                type="button"
                className="rounded-xl border border-[#0f3d2e] px-3 py-2 text-sm font-semibold text-[#0f3d2e]"
                disabled={quoteLines.length >= MAX_SERVICE_LINES}
                onClick={addCustomLine}
              >
                + Ítem libre
              </button>
            </div>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Agregue servicios a mano o productos del inventario. Edite
              descripción, cantidad y precio.
            </p>

            <div className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-[#d8d2c4] p-3">
              <label className="min-w-[140px] flex-1 text-sm">
                <span className="mb-1 block font-medium">Buscar inventario</span>
                <input
                  className={field}
                  value={addItemQuery}
                  onChange={(e) => setAddItemQuery(e.target.value)}
                  placeholder="Marca, modelo…"
                  disabled={quoteLines.length >= MAX_SERVICE_LINES}
                />
              </label>
              <div
                ref={productMenuRef}
                className="relative min-w-[200px] flex-[2] text-sm"
              >
                <span className="mb-1 block font-medium">Producto</span>
                <button
                  type="button"
                  className={`${field} flex items-center justify-between gap-2 text-left disabled:opacity-50`}
                  aria-expanded={productMenuOpen}
                  aria-haspopup="listbox"
                  disabled={quoteLines.length >= MAX_SERVICE_LINES}
                  onClick={() => setProductMenuOpen((open) => !open)}
                >
                  <span className={selectedProduct ? "text-[#12241c]" : "text-[#6d7c74]"}>
                    {productLabel}
                  </span>
                  <span aria-hidden className="text-[#6d7c74]">
                    {productMenuOpen ? "▴" : "▾"}
                  </span>
                </button>
                {productMenuOpen ? (
                  <div className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-[#e6e0d4] bg-white shadow-lg">
                    {grouped.length === 0 ? (
                      <p className="px-3 py-3 text-sm text-[#6d7c74]">
                        Sin coincidencias
                      </p>
                    ) : (
                      grouped.map((group) => {
                        const open = openCategory === group.id;
                        return (
                          <div
                            key={group.id}
                            className="border-b border-[#eee8dc] last:border-b-0"
                          >
                            <button
                              type="button"
                              className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm font-semibold text-[#12241c] hover:bg-[#f7f4ee]"
                              aria-expanded={open}
                              onClick={() =>
                                setOpenCategory(open ? null : group.id)
                              }
                            >
                              <span>{group.label}</span>
                              <span className="flex items-center gap-2 text-xs font-medium text-[#6d7c74]">
                                {group.items.length}
                                <span aria-hidden>{open ? "▴" : "▾"}</span>
                              </span>
                            </button>
                            {open ? (
                              <ul className="max-h-56 space-y-1 overflow-y-auto border-t border-[#eee8dc] bg-[#fbfaf6] px-2 py-2">
                                {group.items.map((item) => {
                                  const selected = addItemId === item.id;
                                  return (
                                    <li key={item.id}>
                                      <button
                                        type="button"
                                        className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                                          selected
                                            ? "bg-[#0f3d2e] font-medium text-white"
                                            : "text-[#12241c] hover:bg-white"
                                        }`}
                                        onClick={() => {
                                          setAddItemId(item.id);
                                          setProductMenuOpen(false);
                                        }}
                                      >
                                        {item.brand} · {item.model || item.name}
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!addItemId || quoteLines.length >= MAX_SERVICE_LINES}
                onClick={() => addFromInventory(addItemId)}
              >
                Agregar del inventario
              </button>
            </div>

            <div className="mt-4 space-y-3">
              {quoteLines.length === 0 ? (
                <p className="text-sm text-[#6d7c74]">
                  Aún no hay ítems. Sume un servicio libre o del inventario.
                </p>
              ) : null}
              {quoteLines.map((line) => {
                const item = inventory.find((i) => i.id === line.itemId);
                const sale = saleFromCost(line.costUnitCOP, line.marginPercent);
                const lineIva =
                  chargeIva && line.applyIva
                    ? Math.round(sale * IVA_RATE)
                    : 0;
                const open = openLineKey === line.key;
                const title =
                  (line.label || "Ítem").split("\n")[0].trim() || "Ítem";
                return (
                  <div
                    key={line.key}
                    className="overflow-hidden rounded-xl border border-[#eee8dc] text-sm"
                  >
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenLineKey(open ? null : line.key)
                        }
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-[#12241c]">
                            {title}
                          </span>
                          <span className="block truncate text-xs text-[#6d7c74]">
                            {item
                              ? `${categoryLabel(item.category)} · inventario`
                              : "Ítem libre"}{" "}
                            · {line.qty} und · {cop.format(sale)}
                            {lineIva ? ` · IVA ${cop.format(lineIva)}` : ""}
                          </span>
                        </span>
                        <span aria-hidden className="text-[#6d7c74]">
                          {open ? "▴" : "▾"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="shrink-0 text-xs font-semibold text-[#9b2c2c] underline"
                        onClick={() => {
                          setQuoteLines((rows) =>
                            rows.filter((r) => r.key !== line.key)
                          );
                          setOpenLineKey((current) =>
                            current === line.key ? null : current
                          );
                        }}
                      >
                        Quitar
                      </button>
                    </div>
                    {open ? (
                      <div className="border-t border-[#eee8dc] px-3 py-3">
                        <label className="block">
                          Descripción
                          <textarea
                            className={`${field} mt-1 min-h-[64px]`}
                            value={line.label || ""}
                            onChange={(e) =>
                              patchLine(line.key, { label: e.target.value })
                            }
                          />
                        </label>
                        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                          <label>
                            Cantidad
                            <input
                              type="number"
                              min={0}
                              step="any"
                              className={`${field} mt-1`}
                              value={line.qty}
                              onChange={(e) =>
                                patchLine(line.key, {
                                  qty: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                            />
                          </label>
                          <label>
                            Precio unit. (costo)
                            <input
                              type="number"
                              min={0}
                              className={`${field} mt-1`}
                              value={line.costUnitCOP}
                              onChange={(e) =>
                                patchLine(line.key, {
                                  costUnitCOP: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                })
                              }
                            />
                          </label>
                          {!aliado ? (
                            <label>
                              Margen %
                              <input
                                type="number"
                                className={`${field} mt-1`}
                                value={line.marginPercent}
                                onChange={(e) =>
                                  patchLine(line.key, {
                                    marginPercent: Number(e.target.value) || 0,
                                  })
                                }
                              />
                            </label>
                          ) : null}
                        </div>
                        <label className="mt-3 flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            checked={Boolean(line.applyIva)}
                            onChange={(e) =>
                              patchLine(line.key, { applyIva: e.target.checked })
                            }
                          />
                          IVA 19% en este ítem
                        </label>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {!aliado ? (
              <div className="mt-4 grid gap-2 rounded-2xl border border-[#1f6b45]/30 bg-[#e8f6ee] px-3 py-3 text-sm sm:grid-cols-3">
                <p>
                  <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                    Costo sin margen
                  </span>
                  <span className="font-semibold fin-kpi-cost">
                    {cop.format(totals.costCOP)}
                  </span>
                </p>
                <p>
                  <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                    Ganancia neta
                  </span>
                  <span className="font-semibold fin-kpi-in">
                    {cop.format(totals.pl.netProfitCOP)}
                  </span>
                  <span className="mt-1 block text-[11px] text-[#4d5c55]">
                    {totals.pl.netMarginPercent.toLocaleString("es-CO", {
                      maximumFractionDigits: 1,
                    })}
                    % sobre la venta · bruta{" "}
                    {cop.format(totals.subtotalCOP - totals.costCOP)}
                  </span>
                </p>
                <p>
                  <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                    Total con IVA
                  </span>
                  <span className="font-semibold fin-kpi-pass">
                    {cop.format(totals.totalCOP)}
                  </span>
                  <span className="mt-1 block text-[11px] fin-kpi-pass">
                    IVA {cop.format(totals.ivaCOP)}
                  </span>
                </p>
              </div>
            ) : null}
            <dl className="os-quote-sum mt-4">
              <div>
                <dt>Subtotal</dt>
                <dd>{cop.format(totals.subtotalCOP)}</dd>
              </div>
              <div>
                <dt>IVA</dt>
                <dd>{cop.format(totals.ivaCOP)}</dd>
              </div>
              <div data-tone="ok">
                <dt>Total</dt>
                <dd>{cop.format(totals.totalCOP)}</dd>
              </div>
            </dl>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Garantías del sistema</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Este texto aparece al final de la cotización comercial. Encienda
              solo las partidas de este servicio, cambie años o detalle, o
              quítelas. Lo que edite aquí es lo que ve el cliente.
            </p>
            <div className="mt-4 space-y-3">
              {warranties.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#ddd6c8] bg-[#fbfaf6] px-3 py-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={item.enabled}
                        onChange={(e) =>
                          patchWarranty(item.id, { enabled: e.target.checked })
                        }
                      />
                      Incluir en la cotización
                    </label>
                    <button
                      type="button"
                      className="text-xs text-[#9b2c2c]"
                      onClick={() => removeWarrantyLine(item.id)}
                    >
                      Quitar
                    </button>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1.4fr_0.6fr]">
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium">Concepto</span>
                      <input
                        className={`${field} mt-1 bg-white`}
                        value={item.label}
                        onChange={(e) =>
                          patchWarranty(item.id, { label: e.target.value })
                        }
                      />
                    </label>
                    <label className="block text-sm">
                      <span className="mb-1 block font-medium">Años</span>
                      <input
                        type="number"
                        min={0}
                        step={1}
                        className={`${field} mt-1 bg-white`}
                        value={item.years}
                        onChange={(e) =>
                          patchWarranty(item.id, {
                            years: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-sm">
                    <span className="mb-1 block font-medium">
                      Detalle (opcional)
                    </span>
                    <input
                      className={`${field} mt-1 bg-white`}
                      value={item.detail}
                      placeholder="fábrica, corrosión, ≥80%…"
                      onChange={(e) =>
                        patchWarranty(item.id, { detail: e.target.value })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium">
                Nota adicional de garantías
              </span>
              <textarea
                rows={3}
                className={`${field} mt-1`}
                value={warranties.notes}
                placeholder="Condiciones, exclusiones o cobertura extra para este servicio."
                onChange={(e) =>
                  setWarranties((current) => ({
                    ...current,
                    notes: e.target.value,
                  }))
                }
              />
            </label>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={addWarrantyLine}
                className="rounded-xl bg-[#0f2a1f] px-3 py-2 text-sm font-medium text-white"
              >
                Agregar garantía
              </button>
              <button
                type="button"
                onClick={() => setWarranties(blankServiceWarranties())}
                className="rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-sm"
              >
                Restaurar partidas apagadas
              </button>
            </div>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Pago y vigencia</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
                  paymentKind === "one_shot"
                    ? "bg-[#0f2a1f] text-white"
                    : "border border-[#d8d2c4] bg-white"
                }`}
                onClick={() => setPayMode("one_shot")}
              >
                1 solo contado
              </button>
              <button
                type="button"
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
                  paymentKind === "two_shot"
                    ? "bg-[#0f2a1f] text-white"
                    : "border border-[#d8d2c4] bg-white"
                }`}
                onClick={() => setPayMode("two_shot")}
              >
                2 contados
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {paymentKind === "two_shot" ? (
                <label className="block text-sm">
                  Anticipo %
                  <input
                    type="number"
                    min={1}
                    max={99}
                    className={`${field} mt-1`}
                    value={advancePercent}
                    onChange={(e) =>
                      setAdvancePercent(
                        Math.min(99, Math.max(1, Number(e.target.value) || 50))
                      )
                    }
                  />
                </label>
              ) : null}
              <label className="block text-sm">
                Vigencia (días)
                <input
                  type="number"
                  min={1}
                  max={45}
                  className={`${field} mt-1`}
                  value={validUntilDays}
                  onChange={(e) =>
                    setValidUntilDays(
                      Math.min(45, Math.max(1, Number(e.target.value) || 15))
                    )
                  }
                />
              </label>
              <label className="block text-sm">
                Fecha
                <input
                  type="date"
                  className={`${field} mt-1`}
                  value={issuedAt}
                  onChange={(e) => setIssuedAt(e.target.value)}
                />
              </label>
            </div>
            <div className="mt-4">
              <ParticularTermsEditor
                terms={particularTerms}
                onChange={setParticularTerms}
              />
            </div>
          </section>
        </div>

        <div className="min-w-0 lg:order-2">
          {liveProposal ? (
            <EpcProposalView proposal={liveProposal} embedded />
          ) : (
            <p className="text-sm text-[#6d7c74]">Preparando propuesta…</p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function CotizadorServiciosPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Cotizador de servicios" subtitle="Cargando…">
          <p className="text-sm text-[#6d7c74]">Cargando…</p>
        </AppShell>
      }
    >
      <CotizadorServiciosInner />
    </Suspense>
  );
}
