"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { QuoteSessionBanner, saveMessage, useQuoteSession } from "@/components/cotizador/QuoteSession";
import { AppShell } from "@/components/AppShell";
import { ClientIdFields } from "@/components/ClientIdFields";
import { ClientRutPanel } from "@/components/ClientRutPanel";
import { ContractCedulaCheck } from "@/components/deliverables/ContractCedulaCheck";
import { ParticularTermsEditor } from "@/components/deliverables/ParticularTermsEditor";
import {
  CONTRACT_EDITS_EVENT,
  CONTRACT_EDITS_KEY,
  cleanContractEdits,
  loadLocalContractEdits,
  rememberContractQuote,
  saveLocalContractEdits,
  type ContractEdits,
} from "@/lib/contract-edits";
import { ClientQuoteShare } from "@/components/cotizador/ClientQuoteShare";
import { EpcProposalView } from "@/components/proposal/EpcProposalView";
import { WorkFold } from "@/components/WorkFold";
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
  taxConfigForQuote,
  type ColombiaTaxConfig,
} from "@/lib/colombia-tax";
import { saleFromCost } from "@/lib/eng-labor-addons";
import { IVA_RATE } from "@/lib/pricing";
import {
  MAX_EQUIPMENT_LINES,
  buildEquipmentProposal,
  equipmentQuoteTotals,
  warrantiesFromQuoteLines,
} from "@/lib/equipment-quote";
import {
  cloneWarranties,
  type SystemWarranties,
  type WarrantyItem,
} from "@/lib/warranties";
import {
  categoryLabel,
  groupInventoryByCategory,
  loadCustomCategories,
  loadInventory,
} from "@/lib/inventory";
import { saveProposal } from "@/lib/proposal-store";
import {
  contractReleased,
  datasheetsReleased,
  resolveClientDeliverables,
} from "@/lib/proposal-bonuses";
import { lineFromItem, type QuoteLineInput } from "@/lib/quote-engine";
import {
  catalogForQuote,
  quotesForCotizador,
  resolveQuoteLines,
  withQuoteCatalog,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { quoteRecentLabel, quotesWithDisplayNumbers } from "@/lib/quote-number";
import {
  clearPendingSubinvQuote,
  mergeQuoteLinesWithSub,
  peekPendingSubinvQuote,
} from "@/lib/subinv-to-quote";
import type { CustomCategory, InventoryItem } from "@/types/inventory";
import type {
  ParticularTerm,
  PaymentKind,
  ProposalToggles,
} from "@/types/proposal";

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

const DEFAULT_WARRANTIES: SystemWarranties = {
  items: [],
  notes:
    "Garantías de fábrica de los equipos de esta oferta. No incluye instalación, ingeniería ni mano de obra de Genera Solutions SAS.",
};

const DEFAULT_TOGGLES: ProposalToggles = {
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
};

function CotizadorEquiposInner() {
  const [quoteCatalog, setQuoteCatalog] = useState<InventoryItem[]>([]);
  const [sessionUser, setSessionUser] = useState<{
    username: string;
    name: string;
    role: string;
  } | null>(null);
  const aliado = isAliadoRole(sessionUser?.role);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [customCats, setCustomCats] = useState<CustomCategory[]>([]);
  const [quoteLines, setQuoteLines] = useState<QuoteLineInput[]>([]);
  const [addItemId, setAddItemId] = useState("");
  const [addItemQuery, setAddItemQuery] = useState("");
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
  const [quoteNumber, setQuoteNumber] = useState("");
  const [advancePercent, setAdvancePercent] = useState(50);
  const [paymentKind, setPaymentKind] = useState<PaymentKind>("two_shot");
  const [particularTerms, setParticularTerms] = useState<ParticularTerm[]>([]);
  const [contractEdits, setContractEdits] = useState<ContractEdits>({});
  const [warranties, setWarranties] = useState<SystemWarranties>(DEFAULT_WARRANTIES);
  const [partnerCompanyName, setPartnerCompanyName] = useState("");
  const [partnerLogoDataUrl, setPartnerLogoDataUrl] = useState("");
  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>([]);
  const [saveFlash, setSaveFlash] = useState("");
  const [linkFlash, setLinkFlash] = useState("");
  const [publishingLink, setPublishingLink] = useState(false);
  const [commercialProposalId, setCommercialProposalId] = useState("");
  const [costeoOpen, setCosteoOpen] = useState(false);
  const [toggles, setToggles] = useState<ProposalToggles>(DEFAULT_TOGGLES);
  const catalog = useMemo(() => withQuoteCatalog(inventory, quoteCatalog), [inventory, quoteCatalog]);

  const visibleQuotes = quotesForCotizador(savedQuotes, {
    aliado,
    username: sessionUser?.username,
    kind: "equipos",
  });
  const activeInventory = inventory.filter((i) => i.active);
  const grouped = groupInventoryByCategory(
    activeInventory,
    customCats,
    addItemQuery
  );

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setSessionUser(data.user);
      })
      .catch(() => null);
  }, []);

  const session = useQuoteSession({
    desk: "equipos",
    snapshot: () => snapshotCurrent(),
    onList: (list) => setSavedQuotes(quotesWithDisplayNumbers(list)),
    onNumber: (number) => setQuoteNumber(number),
    wantsNew: (params) => !params.get("quote") && Boolean(peekPendingSubinvQuote()),
    prepare: () => {
      setInventory(loadInventory());
      setCustomCats(loadCustomCategories());
    },
    onSettings: ({ untouched, current }) => {
      setInventory(loadInventory());
      setCustomCats(loadCustomCategories());
      if (untouched && !current?.taxConfig) setTaxConfig(loadTaxConfig());
    },
    load: (q) => loadQuote(q),
    startNew: () => loadQuote({ id: "", chargeIva: true } as SavedQuote),
  });
  const hydrated = session.ready;

  const totals = useMemo(
    () =>
      equipmentQuoteTotals(quoteLines, catalog, {
        chargeIva,
        clientWithholds,
        clientGranContribuyente,
        taxConfig,
      }),
    [
      quoteLines,
      catalog,
      chargeIva,
      clientWithholds,
      clientGranContribuyente,
      taxConfig,
    ]
  );

  const liveProposal = useMemo(() => {
    if (!hydrated) return null;
    const proposal = buildEquipmentProposal({
      id: "preview",
      quoteNumber: quoteNumber || undefined,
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
      warranties,
      particularTerms,
      contractEdits,
    });
    return { ...proposal, toggles };
  }, [
    hydrated,
    issuedAt,
    quoteNumber,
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
    warranties,
    particularTerms,
    contractEdits,
    toggles,
  ]);

  useEffect(() => {
    if (liveProposal) saveProposal(liveProposal);
  }, [liveProposal]);

  useEffect(() => {
    const sync = (event?: Event) => {
      if (event instanceof StorageEvent && event.key && event.key !== CONTRACT_EDITS_KEY) return;
      setContractEdits(loadLocalContractEdits());
    };
    window.addEventListener("storage", sync);
    window.addEventListener(CONTRACT_EDITS_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CONTRACT_EDITS_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    setWarranties((prev) =>
      warrantiesFromQuoteLines(quoteLines, catalog, prev)
    );
  }, [quoteLines, catalog]);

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

  function addLine(itemId: string) {
    const id = itemId || addItemId;
    const item = inventory.find((i) => i.id === id);
    if (!item) return;
    setQuoteLines((rows) => {
      if (rows.length >= MAX_EQUIPMENT_LINES) return rows;
      return [...rows, lineFromItem(`eq-${crypto.randomUUID().slice(0, 8)}`, item, 1)];
    });
    setAddItemId("");
  }

  /** Devuelve true si entraron ítems del sub inventario. */
  function loadQuote(q: SavedQuote): boolean {
    setQuoteCatalog(q.catalogItems ?? []);
    setTaxConfig(taxConfigForQuote(q));
    setLinkFlash("");
    setClientName(q.clientName || "");
    setClientCity(q.clientCity || "");
    setClientEmail(q.clientEmail || "");
    setClientPhone(q.clientPhone || "");
    setClientAddress(q.clientAddress || "");
    setClientNit(q.clientNit || "");
    setClientDv(q.clientDv || "");
    setClientIdType(q.clientIdType || q.clientParty?.idType || "nit");
    setClientParty({ ...emptyClientParty(), ...(q.clientParty ?? {}) });
    setClientWithholds(q.clientWithholds ?? false);
    setClientGranContribuyente(q.clientGranContribuyente ?? false);
    setChargeIva(q.chargeIva);
    setValidUntilDays(q.validUntilDays ?? 15);
    setIssuedAt(q.issuedAt || localISODate());
    setQuoteNumber(q.quoteNumber || "");
    setAdvancePercent(q.advancePercent || 50);
    setPaymentKind(
      q.paymentKind === "one_shot" || q.paymentKind === "two_shot"
        ? q.paymentKind
        : "two_shot"
    );
    setCommercialProposalId(q.commercialProposalId ?? "");
    setToggles(q.toggles ?? DEFAULT_TOGGLES);
    setWarranties(q.warranties ? cloneWarranties(q.warranties) : DEFAULT_WARRANTIES);
    setParticularTerms(q.particularTerms ?? []);
    rememberContractQuote(q.id);
    const nextEdits = cleanContractEdits(q.contractEdits) ?? loadLocalContractEdits(q.id);
    setContractEdits(nextEdits);
    saveLocalContractEdits(nextEdits, q.id);
    if (q.partnerCompanyName) setPartnerCompanyName(q.partnerCompanyName);
    if (q.partnerLogoDataUrl) setPartnerLogoDataUrl(q.partnerLogoDataUrl);
    const lines = (q.id ? resolveQuoteLines(q) ?? [] : []).slice(0, MAX_EQUIPMENT_LINES);
    const merged = absorbPendingSubinv(lines);
    setQuoteLines(merged);
    return merged !== lines;
  }

  function absorbPendingSubinv(base: QuoteLineInput[]): QuoteLineInput[] {
    const pending = peekPendingSubinvQuote();
    if (!pending?.lines.length) return base;
    const { lines, added, updated, skipped } = mergeQuoteLinesWithSub(
      base,
      pending.lines,
      MAX_EQUIPMENT_LINES
    );
    clearPendingSubinvQuote();
    const bits: string[] = [];
    if (added) bits.push(`${added} nuevo(s)`);
    if (updated) bits.push(`${updated} actualizado(s)`);
    if (skipped) bits.push(`${skipped} fuera de cupo (${MAX_EQUIPMENT_LINES})`);
    setSaveFlash(
      `Sub inventario → cotización: ${bits.join(", ") || "sin cambios"}. Revise márgenes de venta.`
    );
    return lines;
  }

  function snapshotCurrent(name?: string): SavedQuote {
    return {
      id: session.id(),
      taxConfig,
      catalogItems: catalogForQuote(quoteLines, catalog),
      kind: "equipos",
      name:
        name ||
        `${clientName || "Equipos"} · ${quoteLines.length} ítem${
          quoteLines.length === 1 ? "" : "s"
        }`,
      savedAt: new Date().toISOString(),
      quoteNumber: quoteNumber || undefined,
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
      includeBattery: totals.lines.some((l) => l.category === "battery"),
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
      warranties: cloneWarranties(warranties),
      particularTerms,
      contractEdits: cleanContractEdits(contractEdits),
      commercialProposalId: commercialProposalId || undefined,
      channel: aliado ? "aliado" : "genera",
      savedBy: sessionUser?.username,
      savedByName: sessionUser?.name,
      partnerCompanyName: aliado ? partnerCompanyName : undefined,
      partnerLogoDataUrl: aliado ? partnerLogoDataUrl : undefined,
    };
  }

  async function persistQuote(patch?: Partial<SavedQuote>) {
    const result = await session.save(patch);
    if (!result) return result;
    if (result.quote.quoteNumber) setQuoteNumber(result.quote.quoteNumber);
    setSaveFlash(saveMessage(result, "Cotización de equipos guardada."));
    window.setTimeout(() => setSaveFlash(""), result.status === "saved" ? 4000 : 9000);
    return result;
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
    const saved = await persistQuote({ toggles: nextToggles });
    const number = saved?.quote.quoteNumber || quoteNumber;
    if (number) setQuoteNumber(number);
    const proposal = {
      ...liveProposal,
      id,
      quoteId: session.id(),
      quoteNumber: number || undefined,
      toggles: nextToggles,
    };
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
      setLinkFlash("No hay conexión para publicar.");
      return;
    } finally {
      setPublishingLink(false);
    }
    setCommercialProposalId(id);
    void persistQuote({ commercialProposalId: id, toggles: nextToggles });
    const path =
      opts?.doc === "contrato"
        ? `/propuesta/epc/${id}/contrato`
        : `/propuesta/epc/${id}`;
    const url = `${window.location.origin}${path}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setLinkFlash(
      opts?.doc === "contrato"
        ? "Enlace nuevo del contrato copiado. El que ya envió no cambia. Envíe este."
        : opts?.contrato !== undefined
          ? contrato
            ? "Enlace nuevo con el contrato. El anterior no cambia. Envíe este."
            : "Enlace nuevo sin el contrato. El anterior no cambia."
          : "Enlace nuevo copiado. El que ya envió queda igual. Envíe este para que el cliente vea esta versión."
    );
    if (opts?.open !== false) {
      window.open(path, "_blank", "noopener,noreferrer");
    }
    window.setTimeout(() => setLinkFlash(""), 4500);
  }

  const field =
    "w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5";

  function setPayMode(value: "one_shot" | "two_shot") {
    setPaymentKind(value);
    setAdvancePercent(value === "one_shot" ? 100 : 50);
  }

  function patchWarranty(id: string, patch: Partial<WarrantyItem>) {
    setWarranties((w) => ({
      ...w,
      items: w.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  const payModes = (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={`rounded-xl px-4 py-2.5 text-sm font-semibold ${
          paymentKind === "one_shot"
            ? "bg-[#0f2a1f] text-white"
            : "border border-[#d8d2c4] bg-white text-[#12241c]"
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
            : "border border-[#d8d2c4] bg-white text-[#12241c]"
        }`}
        onClick={() => setPayMode("two_shot")}
      >
        2 contados
      </button>
    </div>
  );

  return (
    <AppShell
      title={quoteNumber ? `Cotización ${quoteNumber}` : "Cotizador de equipos"}
      subtitle={
        quoteNumber
          ? "Hasta 12 ítems · sin proyecto llave en mano"
          : "El número se asigna al guardar. Cada año vuelve a 001."
      }
    >
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        <button
          type="button"
          disabled={session.busy}
          onClick={() => void persistQuote()}
          className="rounded-full bg-[#d4b46a] px-3 py-1.5 text-xs font-semibold text-[#12241c]"
        >
          {session.busy ? "Guardando…" : "Guardar"}
        </button>
        <button
          type="button"
          onClick={() => session.startNew()}
          className="rounded-full border border-[#d8d2c4] bg-white px-3 py-1.5 text-xs font-semibold text-[#12241c]"
        >
          Nueva cotización
        </button>
        <button
          type="button"
          disabled={!liveProposal || publishingLink || quoteLines.length === 0}
          onClick={() => void publishCommercial()}
          className="rounded-full bg-[#0f2a1f] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
        >
          {publishingLink ? "Publicando…" : "Publicar enlace"}
        </button>
        <button
          type="button"
          disabled={!liveProposal || publishingLink || quoteLines.length === 0}
          onClick={() => void publishCommercial({ doc: "contrato" })}
          className="rounded-full border border-[#d4b46a] bg-[#fff8e8] px-3 py-1.5 text-xs font-semibold text-[#8a6b2a] disabled:opacity-50"
        >
          Contrato PDF
        </button>
        <button
          type="button"
          disabled={!liveProposal || quoteLines.length === 0}
          onClick={() => {
            if (!liveProposal) return;
            rememberContractQuote(session.id());
            saveProposal({ ...liveProposal, quoteId: session.id() });
            saveLocalContractEdits(contractEdits, session.id());
            window.open("/propuesta/epc/preview/contrato", "_blank", "noopener,noreferrer");
          }}
          className="rounded-full border border-[#d4b46a] bg-[#fff8e8] px-3 py-1.5 text-xs font-semibold text-[#8a6b2a] disabled:opacity-50"
        >
          Revisar contrato
        </button>
        <button
          type="button"
          disabled={!liveProposal || publishingLink || quoteLines.length === 0}
          onClick={() =>
            void publishCommercial({
              contrato: !contractReleased(toggles),
              open: false,
            })
          }
          className="rounded-full border border-[#d4b46a] px-3 py-1.5 text-xs font-semibold text-[#8a6b2a] disabled:opacity-50"
        >
          {contractReleased(toggles) ? "Ocultar contrato" : "Liberar contrato"}
        </button>
        {commercialProposalId ? (
          <>
            <a
              href={`/propuesta/epc/${commercialProposalId}`}
              className="rounded-full border border-[#1f6b45] px-3 py-1.5 text-xs font-semibold text-[#1f6b45]"
            >
              Ver propuesta
            </a>
            {contractReleased(toggles) ? (
              <a
                href={`/propuesta/epc/${commercialProposalId}/contrato`}
                className="rounded-full border border-[#1f6b45] px-3 py-1.5 text-xs font-semibold text-[#1f6b45]"
              >
                Abrir contrato
              </a>
            ) : null}
          </>
        ) : null}
      </div>
      <QuoteSessionBanner
        session={session}
        onCopy={() => {
          setCommercialProposalId("");
          setQuoteNumber("");
        }}
        onSaved={(r) => {
          if (r.quote.quoteNumber) setQuoteNumber(r.quote.quoteNumber);
          setSaveFlash(saveMessage(r, "Cotización de equipos guardada."));
        }}
      />
      {saveFlash ? <p className="mb-3 text-sm text-[#1f6b45]">{saveFlash}</p> : null}
      {commercialProposalId ? <ClientQuoteShare proposalId={commercialProposalId} /> : null}
      {linkFlash ? <p className="mb-3 text-sm text-[#1f6b45]">{linkFlash}</p> : null}

      <section className="os-panel mb-5 rounded-2xl border border-[#ddd6c8] bg-white p-4 print:hidden">
        <p className="text-[11px] font-semibold tracking-[0.16em] text-[#6d7c74] uppercase">
          Forma de pago
        </p>
        <div className="mt-2">{payModes}</div>
        <p className="mt-2 text-xs text-[#6d7c74]">
          {paymentKind === "one_shot"
            ? "El cliente paga el 100% en un solo contado."
            : `Dos contados: ${advancePercent}% anticipo y ${100 - advancePercent}% contra despacho.`}
        </p>
      </section>

      {visibleQuotes.length ? (
        <p className="os-page-intro mb-4 text-xs text-[#6b6458]">
          Guardadas:{" "}
          {visibleQuotes.slice(0, 6).map((q) => (
            <button
              key={q.id}
              type="button"
              className="mr-2 underline"
              onClick={() => session.switchTo(q.id)}
            >
              {quoteRecentLabel(q)}
            </button>
          ))}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div className="min-w-0 lg:order-2">
          {liveProposal ? (
            <EpcProposalView proposal={liveProposal} embedded />
          ) : (
            <p className="text-sm text-[#6d7c74]">Preparando propuesta…</p>
          )}
        </div>
        <div className="space-y-5 lg:order-1">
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
              Cliente agente retenedor (ReteFuente / ReteICA)
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={clientGranContribuyente}
                onChange={(e) => setClientGranContribuyente(e.target.checked)}
              />
              Gran contribuyente (ReteIVA)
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
            <div className="mt-4">
              <ParticularTermsEditor
                terms={particularTerms}
                onChange={setParticularTerms}
              />
            </div>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">
              Equipos ({quoteLines.length}/{MAX_EQUIPMENT_LINES})
            </h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              {activeInventory.length} referencias en catálogo. Puede sumar hasta{" "}
              {MAX_EQUIPMENT_LINES} en esta cotización (inversor, batería, panel,
              protecciones…).
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-[#d8d2c4] p-3">
              <label className="min-w-[140px] flex-1 text-sm">
                <span className="mb-1 block font-medium">Buscar</span>
                <input
                  className={field}
                  value={addItemQuery}
                  onChange={(e) => setAddItemQuery(e.target.value)}
                  placeholder="Marca, modelo o tipo…"
                  disabled={quoteLines.length >= MAX_EQUIPMENT_LINES}
                />
              </label>
              <label className="min-w-[200px] flex-[2] text-sm">
                <span className="mb-1 block font-medium">Agregar del catálogo</span>
                <select
                  className={field}
                  value={addItemId}
                  disabled={quoteLines.length >= MAX_EQUIPMENT_LINES}
                  onChange={(e) => setAddItemId(e.target.value)}
                >
                  <option value="">
                    {grouped.length ? "Seleccionar producto…" : "Sin coincidencias"}
                  </option>
                  {grouped.map((g) => (
                    <optgroup
                      key={g.id}
                      label={`${g.label} (${g.items.length})`}
                    >
                      {g.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.brand} · {item.model || item.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                disabled={
                  !addItemId || quoteLines.length >= MAX_EQUIPMENT_LINES
                }
                onClick={() => addLine(addItemId)}
              >
                Agregar producto
              </button>
            </div>
            <div className="mt-4 space-y-3">
              {quoteLines.map((line) => {
                const item = inventory.find((i) => i.id === line.itemId);
                const sale = saleFromCost(line.costUnitCOP, line.marginPercent);
                const lineIva =
                  chargeIva && line.applyIva
                    ? Math.round(sale * IVA_RATE)
                    : 0;
                return (
                  <div
                    key={line.key}
                    className="rounded-xl border border-[#eee8dc] p-3 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">
                          {line.label || item?.name || "Equipo"}
                        </p>
                        <p className="text-xs text-[#6d7c74]">
                          {item ? categoryLabel(item.category) : ""} ·{" "}
                          {cop.format(sale)} / und
                          {lineIva
                            ? ` · IVA ${cop.format(lineIva)}`
                            : " · sin IVA"}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="text-xs font-semibold text-[#9b2c2c] underline"
                        onClick={() =>
                          setQuoteLines((rows) =>
                            rows.filter((r) => r.key !== line.key)
                          )
                        }
                      >
                        Quitar
                      </button>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <label>
                        Cantidad
                        <input
                          type="number"
                          min={1}
                          className={`${field} mt-1`}
                          value={line.qty}
                          onChange={(e) => {
                            const n = Math.max(1, Number(e.target.value) || 1);
                            setQuoteLines((rows) =>
                              rows.map((r) =>
                                r.key === line.key ? { ...r, qty: n } : r
                              )
                            );
                          }}
                        />
                      </label>
                      {!aliado ? (
                        <label>
                          Margen %
                          <input
                            type="number"
                            className={`${field} mt-1`}
                            value={line.marginPercent}
                            onChange={(e) => {
                              const n = Number(e.target.value) || 0;
                              setQuoteLines((rows) =>
                                rows.map((r) =>
                                  r.key === line.key
                                    ? { ...r, marginPercent: n }
                                    : r
                                )
                              );
                            }}
                          />
                        </label>
                      ) : null}
                    </div>
                    <label className="mt-3 flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={Boolean(line.applyIva)}
                        onChange={(e) =>
                          setQuoteLines((rows) =>
                            rows.map((r) =>
                              r.key === line.key
                                ? { ...r, applyIva: e.target.checked }
                                : r
                            )
                          )
                        }
                      />
                      IVA 19% en este equipo
                    </label>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Pago y vigencia</h2>
            <div className="mt-3">{payModes}</div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm sm:col-span-2">
                Modalidad
                <select
                  className={`${field} mt-1`}
                  value={
                    paymentKind === "one_shot" ? "one_shot" : "two_shot"
                  }
                  onChange={(e) =>
                    setPayMode(e.target.value as "one_shot" | "two_shot")
                  }
                >
                  <option value="one_shot">1 solo contado</option>
                  <option value="two_shot">2 contados</option>
                </select>
              </label>
              {paymentKind === "two_shot" ? (
                <label className="block text-sm">
                  Anticipo %
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className={`${field} mt-1`}
                    value={advancePercent}
                    onChange={(e) =>
                      setAdvancePercent(
                        Math.min(100, Math.max(0, Number(e.target.value) || 0))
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
                  onChange={(e) => setIssuedAt(e.target.value || localISODate())}
                />
              </label>
            </div>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Garantías de los equipos</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Años de fábrica que verá el cliente en la cotización. Edite cada
              equipo o agregue una partida.
            </p>
            <div className="mt-3 space-y-3">
              {warranties.items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#eee8dc] p-3"
                >
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(e) =>
                        patchWarranty(item.id, { enabled: e.target.checked })
                      }
                    />
                    Incluir en la cotización
                  </label>
                  <div className="mt-2 grid gap-2 sm:grid-cols-[1.4fr_0.5fr]">
                    <label className="block text-sm">
                      Equipo
                      <input
                        className={`${field} mt-1`}
                        value={item.label}
                        onChange={(e) =>
                          patchWarranty(item.id, { label: e.target.value })
                        }
                      />
                    </label>
                    <label className="block text-sm">
                      Años
                      <input
                        type="number"
                        min={0}
                        className={`${field} mt-1`}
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
                    Detalle
                    <input
                      className={`${field} mt-1`}
                      value={item.detail}
                      placeholder="fábrica, ciclos, ≥80%…"
                      onChange={(e) =>
                        patchWarranty(item.id, { detail: e.target.value })
                      }
                    />
                  </label>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="mt-3 text-sm font-semibold text-[#1f6b45] underline"
              onClick={() =>
                setWarranties((w) => ({
                  ...w,
                  items: [
                    ...w.items,
                    {
                      id: `custom-${crypto.randomUUID().slice(0, 8)}`,
                      label: "Garantía adicional",
                      years: 1,
                      detail: "",
                      enabled: true,
                    },
                  ],
                }))
              }
            >
              Agregar garantía
            </button>
            <label className="mt-3 block text-sm">
              Nota
              <textarea
                rows={2}
                className={`${field} mt-1`}
                value={warranties.notes}
                onChange={(e) =>
                  setWarranties((w) => ({ ...w, notes: e.target.value }))
                }
              />
            </label>
          </section>

          {!aliado ? (
            <section className="os-fold-dark os-panel rounded-2xl border border-[#1a3d2e] bg-[#0f2a1f] p-5 text-[#e8efe9]">
              <WorkFold
                title={`Costeo interno · ${cop.format(totals.totalCOP)}`}
                open={costeoOpen}
                onToggle={() => setCosteoOpen((v) => !v)}
              >
                <p className="text-sm text-[#c9d7cf]">
                  <span className="fin-cost">Costo {cop.format(totals.costCOP)}</span>
                  {" · "}
                  <span className="fin-in">Venta {cop.format(totals.subtotalCOP)}</span>
                  {" · "}
                  <span className="fin-pass">IVA {cop.format(totals.ivaCOP)}</span>
                </p>
                {clientWithholds ? (
                  <p className="mt-2 text-sm">
                    <span className="fin-pass">
                      Retenciones estimadas{" "}
                      {cop.format(totals.pl.taxes.withholdingsCOP)}
                    </span>
                    {" · "}
                    <span className="fin-in">
                      caja {cop.format(totals.pl.cashFromClientCOP)}
                    </span>
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-[#c9d7cf]">
                    Sin retenciones de cliente.
                  </p>
                )}
              </WorkFold>
            </section>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}

export default function CotizadorEquiposPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Cotizador de equipos" subtitle="Cargando…">
          <p className="text-sm text-[#6d7c74]">Preparando cotizador de equipos…</p>
        </AppShell>
      }
    >
      <CotizadorEquiposInner />
    </Suspense>
  );
}
