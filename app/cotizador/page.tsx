"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  FilePlus2,
  FileText,
  History,
  LayoutList,
  PackageX,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { WorkFold } from "@/components/WorkFold";
import { BrandLogo } from "@/components/BrandLogo";
import { ClientIdFields } from "@/components/ClientIdFields";
import { ClientRutPanel } from "@/components/ClientRutPanel";
import { EnergyBillPanel } from "@/components/EnergyBillPanel";
import { ClientQuoteShare } from "@/components/cotizador/ClientQuoteShare";
import { RequirementBrief } from "@/components/cotizador/RequirementBrief";
import { EpcProposalView } from "@/components/proposal/EpcProposalView";
import { Toggle } from "@/components/Toggle";
import {
  categoryLabel,
  filterByCategory,
  getDefaultsByCategory,
  groupInventoryByCategory,
  loadCustomCategories,
  loadInventory,
} from "@/lib/inventory";
import {
  addonsToState,
  emptyAddonState,
  marginFromSale,
  saleFromCost,
  type AddonState,
} from "@/lib/eng-labor-addons";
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
  DEFAULT_ALIADO_INSTALL,
  suggestInstallBreakdown,
  type AliadoInstallConfig,
  type AliadoTripId,
} from "@/lib/aliado-install";
import {
  applySuggestedQuantities,
  calculateParametricQuote,
  lineFromItem,
  selectionFromLines,
  suggestQuantities,
  type MountPreference,
  type QuoteLineInput,
  type QuoteEquipmentSelection,
} from "@/lib/quote-engine";
import { IVA_RATE } from "@/lib/pricing";
import type { EquipmentKit } from "@/lib/kits";
import {
  QUOTE_SCALES,
  consumptionCloseness,
  quotesInScale,
  rankQuotesByConsumption,
  type QuoteScale,
} from "@/lib/quote-scales";
import type { BriefQuotePreview, RequirementDraft } from "@/lib/requirement-brief";
import {
  matchStationByCity,
  resolveIdeamIrradiance,
  scaleGhiToHsp,
} from "@/lib/ideam-irradiance";
import { IDEAM_STATIONS } from "@/lib/ideam-stations";
import { FINANCED_MONTH_OPTIONS } from "@/lib/payment-schedule";
import { ContractCedulaCheck } from "@/components/deliverables/ContractCedulaCheck";
import { ParticularTermsEditor } from "@/components/deliverables/ParticularTermsEditor";
import { buildEpcProposal } from "@/lib/proposal-builder";
import { ColombiaSolarFinancials } from "@/types/financials";
import { saveProposal } from "@/lib/proposal-store";
import {
  ACTIVE_QUOTE_KEY,
  clearActiveQuote,
  deleteSavedQuote,
  getStoredQuoteLines,
  idsFromSelection,
  loadSavedQuotes,
  mergeQuotes,
  pinActiveQuote,
  quotesForCotizador,
  putQuoteLines,
  qtyFromLines,
  resolveQuoteLines,
  saveQuoteSnapshot,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { OPEN_QUOTE_KEY } from "@/lib/saved-visits";
import { FoldBoundary } from "@/components/FoldBoundary";
import { clearQuoteDraft, loadQuoteDraft, saveQuoteDraft } from "@/lib/quote-draft";
import {
  loadSizingDoctrine,
  mergeSizingDoctrine,
  writeSizingDoctrine,
  type SizingDoctrine,
} from "@/lib/sizing-doctrine";
import {
  isHybridInverter,
  upsertBosKitLines,
} from "@/lib/bos-kit";
import {
  OPEN_LEAD_KEY,
  attachQuoteToLead,
  persistLeadsCloud,
} from "@/lib/pipeline";
import {
  applyVisitToAddons,
  applyVisitToQuoteLines,
  isVisitLockedLineKey,
  loadStoredSiteVisit,
  mountFromRoof,
  saveStoredSiteVisit,
  stripVisitQuoteLines,
  visitHasCoords,
  type SiteVisit,
} from "@/lib/site-visit";
import {
  consumptionForQuote,
  emptyEnergyBill,
  pedidoFromEnergyBill,
  tariffForQuote,
  type EnergyBill,
} from "@/lib/energy-bill";
import {
  applyCityPreset,
  DEFAULT_TAX_CONFIG,
  loadTaxConfig,
  saveTaxConfig,
  type ColombiaTaxConfig,
} from "@/lib/colombia-tax";
import {
  CLIENT_DELIVERABLE_LABELS,
  contractReleased,
  datasheetsReleased,
  defaultBonusIds,
  DEFAULT_CLIENT_DELIVERABLES,
  GENERA_BONUSES,
  resolveClientDeliverables,
} from "@/lib/proposal-bonuses";
import {
  cloneWarranties,
  loadCompanyWarranties,
  saveCompanyWarranties,
  warrantySummary,
  type SystemWarranties,
  type WarrantyItem,
} from "@/lib/warranties";
import type { InventoryItem } from "@/types/inventory";
import type {
  ClientDeliverables,
  ParticularTerm,
  PaymentKind,
} from "@/types/proposal";

const numFmt = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const copFmt = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

function localISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function compressSiteImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1400;
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext("2d");
      URL.revokeObjectURL(url);
      if (!ctx) {
        reject(new Error("canvas"));
        return;
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.78));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

export interface ProposalToggles {
  showTir: boolean;
  showRoiPayback: boolean;
  showDeductionLey1715: boolean;
  showIvaAranceles: boolean;
  showDepreciacion: boolean;
  showCharts: boolean;
  showPricePerKwp?: boolean;
  showDeliverables?: boolean;
  deliverables?: Partial<ClientDeliverables>;
}

const DEFAULT_TOGGLES: ProposalToggles = {
  showTir: true,
  showRoiPayback: true,
  showDeductionLey1715: true,
  showIvaAranceles: true,
  showDepreciacion: true,
  showCharts: true,
  showPricePerKwp: false,
  deliverables: { ...DEFAULT_CLIENT_DELIVERABLES },
};

function CotizadorInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [sessionUser, setSessionUser] = useState<{
    id: string;
    username: string;
    name: string;
    role: string;
  } | null>(null);
  const aliado = isAliadoRole(sessionUser?.role);
  const [installConfig, setInstallConfig] = useState<AliadoInstallConfig>(
    DEFAULT_ALIADO_INSTALL
  );
  const [installLocked, setInstallLocked] = useState(false);
  const [aliadoTrip, setAliadoTrip] = useState<AliadoTripId>("local");
  const [partnerCompanyName, setPartnerCompanyName] = useState("");
  const [partnerLogoDataUrl, setPartnerLogoDataUrl] = useState("");
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [systemKwp, setSystemKwp] = useState(50);
  const [peakSunHours, setPeakSunHours] = useState(4.5);
  const [energyTariff, setEnergyTariff] = useState(850);
  const [includeBattery, setIncludeBattery] = useState(false);
  const [batteryKwh, setBatteryKwh] = useState(20);
  const [mount, setMount] = useState<MountPreference>("cubierta");
  const [overheadPercent, setOverheadPercent] = useState(3);
  const [includeTransport, setIncludeTransport] = useState(false);
  const [transportCostCOP, setTransportCostCOP] = useState(0);
  const [chargeIva, setChargeIva] = useState(true);
  const [engineeringSaleCOP, setEngineeringSaleCOP] = useState(0);
  const [engineeringCostCOP, setEngineeringCostCOP] = useState(0);
  const [technicians, setTechnicians] = useState(3);
  const [dailyWageCOP, setDailyWageCOP] = useState(90_000);
  const [laborSaleCOP, setLaborSaleCOP] = useState(0);
  const [laborMarginPercent, setLaborMarginPercent] = useState(25);
  const [targetNetProfitCOP, setTargetNetProfitCOP] = useState(0);
  const [clientWithholds, setClientWithholds] = useState(true);
  const [clientGranContribuyente, setClientGranContribuyente] = useState(false);
  const [taxConfig, setTaxConfig] = useState<ColombiaTaxConfig>(DEFAULT_TAX_CONFIG);
  const [quoteLines, setQuoteLines] = useState<QuoteLineInput[]>([]);
  const [engAddons, setEngAddons] = useState<AddonState[] | undefined>(
    undefined
  );
  const addonsFrozen = useRef(false);
  const bootedKey = useRef<string | null>(null);
  const editingQuoteId = useRef<string | undefined>(undefined);
  const qtyLockedRef = useRef(false);
  const quoteLinesRef = useRef<QuoteLineInput[]>([]);
  const [qtyLocked, setQtyLocked] = useState(false);

  function lockQuantities(locked: boolean) {
    qtyLockedRef.current = locked;
    setQtyLocked(locked);
  }

  function pinQuoteInUrl(id: string) {
    pinActiveQuote(id);
    sessionStorage.setItem(OPEN_QUOTE_KEY, id);
    const url = new URL(window.location.href);
    url.searchParams.delete("nueva");
    url.searchParams.set("quote", id);
    router.replace(`${url.pathname}${url.search}`, { scroll: false });
  }
  const [addItemId, setAddItemId] = useState("");
  const [addItemQuery, setAddItemQuery] = useState("");
  const [openEquipKey, setOpenEquipKey] = useState<string | null>(null);
  const [lineProductKey, setLineProductKey] = useState<string | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addCategory, setAddCategory] = useState<string | null>(null);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const [toggles, setToggles] = useState<ProposalToggles>(DEFAULT_TOGGLES);
  const [warranties, setWarranties] = useState<SystemWarranties>(() =>
    cloneWarranties()
  );
  const [warrantyFlash, setWarrantyFlash] = useState("");
  const [bonusIds, setBonusIds] = useState<string[]>(() => defaultBonusIds());
  const [particularTerms, setParticularTerms] = useState<ParticularTerm[]>([]);
  const [applyLey1715, setApplyLey1715] = useState(true);
  const [clientName, setClientName] = useState("Cliente Corporativo");
  const [clientCity, setClientCity] = useState("Bogotá");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientAddress, setClientAddress] = useState("");
  const [clientNit, setClientNit] = useState("");
  const [clientDv, setClientDv] = useState("");
  const [clientIdType, setClientIdType] = useState<ClientIdType>("nit");
  const [clientParty, setClientParty] = useState<ClientParty>(emptyClientParty);
  const [monthlyConsumption, setMonthlyConsumption] = useState(800);
  const [executionDays, setExecutionDays] = useState(7);
  const [validUntilDays, setValidUntilDays] = useState(15);
  const [issuedAt, setIssuedAt] = useState(() => localISODate());
  const [siteImageDataUrl, setSiteImageDataUrl] = useState("");
  const [logoHeight, setLogoHeight] = useState(80);
  const [siteLat, setSiteLat] = useState(4.71);
  const [siteLon, setSiteLon] = useState(-74.15);
  const [advancePercent, setAdvancePercent] = useState(70);
  const [paymentKind, setPaymentKind] = useState<PaymentKind>("two_shot");
  const [threeStartPercent, setThreeStartPercent] = useState(40);
  const [threeEquipmentPercent, setThreeEquipmentPercent] = useState(40);
  const [financedPercent, setFinancedPercent] = useState(100);
  const [financedMonths, setFinancedMonths] = useState(36);
  const [financedEaPercent, setFinancedEaPercent] = useState(18);
  const [ppaYears, setPpaYears] = useState(15);
  const [ppaPricePerKWh, setPpaPricePerKWh] = useState(650);
  const [linkFlash, setLinkFlash] = useState("");
  const [commercialProposalId, setCommercialProposalId] = useState("");
  const [publishingLink, setPublishingLink] = useState(false);
  const [saveFlash, setSaveFlash] = useState("");
  const saveFlashTimer = useRef<number | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [visitLinked, setVisitLinked] = useState(false);
  const [siteVisit, setSiteVisit] = useState<SiteVisit | null>(null);
  const [energyBill, setEnergyBill] = useState<EnergyBill>(() =>
    emptyEnergyBill()
  );
  const [openFolds, setOpenFolds] = useState({
    params: true,
    equipos: false,
    ingenieria: false,
    impuestos: false,
    pago: false,
    costeo: false,
    propuesta: false,
    garantias: false,
    bonos: false,
    recibo: false,
  });
  const [billSeed, setBillSeed] = useState<{
    key: number;
    text: string;
    source: string;
  } | null>(null);
  const [quoteStep, setQuoteStep] = useState<QuoteStep | null>(1);
  const [recoveredDraft, setRecoveredDraft] = useState(false);
  const [scaleId, setScaleId] = useState<string | null>(null);
  const blankQuote = useRef(false);
  const stepsRef = useRef<HTMLDivElement>(null);
  const [recentOpen, setRecentOpen] = useState(false);
  const recentRef = useRef<HTMLDivElement>(null);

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
  const [paramExtra, setParamExtra] = useState({
    ideam: false,
    imagen: false,
  });
  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>([]);
  const visibleQuotes = useMemo(
    () =>
      quotesForCotizador(savedQuotes, {
        aliado,
        username: sessionUser?.username,
        kind: "epc",
      }),
    [savedQuotes, aliado, sessionUser?.username]
  );
  const installPlan = useMemo(
    () => suggestInstallBreakdown(systemKwp, installConfig, aliadoTrip),
    [systemKwp, installConfig, aliadoTrip]
  );
  const suggestedInstall = installPlan.totalCOP;
  const installBand = installPlan.band;
  const [customCats, setCustomCats] = useState<
    { id: string; label: string }[]
  >([]);

  const selection = useMemo(
    () => selectionFromLines(quoteLines, inventory),
    [quoteLines, inventory]
  );
  const qty = useMemo(
    () => ({
      panels: quoteLines.find((l) => l.key === "panel")?.qty ?? 0,
      inverters: quoteLines.find((l) => l.key === "inverter")?.qty ?? 0,
      batteries: quoteLines.find((l) => l.key === "battery")?.qty ?? 0,
      structure: quoteLines.find((l) => l.key === "structure")?.qty ?? 0,
      cabling: quoteLines.find((l) => l.key === "cabling")?.qty ?? 0,
      protectionDc: quoteLines.find((l) => l.key === "protection_dc")?.qty ?? 0,
      protectionAc: quoteLines.find((l) => l.key === "protection_ac")?.qty ?? 0,
    }),
    [quoteLines]
  );
  quoteLinesRef.current = quoteLines;

  const liveSuggested = useMemo(
    () =>
      suggestQuantities(
        systemKwp,
        selection,
        includeBattery,
        batteryKwh,
        12
      ),
    [systemKwp, selection, includeBattery, batteryKwh]
  );

  useEffect(() => {
    const forceNew = searchParams.get("nueva") === "1";
    if (forceNew) {
      clearQuoteDraft();
      clearActiveQuote();
      sessionStorage.removeItem(OPEN_QUOTE_KEY);
    }
    const urlQuote = searchParams.get("quote");
    let openId = forceNew
      ? null
      : urlQuote ||
        sessionStorage.getItem(OPEN_QUOTE_KEY) ||
        sessionStorage.getItem(ACTIVE_QUOTE_KEY);
    // La cotización activa puede ser de otra mesa (Solo equipos o Servicios).
    // Solo se cambia de mesa cuando el enlace lo pide explícitamente (?quote=);
    // si no, esta mesa abre en blanco o recupera su borrador.
    if (!urlQuote && openId) {
      const pinned = loadSavedQuotes().find((q) => q.id === openId);
      if (pinned && (pinned.kind === "equipos" || pinned.kind === "servicios" || pinned.kind === "kits")) {
        openId = null;
      }
    }
    const bootKey = openId || (forceNew ? "new" : "new");
    if (bootedKey.current === bootKey) return;
    bootedKey.current = bootKey;

    const blank = forceNew && searchParams.get("visita") !== "1";
    if (blank) {
      // Antes de leer el inventario: así el formulario no se queda
      // con el cliente, la ciudad ni el consumo de la cotización anterior.
      blankQuote.current = true;
      setClientName("");
      setClientCity("");
      setClientEmail("");
      setClientPhone("");
      setClientAddress("");
      setClientNit("");
      setClientDv("");
      setClientIdType("nit");
      setClientParty(emptyClientParty());
      setMonthlyConsumption(0);
      setEnergyBill(emptyEnergyBill());
      setSiteImageDataUrl("");
      setCommercialProposalId("");
      setParticularTerms([]);
      setVisitLinked(false);
      editingQuoteId.current = undefined;
    }

    const finishBoot = () => {
    const items = loadInventory();
    setInventory(items);
    setCustomCats(loadCustomCategories());
    const defaults = getDefaultsByCategory(items);
    const structures = filterByCategory(items, "structure");
    const mountDefault =
      structures.find((s) => s.isDefault && s.mountType === "cubierta") ||
      structures.find((s) => s.isDefault) ||
      structures[0] ||
      null;
    const dc =
      defaults.protection_dc ||
      filterByCategory(items, "protection_dc")[0] ||
      null;
    const ac =
      defaults.protection_ac ||
      filterByCategory(items, "protection_ac")[0] ||
      null;

    const kwpStart = (() => {
      const raw = searchParams.get("kwp");
      const v = raw ? Number(raw) : 50;
      return Number.isFinite(v) && v >= 1 && v <= 5000 ? v : 50;
    })();
    const seedSel = {
      panel: defaults.panel ?? null,
      inverter: defaults.inverter ?? null,
      battery: defaults.battery ?? null,
      structure: mountDefault,
      cabling: defaults.cabling ?? null,
      protectionDc: dc,
      protectionAc: ac,
    };
    const suggested = suggestQuantities(kwpStart, seedSel, false, 20, 12);
    const initial: QuoteLineInput[] = [];
    const push = (key: string, item: InventoryItem | null, n: number) => {
      if (item) initial.push(lineFromItem(key, item, n));
    };
    push("panel", seedSel.panel, suggested.panels);
    push("inverter", seedSel.inverter, suggested.inverters);
    push("structure", seedSel.structure, suggested.structure);
    push("cabling", seedSel.cabling, suggested.cabling);
    push("protection_dc", seedSel.protectionDc, suggested.protectionDc);
    push("protection_ac", seedSel.protectionAc, suggested.protectionAc);

    if (openId) pinActiveQuote(openId);
    const saved = openId
      ? loadSavedQuotes().find((q) => q.id === openId)
      : undefined;

    const kwpParam = searchParams.get("kwp");
    if (kwpParam && !openId) {
      const v = Number(kwpParam);
      if (Number.isFinite(v) && v >= 1 && v <= 5000) setSystemKwp(v);
    }
    const tariffParam = searchParams.get("tarifa");
    if (tariffParam) {
      const v = Number(tariffParam);
      if (Number.isFinite(v) && v > 0) setEnergyTariff(v);
    }
    const ley = searchParams.get("ley1715");
    if (ley === "0" || ley === "false") setApplyLey1715(false);
    const client = searchParams.get("cliente");
    if (client) setClientName(client);
    const cityParam = searchParams.get("ciudad");
    if (cityParam) setClientCity(cityParam);

    const localQuotes = loadSavedQuotes();
    for (const q of localQuotes) {
      if (q.quoteLines?.length) putQuoteLines(q.id, q.quoteLines);
    }
    setSavedQuotes(localQuotes);
    void fetch("/api/archivo", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.sizingDoctrine && !aliado) {
          try {
            const mergedDoctrine = mergeSizingDoctrine(
              loadSizingDoctrine(),
              data.sizingDoctrine as SizingDoctrine,
              items
            );
            writeSizingDoctrine(mergedDoctrine);
          } catch {
            /* quota */
          }
        }
        if (!data?.quotes) return;
        const merged = mergeQuotes(loadSavedQuotes(), data.quotes);
        merged.forEach((row) => {
          try {
            saveQuoteSnapshot(row, { replaceLines: false });
            if (row.quoteLines?.length) putQuoteLines(row.id, row.quoteLines);
          } catch {
            /* quota */
          }
        });
        setSavedQuotes(merged);
      })
      .catch(() => undefined);
    setTaxConfig(loadTaxConfig());
    if (saved?.kind === "equipos") {
      window.location.replace(
        `/cotizador/equipos?quote=${encodeURIComponent(saved.id)}`
      );
      return;
    }
    if (saved?.kind === "servicios") {
      window.location.replace(
        `/cotizador/servicios?quote=${encodeURIComponent(saved.id)}`
      );
      return;
    }
    if (saved?.kind === "kits") {
      window.location.replace(
        `/cotizador/kits?quote=${encodeURIComponent(saved.id)}`
      );
      return;
    }
    const draftForOpen = !saved && openId ? loadQuoteDraft() : null;
    if (saved) {
      loadQuote(saved, items);
    } else if (draftForOpen && draftForOpen.quote.id === openId) {
      // Cotización en curso que aún no se había guardado: se recupera el borrador.
      loadQuote(draftForOpen.quote, items);
      if (draftForOpen.step) setQuoteStep(draftForOpen.step as QuoteStep);
      setRecoveredDraft(true);
    } else if (openId) {
      void fetch("/api/archivo")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const q = mergeQuotes(
            loadSavedQuotes(),
            data?.quotes ?? []
          ).find((x) => x.id === openId);
          if (q) {
            try {
              saveQuoteSnapshot(q, { replaceLines: false });
            } catch {
              /* quota */
            }
            loadQuote(q, items);
          } else {
            setQuoteLines(getStoredQuoteLines(openId) ?? initial);
          }
        })
        .catch(() =>
          setQuoteLines(getStoredQuoteLines(openId) ?? initial)
        );
    } else if (
      !forceNew &&
      !["kwp", "cliente", "ciudad", "tarifa", "visita", "ley1715"].some(
        (k) => searchParams.get(k) !== null
      ) &&
      loadQuoteDraft()
    ) {
      const draft = loadQuoteDraft()!;
      loadQuote(draft.quote, items);
      if (draft.step) setQuoteStep(draft.step as QuoteStep);
      setRecoveredDraft(true);
    } else {
      lockQuantities(false);
      setWarranties(loadCompanyWarranties());
      setQuoteLines(initial);
      if (searchParams.get("visita") === "1") {
        const stored = loadStoredSiteVisit();
        if (stored?.visit) {
          setQuoteLines(applyVisitToQuoteLines(initial, items, stored.visit));
        }
      }
    }
    if (forceNew && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("nueva")) {
        url.searchParams.delete("nueva");
        // replaceState no vuelve a montar la página. router.replace sí,
        // y al montar de nuevo regresaban el nombre y el consumo de ejemplo.
        window.history.replaceState(null, "", `${url.pathname}${url.search}`);
      }
    }
    setHydrated(true);
    };
    // El inventario es pesado. Si es una cotización nueva, primero se pinta
    // el formulario vacío y el armado llega en el siguiente turno.
    if (blank) {
      window.setTimeout(finishBoot, 0);
      return;
    }
    finishBoot();
  }, [searchParams]);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.user) return;
        setSessionUser({
          id: data.user.id,
          username: data.user.username,
          name: data.user.name,
          role: data.user.role,
        });
        if (isAliadoRole(data.user.role)) {
          try {
            const raw = localStorage.getItem(
              `genera.aliado-brand.${data.user.username}`
            );
            const brand = raw ? JSON.parse(raw) : null;
            setPartnerCompanyName(
              brand?.companyName || data.user.name || ""
            );
            setPartnerLogoDataUrl(brand?.logoDataUrl || "");
          } catch {
            setPartnerCompanyName(data.user.name || "");
          }
        }
      })
      .catch(() => null);
    void fetch("/api/aliado/install", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.config) setInstallConfig(data.config);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!aliado || !sessionUser) return;
    try {
      localStorage.setItem(
        `genera.aliado-brand.${sessionUser.username}`,
        JSON.stringify({
          companyName: partnerCompanyName,
          logoDataUrl: partnerLogoDataUrl,
        })
      );
    } catch {
      /* quota */
    }
  }, [aliado, sessionUser, partnerCompanyName, partnerLogoDataUrl]);

  useEffect(() => {
    if (!aliado) return;
    setTechnicians(0);
    setOverheadPercent(0);
    setEngAddons(emptyAddonState());
    setOpenFolds((s) => ({ ...s, equipos: true, ingenieria: true }));
  }, [aliado]);

  useEffect(() => {
    if (!aliado || installLocked) return;
    setEngineeringCostCOP(suggestedInstall);
    setEngineeringSaleCOP(suggestedInstall);
  }, [aliado, installLocked, suggestedInstall]);

  useEffect(() => {
    if (!hydrated) return;
    // Cotización nueva: no heredar cliente, recibo ni visita de la anterior.
    if (blankQuote.current) {
      setVisitLinked(false);
      return;
    }
    const storedVisit = loadStoredSiteVisit();
    if (!storedVisit) return;
    setSiteVisit(storedVisit.visit);
    if (editingQuoteId.current) return;
    const forceLink =
      searchParams.get("visita") === "1" || storedVisit.linked;
    setVisitLinked(forceLink);
    if (searchParams.get("visita") === "1" && !storedVisit.linked) {
      saveStoredSiteVisit({ visit: storedVisit.visit, linked: true });
    }
    if (forceLink && storedVisit.visit.clientName) {
      setClientName(storedVisit.visit.clientName);
    }
    if (forceLink && storedVisit.visit.location) {
      setClientCity(storedVisit.visit.location);
    }
    if (forceLink && visitHasCoords(storedVisit.visit)) {
      applySiteCoords(storedVisit.visit.lat as number, storedVisit.visit.lon as number);
    }
    if (forceLink) setMount(mountFromRoof(storedVisit.visit.roofType));
    if (storedVisit.visit.energyBill?.photos?.length || storedVisit.visit.energyBill?.consumptionKWh) {
      const bill = storedVisit.visit.energyBill;
      setEnergyBill(bill);
      if (forceLink) {
        const kwh = consumptionForQuote(bill);
        const tariff = tariffForQuote(bill);
        if (kwh > 0) setMonthlyConsumption(kwh);
        if (tariff > 0) setEnergyTariff(tariff);
      }
    }
  }, [hydrated]);

  const irradiance = useMemo(
    () => resolveIdeamIrradiance(siteLat, siteLon),
    [siteLat, siteLon]
  );

  const monthlyGhiWh = useMemo(() => {
    if (!irradiance) return undefined;
    return scaleGhiToHsp(irradiance.wh, peakSunHours);
  }, [irradiance, peakSunHours]);

  function applySiteCoords(lat: number, lon: number) {
    setSiteLat(lat);
    setSiteLon(lon);
    const r = resolveIdeamIrradiance(lat, lon);
    if (r) setPeakSunHours(Math.round(r.hsp * 100) / 100);
  }

  const quote = useMemo(
    () =>
      calculateParametricQuote({
        systemKwp,
        peakSunHours,
        includeBattery,
        batteryKwh,
        cableMetersPerKwp: 12,
        mount,
        energyTariffCOP: energyTariff,
        selection,
        quantities: qty,
        quoteLines,
        inventory,
        overheadPercent,
        transportCostCOP: includeTransport ? transportCostCOP : 0,
        chargeIva,
        engineeringSaleCOP,
        engineeringCostCOP,
        technicians,
        dailyWageCOP,
        laborDays: executionDays,
        laborSaleCOP,
        laborMarginPercent,
        targetNetProfitCOP,
        clientWithholds,
        clientGranContribuyente,
        taxConfig,
        monthlyGhiWh,
        engAddons,
        applyLey1715,
        addonMarginPercent: laborMarginPercent,
      }),
    [
      systemKwp,
      peakSunHours,
      includeBattery,
      batteryKwh,
      mount,
      energyTariff,
      selection,
      qty,
      quoteLines,
      inventory,
      overheadPercent,
      includeTransport,
      transportCostCOP,
      chargeIva,
      engineeringSaleCOP,
      engineeringCostCOP,
      technicians,
      dailyWageCOP,
      executionDays,
      laborSaleCOP,
      laborMarginPercent,
      targetNetProfitCOP,
      clientWithholds,
      clientGranContribuyente,
      taxConfig,
      monthlyGhiWh,
      engAddons,
      applyLey1715,
    ]
  );

  useEffect(() => {
    if (!hydrated || addonsFrozen.current) return;
    if (!quote.addons.length) return;
    addonsFrozen.current = true;
    setEngAddons(
      addonsToState(quote.addons).map((a) => ({ ...a, manual: true }))
    );
  }, [hydrated, quote.addons]);

  const liveProposal = useMemo(() => {
    if (!hydrated) return null;
    return buildEpcProposal({
      id: "preview",
      clientName,
      clientCity,
      clientEmail,
      clientPhone,
      clientAddress,
      clientNit,
      clientDv,
      clientIdType,
      withholdingsNote: clientParty.nit
        ? withholdingNote({
            ...clientParty,
            agenteRetenedorFuente:
              clientWithholds || clientParty.agenteRetenedorFuente,
            granContribuyente: clientGranContribuyente,
          })
        : undefined,
      systemKwp,
      peakSunHours,
      energyTariffCOP: energyTariff,
      monthlyConsumptionKWh: monthlyConsumption,
      includeBattery,
      batteryKwh,
      mount,
      executionDays,
      validUntilDays,
      issuedAt,
      siteImageDataUrl: siteImageDataUrl || undefined,
      logoHeight,
      advancePercent,
      paymentKind,
      twoStartPercent: advancePercent,
      threeStartPercent,
      threeEquipmentPercent,
      financedPercent,
      financedMonths,
      financedEaPercent,
      ppaYears,
      ppaPricePerKWhCOP: ppaPricePerKWh,
      siteLat,
      siteLon,
      monthlyGhiWh,
      ideamStationName: irradiance?.label,
      ideamDistanceKm: irradiance?.distanceKm,
      quote,
      selection,
      toggles,
      applyLey1715,
      warranties,
      particularTerms,
      bonusIds,
      companyName: aliado
        ? partnerCompanyName || sessionUser?.name || "Aliado comercial"
        : undefined,
      companyTag: aliado
        ? `COTIZACIÓN · ${(partnerCompanyName || sessionUser?.name || "ALIADO").toUpperCase()}`
        : undefined,
      partnerLogoDataUrl: aliado ? partnerLogoDataUrl || undefined : undefined,
    });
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
    clientWithholds,
    clientGranContribuyente,
    systemKwp,
    peakSunHours,
    energyTariff,
    monthlyConsumption,
    includeBattery,
    batteryKwh,
    mount,
    executionDays,
    validUntilDays,
    issuedAt,
    siteImageDataUrl,
    logoHeight,
    advancePercent,
    paymentKind,
    threeStartPercent,
    threeEquipmentPercent,
    financedPercent,
    financedMonths,
    financedEaPercent,
    ppaYears,
    ppaPricePerKWh,
    siteLat,
    siteLon,
    monthlyGhiWh,
    irradiance,
    quote,
    selection,
    toggles,
    applyLey1715,
    warranties,
    particularTerms,
    bonusIds,
    aliado,
    partnerCompanyName,
    partnerLogoDataUrl,
    sessionUser,
  ]);

  useEffect(() => {
    if (liveProposal) saveProposal(liveProposal);
  }, [liveProposal]);

  // Borrador automático: si la pantalla falla o se recarga, no se pierde el trabajo.
  const snapshotRef = useRef<() => SavedQuote>(() => undefined as never);
  snapshotRef.current = () => snapshotCurrent();
  const quoteStepRef = useRef<QuoteStep | null>(1);
  quoteStepRef.current = quoteStep;
  useEffect(() => {
    if (!hydrated) return;
    const hasWork =
      (clientName.trim() && clientName.trim() !== "Cliente Corporativo") ||
      clientPhone.trim() ||
      clientEmail.trim() ||
      quoteStep !== 1 ||
      editingQuoteId.current;
    if (!hasWork) return;
    const timer = window.setTimeout(() => {
      try {
        saveQuoteDraft(snapshotRef.current(), quoteStepRef.current);
      } catch {
        /* el borrador nunca debe romper la pantalla */
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  });

  const scaleLabel =
    systemKwp < 10
      ? "Residencial / Pequeño C&I"
      : systemKwp < 100
        ? "Comercial & Industrial"
        : systemKwp < 1000
          ? "Gran C&I / Mini-granja"
          : "Granja Solar";

  function goToStep(step: QuoteStep | null) {
    setQuoteStep(step);
    if (step !== null) {
      const keys = QUOTE_STEPS.find((s) => s.id === step)?.folds ?? [];
      setOpenFolds((s) => {
        const next = { ...s };
        for (const k of keys) next[k] = true;
        return next;
      });
    }
    stepsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function updateToggle<K extends keyof ProposalToggles>(key: K, value: boolean) {
    setToggles((t) => ({ ...t, [key]: value }));
  }

  function updateDeliverable(
    key: (typeof CLIENT_DELIVERABLE_LABELS)[number]["key"],
    value: boolean
  ) {
    setToggles((t) => ({
      ...t,
      deliverables: {
        ...resolveClientDeliverables(t),
        [key]: value,
      },
    }));
  }

  function patchWarranty(id: string, patch: Partial<WarrantyItem>) {
    setWarranties((w) => ({
      ...w,
      items: w.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  function addWarrantyLine() {
    setWarranties((w) => ({
      ...w,
      items: [
        ...w.items,
        {
          id: crypto.randomUUID(),
          label: "Nueva garantía",
          years: 1,
          detail: "",
          enabled: true,
        },
      ],
    }));
  }

  function removeWarrantyLine(id: string) {
    setWarranties((w) => ({
      ...w,
      items: w.items.filter((item) => item.id !== id),
    }));
  }

  function handlePdfPro() {
    window.print();
  }

  async function publishCommercial(opts?: {
    fichas?: boolean;
    contrato?: boolean;
    open?: boolean;
    doc?: "quote" | "contrato";
  }) {
    if (!liveProposal) return;
    const id = commercialProposalId || crypto.randomUUID();
    const fichas =
      opts?.fichas ??
      (Boolean(commercialProposalId) && datasheetsReleased(toggles));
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
    setCommercialProposalId(id);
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
        setLinkFlash(
          data.error ||
            "No se pudo publicar en el servidor. Intente de nuevo en un minuto."
        );
        return;
      }
    } catch {
      setLinkFlash("No hay conexión con el servidor para publicar la cotización.");
      return;
    } finally {
      setPublishingLink(false);
    }
    const saved = snapshotCurrent();
    saved.commercialProposalId = id;
    saved.toggles = nextToggles;
    void persistQuote(saved);
    const path =
      opts?.doc === "contrato"
        ? `/propuesta/epc/${id}/contrato`
        : `/propuesta/epc/${id}`;
    const url = `${window.location.origin}${path}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    if (opts?.open !== false) {
      setLinkFlash(
        opts?.doc === "contrato"
          ? "Enlace del contrato copiado. Ábralo, pulse Imprimir / PDF y envíelo al cliente."
          : fichas
            ? "Enlace copiado. Las fichas técnicas ya están visibles para el cliente."
            : "Enlace copiado. Las fichas técnicas quedan ocultas hasta que las libere."
      );
      window.open(url, "_blank", "noopener,noreferrer");
    } else if (opts?.contrato !== undefined) {
      setLinkFlash(
        contrato
          ? "Contrato liberado. El botón aparece en el enlace de la cotización."
          : "Contrato oculto de nuevo en el enlace del cliente."
      );
    } else {
      setLinkFlash(
        fichas
          ? "Fichas técnicas liberadas. El cliente las abre en el mismo enlace de la cotización."
          : "Fichas técnicas ocultas de nuevo en el enlace del cliente."
      );
    }
    window.setTimeout(() => setLinkFlash(""), 4500);
  }

  function showSaveFlash(message: string, ms = 4500) {
    setSaveFlash(message);
    if (saveFlashTimer.current) window.clearTimeout(saveFlashTimer.current);
    saveFlashTimer.current = window.setTimeout(() => {
      setSaveFlash("");
      saveFlashTimer.current = null;
    }, ms);
  }

  function startBlankQuote() {
    clearQuoteDraft();
    clearActiveQuote();
    sessionStorage.removeItem(OPEN_QUOTE_KEY);
    const stored = loadStoredSiteVisit();
    if (stored?.linked) {
      saveStoredSiteVisit({ visit: stored.visit, linked: false });
    }
    window.location.assign("/cotizador?nueva=1");
  }

  /** Arma equipos de inventario para el rango, sin tocar el cliente ni el recibo. */
  function startScale(scale: QuoteScale) {
    const defaults = getDefaultsByCategory(inventory);
    const structures = filterByCategory(inventory, "structure");
    const mountDefault =
      structures.find((s) => s.isDefault && s.mountType === "cubierta") ||
      structures.find((s) => s.isDefault) ||
      structures[0] ||
      null;
    editingQuoteId.current = undefined;
    setCommercialProposalId("");
    setScaleId(scale.id);
    applyKit({
      id: scale.id,
      name: scale.name,
      hint: scale.hint,
      systemKwp: scale.startKwp,
      includeBattery: false,
      batteryKwh: 0,
      mount: "cubierta",
      peakSunHours,
      equipment: {
        panel: defaults.panel?.id,
        inverter: defaults.inverter?.id,
        structure: mountDefault?.id,
        cabling: defaults.cabling?.id,
        protectionDc: (defaults.protection_dc ?? filterByCategory(inventory, "protection_dc")[0])?.id,
        protectionAc: (defaults.protection_ac ?? filterByCategory(inventory, "protection_ac")[0])?.id,
      },
    });
    setTechnicians(scale.startKwp < 10 ? 2 : scale.startKwp < 50 ? 3 : 4);
    showSaveFlash(
      `Sistema ${scale.name.toLowerCase()} de ${numFmt.format(scale.startKwp)} kWp, con el equipo del inventario. El cliente y el recibo no se copiaron.`
    );
    goToStep(2);
  }

  /** Copia el armado de una cotización guardada. Deja el cliente y el recibo como están. */
  function applySimilar(q: SavedQuote) {
    editingQuoteId.current = undefined;
    clearActiveQuote();
    addonsFrozen.current = true;
    lockQuantities(true);
    setSystemKwp(q.systemKwp);
    setPeakSunHours(q.peakSunHours);
    setIncludeBattery(q.includeBattery);
    setBatteryKwh(q.batteryKwh);
    setMount(q.mount);
    setOverheadPercent(q.overheadPercent ?? q.softCostPercent ?? 3);
    setIncludeTransport(Boolean(q.includeTransport));
    setTransportCostCOP(Math.max(0, q.transportCostCOP ?? 0));
    setEngineeringSaleCOP(q.engineeringSaleCOP ?? 0);
    setEngineeringCostCOP(q.engineeringCostCOP ?? 0);
    setTechnicians(q.technicians ?? (q.systemKwp < 10 ? 2 : q.systemKwp < 50 ? 3 : 4));
    setExecutionDays(q.executionDays || 7);
    if (monthlyConsumption <= 0 && q.monthlyConsumption > 0) {
      setMonthlyConsumption(q.monthlyConsumption);
    }
    if (q.engAddons) setEngAddons(q.engAddons);
    const restored = resolveQuoteLines(q);
    if (restored?.length) setQuoteLines(restored);
    setCommercialProposalId("");
    showSaveFlash(
      `Armado tomado de “${q.clientName || q.name}” (${numFmt.format(q.monthlyConsumption)} kWh/mes). Esta cotización es nueva: el cliente y el recibo no se copiaron.`,
      5000
    );
    goToStep(2);
  }

  function applyKit(kit: EquipmentKit) {
    const find = (id?: string) => inventory.find((i) => i.id === id) ?? null;
    setSystemKwp(kit.systemKwp);
    setPeakSunHours(kit.peakSunHours);
    setIncludeBattery(kit.includeBattery);
    setBatteryKwh(kit.batteryKwh);
    setMount(kit.mount);
    setTechnicians(kit.systemKwp < 10 ? 2 : kit.systemKwp < 50 ? 3 : 4);
    const sel: QuoteEquipmentSelection = {
      panel: find(kit.equipment.panel),
      inverter: find(kit.equipment.inverter),
      battery: find(kit.equipment.battery),
      structure: find(kit.equipment.structure),
      cabling: find(kit.equipment.cabling),
      protectionDc: find(kit.equipment.protectionDc),
      protectionAc: find(kit.equipment.protectionAc),
    };
    const suggested = suggestQuantities(
      kit.systemKwp,
      sel,
      kit.includeBattery,
      kit.batteryKwh,
      12
    );
    const next: QuoteLineInput[] = [];
    const add = (key: string, item: InventoryItem | null, n: number) => {
      if (item) next.push(lineFromItem(key, item, n));
    };
    add("panel", sel.panel, suggested.panels);
    add("inverter", sel.inverter, suggested.inverters);
    add("structure", sel.structure, suggested.structure);
    add("cabling", sel.cabling, suggested.cabling);
    add("protection_dc", sel.protectionDc, suggested.protectionDc);
    add("protection_ac", sel.protectionAc, suggested.protectionAc);
    if (kit.includeBattery) add("battery", sel.battery, suggested.batteries);
    lockQuantities(false);
    setQuoteLines(
      upsertBosKitLines(next, {
        panelCount: suggested.panels,
        inverter: sel.inverter,
        hybrid: isHybridInverter(sel.inverter),
        inventory,
      })
    );
  }

  function estimateRequirement(draft: RequirementDraft): BriefQuotePreview | null {
    if (!draft.ok) return null;
    const find = (id?: string) => inventory.find((i) => i.id === id) ?? null;
    const sel: QuoteEquipmentSelection = {
      panel: find(draft.panelId),
      inverter: find(draft.inverterId),
      battery: find(draft.batteryId),
      structure: find(draft.structureId),
      cabling: find(draft.cablingId),
      protectionDc: find(draft.protectionDcId),
      protectionAc: find(draft.protectionAcId),
    };
    const quantities = suggestQuantities(
      draft.systemKwp,
      sel,
      draft.includeBattery,
      draft.batteryKwh,
      12
    );
    const lines: QuoteLineInput[] = [];
    const add = (key: string, item: InventoryItem | null, n: number) => {
      if (item && n > 0) lines.push(lineFromItem(key, item, n));
    };
    add("panel", sel.panel, quantities.panels);
    add("inverter", sel.inverter, quantities.inverters);
    add("structure", sel.structure, quantities.structure);
    add("cabling", sel.cabling, quantities.cabling);
    add("protection_dc", sel.protectionDc, quantities.protectionDc);
    add("protection_ac", sel.protectionAc, quantities.protectionAc);
    if (draft.includeBattery) add("battery", sel.battery, quantities.batteries);
    const pricedLines = upsertBosKitLines(lines, {
      panelCount: draft.panelCount || quantities.panels,
      inverter: sel.inverter,
      hybrid: isHybridInverter(sel.inverter),
      inventory,
    });
    const site =
      draft.siteLat != null && draft.siteLon != null
        ? resolveIdeamIrradiance(draft.siteLat, draft.siteLon)
        : null;
    const ghi = site ? scaleGhiToHsp(site.wh, draft.peakSunHours) : undefined;
    const priced = calculateParametricQuote({
      systemKwp: draft.systemKwp,
      peakSunHours: draft.peakSunHours,
      includeBattery: draft.includeBattery,
      batteryKwh: draft.batteryKwh,
      cableMetersPerKwp: 12,
      mount: "cubierta",
      energyTariffCOP: energyTariff,
      selection: sel,
      quantities,
      quoteLines: pricedLines,
      inventory,
      overheadPercent,
      transportCostCOP: includeTransport ? transportCostCOP : 0,
      chargeIva,
      engineeringSaleCOP,
      engineeringCostCOP,
      technicians: draft.systemKwp < 10 ? 2 : draft.systemKwp < 50 ? 3 : 4,
      dailyWageCOP,
      laborDays: executionDays,
      laborSaleCOP,
      laborMarginPercent,
      targetNetProfitCOP,
      clientWithholds,
      clientGranContribuyente,
      taxConfig,
      monthlyGhiWh: ghi,
      engAddons,
      applyLey1715,
      addonMarginPercent: laborMarginPercent,
    });
    const metrics = ColombiaSolarFinancials.calculate({
      systemCostCOP: priced.totalCapexCOP,
      annualGenerationKWh: priced.annualGenerationKWh,
      currentEnergyTariffCOP: energyTariff,
      energyTariffInflation: 0.05,
      degradationRate: 0.005,
      omCostAnnualCOP: Math.round(priced.totalCapexCOP * 0.01),
      omInflation: 0.04,
      discountRate: 0.12,
      projectLifespanYears: 25,
      companyTaxRate: 0.35,
      applyTaxDeduction: applyLey1715 && toggles.showDeductionLey1715,
      deductionYears: 15,
      applyAcceleratedDepreciation: applyLey1715 && toggles.showDepreciacion,
      depreciationYears: 3,
    });
    const year1 = metrics.cashFlows.find((row) => row.year === 1);
    return {
      totalClientCOP: priced.pl.totalClientCOP,
      subtotalCOP: priced.saleSubtotalCOP,
      ivaCOP: priced.ivaCOP,
      monthlyGenKwh: Math.round(priced.annualGenerationKWh / 12),
      annualSavingsCOP: year1?.energySavingsCOP ?? 0,
      paybackYears: metrics.paybackYearsSimple,
    };
  }

  function applyRequirement(draft: RequirementDraft) {
    if (draft.cityName) setClientCity(draft.cityName);
    if (draft.siteLat != null && draft.siteLon != null) {
      applySiteCoords(draft.siteLat, draft.siteLon);
    }
    setSystemKwp(draft.systemKwp);
    setPeakSunHours(draft.peakSunHours);
    setIncludeBattery(draft.includeBattery);
    setBatteryKwh(draft.batteryKwh);
    setMount("cubierta");
    setTechnicians(draft.systemKwp < 10 ? 2 : draft.systemKwp < 50 ? 3 : 4);
    if (draft.monthlyKwh) setMonthlyConsumption(Math.round(draft.monthlyKwh));

    const roleKey: Record<string, string> = {
      Paneles: "panel",
      Inversor: "inverter",
      Batería: "battery",
      Estructura: "structure",
      Cable: "cabling",
      "Protección DC": "protection_dc",
      "Protección AC": "protection_ac",
    };
    const next: QuoteLineInput[] = [];
    for (const row of draft.equipment) {
      const key = roleKey[row.role];
      const item = inventory.find((entry) => entry.id === row.id) ?? null;
      if (!key || !item || row.qty <= 0) continue;
      next.push(lineFromItem(key, item, row.qty));
    }
    // Si el dictamen no listó algo, completa con la sugerencia del motor.
    if (!next.length) {
      applyKit({
        id: "requerimiento",
        name: "Requerimiento",
        hint: "Base armada desde el pedido y el inventario",
        systemKwp: draft.systemKwp,
        includeBattery: draft.includeBattery,
        batteryKwh: draft.batteryKwh,
        mount: "cubierta",
        peakSunHours: draft.peakSunHours,
        equipment: {
          panel: draft.panelId,
          inverter: draft.inverterId,
          battery: draft.batteryId,
          structure: draft.structureId,
          cabling: draft.cablingId,
          protectionDc: draft.protectionDcId,
          protectionAc: draft.protectionAcId,
        },
      });
    } else {
      lockQuantities(false);
      const inverterItem =
        inventory.find((entry) => entry.id === draft.inverterId) ?? null;
      setQuoteLines(
        upsertBosKitLines(next, {
          panelCount: draft.panelCount,
          inverter: inverterItem,
          hybrid: isHybridInverter(inverterItem),
          inventory,
        })
      );
    }
    goToStep(2);
  }

  function withSuggestedQty(lines: QuoteLineInput[], kwp = systemKwp) {
    const sel = selectionFromLines(lines, inventory);
    const suggested = suggestQuantities(
      kwp,
      sel,
      includeBattery,
      batteryKwh,
      12
    );
    const core = applySuggestedQuantities(lines, suggested, {
      preserveKeys: visitLinked ? ["cabling"] : [],
    });
    return upsertBosKitLines(core, {
      panelCount: suggested.panels,
      inverter: sel.inverter,
      hybrid: isHybridInverter(sel.inverter),
      inventory,
    });
  }

  function changeSystemKwp(nextKwp: number) {
    setSystemKwp(nextKwp);
  }

  function applySuggestion() {
    setQuoteLines((lines) => withSuggestedQty(lines));
  }

  function snapshotCurrent(name?: string): SavedQuote {
    return {
      id: editingQuoteId.current || crypto.randomUUID(),
      kind: "epc",
      name: name || `${clientName} · ${systemKwp} kWp`,
      savedAt: new Date().toISOString(),
      clientName,
      clientCity,
      clientEmail,
      clientPhone,
      clientAddress,
      clientNit,
      clientDv,
      clientIdType,
      clientParty,
      systemKwp,
      peakSunHours,
      energyTariff,
      includeBattery,
      batteryKwh,
      mount,
      softCostPercent: overheadPercent,
      overheadPercent,
      includeTransport,
      transportCostCOP,
      engineeringSaleCOP,
      engineeringCostCOP,
      technicians,
      dailyWageCOP,
      laborSaleCOP,
      laborMarginPercent,
      targetNetProfitCOP,
      clientWithholds,
      clientGranContribuyente,
      chargeIva,
      applyLey1715,
      monthlyConsumption,
      executionDays,
      validUntilDays,
      issuedAt,
      siteImageDataUrl,
      logoHeight,
      advancePercent,
      paymentKind,
      twoStartPercent: advancePercent,
      threeStartPercent,
      threeEquipmentPercent,
      financedPercent,
      financedMonths,
      financedEaPercent,
      ppaYears,
      ppaPricePerKWhCOP: ppaPricePerKWh,
      siteLat,
      siteLon,
      equipmentIds: idsFromSelection(selection),
      qty: qtyFromLines(quoteLinesRef.current),
      quoteLines: quoteLinesRef.current.map((l) => ({ ...l })),
      qtyLocked: true,
      engAddons: addonsToState(quote.addons),
      toggles,
      warranties: cloneWarranties(warranties),
      particularTerms,
      bonusIds,
      commercialProposalId: commercialProposalId || undefined,
      energyBill,
      channel: aliado ? "aliado" : "genera",
      savedBy: sessionUser?.username,
      savedByName: sessionUser?.name,
      partnerCompanyName: aliado ? partnerCompanyName : undefined,
      partnerLogoDataUrl: aliado ? partnerLogoDataUrl : undefined,
      aliadoTrip: aliado ? aliadoTrip : undefined,
    };
  }

  async function persistQuote(q: SavedQuote) {
    try {
      editingQuoteId.current = q.id;
      lockQuantities(true);
      const saved = saveQuoteSnapshot(
        { ...q, qtyLocked: true },
        { replaceLines: true }
      );
      putQuoteLines(saved.id, saved.quoteLines ?? []);
      pinQuoteInUrl(saved.id);
      setSavedQuotes(loadSavedQuotes());
      const res = await fetch("/api/archivo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quote: saved }),
      });
      if (!res.ok) {
        setSaveFlash(
          "Se guardó en este equipo, pero no llegó al servidor. Revise la conexión e intente de nuevo."
        );
      } else {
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
          // La versión a la que se dio Guardar gana al merge con la nube.
          saveQuoteSnapshot(saved, { replaceLines: true });
          putQuoteLines(saved.id, saved.quoteLines ?? []);
          setSavedQuotes(loadSavedQuotes());
        }
        setSaveFlash(
          aliado
            ? "Cotización guardada en su espacio. El equipo de Genera puede verla; sus otras fichas no."
            : "Cotización guardada. Ya aparece en Archivo en todos los equipos."
        );
        clearQuoteDraft();
        const leadId = sessionStorage.getItem(OPEN_LEAD_KEY);
        if (leadId) {
          const leads = attachQuoteToLead(leadId, saved.id, saved.name);
          persistLeadsCloud(leads);
          sessionStorage.removeItem(OPEN_LEAD_KEY);
        }
      }
    } catch {
      setSaveFlash(
        "No se pudo guardar. Quite la foto del sitio e intente de nuevo."
      );
    }
    window.setTimeout(() => setSaveFlash(""), 4500);
  }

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

  function loadQuote(q: SavedQuote, items?: InventoryItem[]) {
    if (q.kind === "equipos") {
      window.location.replace(
        `/cotizador/equipos?quote=${encodeURIComponent(q.id)}`
      );
      return;
    }
    if (q.kind === "servicios") {
      window.location.replace(
        `/cotizador/servicios?quote=${encodeURIComponent(q.id)}`
      );
      return;
    }
    if (q.kind === "kits") {
      window.location.replace(
        `/cotizador/kits?quote=${encodeURIComponent(q.id)}`
      );
      return;
    }
    editingQuoteId.current = q.id;
    addonsFrozen.current = true;
    lockQuantities(true);
    pinActiveQuote(q.id);
    const catalog = items ?? inventory;
    const find = (id?: string) => catalog.find((i) => i.id === id) ?? null;
    setClientName(q.clientName);
    setClientCity(q.clientCity);
    setClientEmail(q.clientEmail || "");
    setClientPhone(q.clientPhone || "");
    setClientAddress(q.clientAddress || "");
    setClientNit(q.clientNit || "");
    setClientDv(q.clientDv || "");
    setClientIdType(q.clientIdType || q.clientParty?.idType || "nit");
    if (q.clientParty) {
      setClientParty({ ...emptyClientParty(), ...q.clientParty });
    }
    setSystemKwp(q.systemKwp);
    setPeakSunHours(q.peakSunHours);
    setEnergyTariff(q.energyTariff);
    setIncludeBattery(q.includeBattery);
    setBatteryKwh(q.batteryKwh);
    setMount(q.mount);
    setOverheadPercent(q.overheadPercent ?? q.softCostPercent ?? 3);
    setIncludeTransport(Boolean(q.includeTransport));
    setTransportCostCOP(Math.max(0, q.transportCostCOP ?? 0));
    setEngineeringSaleCOP(q.engineeringSaleCOP ?? 0);
    setEngineeringCostCOP(q.engineeringCostCOP ?? 0);
    setTechnicians(q.technicians ?? 3);
    setDailyWageCOP(q.dailyWageCOP ?? 90_000);
    setLaborSaleCOP(q.laborSaleCOP ?? 0);
    setLaborMarginPercent(q.laborMarginPercent ?? 25);
    setTargetNetProfitCOP(q.targetNetProfitCOP ?? 0);
    setClientWithholds(q.clientWithholds ?? true);
    setClientGranContribuyente(q.clientGranContribuyente ?? false);
    setChargeIva(q.chargeIva);
    setApplyLey1715(q.applyLey1715);
    setMonthlyConsumption(q.monthlyConsumption);
    setExecutionDays(q.executionDays);
    setValidUntilDays(q.validUntilDays ?? 15);
    setIssuedAt(q.issuedAt || localISODate());
    setSiteImageDataUrl(q.siteImageDataUrl ?? "");
    setLogoHeight(q.logoHeight ?? 80);
    setAdvancePercent(q.twoStartPercent ?? q.advancePercent);
    setPaymentKind(q.paymentKind ?? "two_shot");
    setThreeStartPercent(q.threeStartPercent ?? 40);
    setThreeEquipmentPercent(q.threeEquipmentPercent ?? 40);
    setFinancedPercent(q.financedPercent ?? 100);
    setFinancedMonths(q.financedMonths ?? 36);
    setFinancedEaPercent(q.financedEaPercent ?? 18);
    setPpaYears(q.ppaYears ?? 15);
    setPpaPricePerKWh(q.ppaPricePerKWhCOP ?? 650);
    setSiteLat(q.siteLat ?? 4.71);
    setSiteLon(q.siteLon ?? -74.15);
    setToggles({
      ...DEFAULT_TOGGLES,
      ...q.toggles,
      deliverables: resolveClientDeliverables(q.toggles),
    });
    setWarranties(cloneWarranties(q.warranties ?? loadCompanyWarranties()));
    setParticularTerms(q.particularTerms ?? []);
    setBonusIds(q.bonusIds ?? defaultBonusIds());
    setCommercialProposalId(q.commercialProposalId ?? "");
    setEnergyBill(q.energyBill ?? emptyEnergyBill());
    if (q.channel === "aliado") {
      setInstallLocked(true);
      setPartnerCompanyName(q.partnerCompanyName || partnerCompanyName);
      setPartnerLogoDataUrl(q.partnerLogoDataUrl || partnerLogoDataUrl);
      if (q.aliadoTrip) setAliadoTrip(q.aliadoTrip);
    }
    const restored = resolveQuoteLines(q);
    if (restored) {
      setQuoteLines(restored);
      putQuoteLines(q.id, restored);
    } else {
      const next: QuoteLineInput[] = [];
      const add = (key: string, id: string | undefined, n: number) => {
        const item = find(id);
        if (item) next.push(lineFromItem(key, item, n));
      };
      add("panel", q.equipmentIds.panel, q.qty.panels);
      add("inverter", q.equipmentIds.inverter, q.qty.inverters);
      add("structure", q.equipmentIds.structure, q.qty.structure);
      add("cabling", q.equipmentIds.cabling, q.qty.cabling);
      add("protection_dc", q.equipmentIds.protectionDc, q.qty.protectionDc);
      add("protection_ac", q.equipmentIds.protectionAc, q.qty.protectionAc);
      if (q.includeBattery) {
        add("battery", q.equipmentIds.battery, q.qty.batteries);
      }
      setQuoteLines(next);
    }
    setEngAddons(q.engAddons);
  }

  function patchAddon(id: string, patch: Partial<AddonState>) {
    setEngAddons(
      addonsToState(
        quote.addons.map((a) => (a.id === id ? { ...a, ...patch } : a))
      )
    );
  }

  const marginRate = quote.pl?.netMarginPercent ?? 0;
  const clientPrice = aliado ? quote.totalCapexCOP : quote.pl.totalClientCOP;
  const stepSummaries: Record<QuoteStep, string> = {
    1: `${clientName.trim() || "Sin cliente"} · ${clientCity}`,
    2: `${numFmt.format(systemKwp)} kWp · ${quote.lines.length} ítems`,
    3: aliado ? "Forma de pago" : `Utilidad neta ${numFmt.format(marginRate)}%`,
    4: "Garantías, bonos y entregables",
  };
  const suggestedEngineering = Math.round(quote.pl.saleEquipmentCOP * 0.12);
  const stockWarnings = quote.lines
    .map((line) => {
      const item = inventory.find(
        (i) =>
          i.stock != null &&
          line.label.includes(i.brand) &&
          line.qty > (i.stock ?? Infinity)
      );
      if (!item || item.stock == null) return null;
      if (line.qty <= item.stock) return null;
      return `${item.name}: pide ${line.qty}, stock ${item.stock} · lead ${item.leadTimeDays ?? "?"} días`;
    })
    .filter(Boolean) as string[];

  const showEngineeringAdj =
    engineeringSaleCOP > 0 || engineeringCostCOP > 0;
  const addonIvaCOP = (saleCOP: number) =>
    chargeIva ? Math.round(saleCOP * IVA_RATE) : 0;
  const costeoTotals = {
    cost:
      quote.lines.reduce((sum, line) => sum + line.costTotalCOP, 0) +
      (showEngineeringAdj ? engineeringCostCOP : 0) +
      quote.addons
        .filter((addon) => addon.enabled)
        .reduce((sum, addon) => sum + addon.costCOP, 0) +
      quote.labor.costCOP +
      quote.transportCostCOP,
    sale:
      quote.lines.reduce((sum, line) => sum + line.saleTotalCOP, 0) +
      (showEngineeringAdj ? engineeringSaleCOP : 0) +
      quote.addons
        .filter((addon) => addon.enabled)
        .reduce((sum, addon) => sum + addon.saleCOP, 0) +
      quote.labor.saleCOP +
      quote.transportSaleCOP,
    iva:
      quote.lines.reduce((sum, line) => sum + line.ivaTotalCOP, 0) +
      (showEngineeringAdj ? addonIvaCOP(engineeringSaleCOP) : 0) +
      quote.addons
        .filter((addon) => addon.enabled)
        .reduce((sum, addon) => sum + addonIvaCOP(addon.saleCOP), 0) +
      quote.labor.ivaCOP +
      quote.transportIvaCOP,
  };
  const equiposTotals = quoteLines.reduce(
    (acc, line) => {
      const saleUnit = saleFromCost(line.costUnitCOP, line.marginPercent);
      const costLine = line.costUnitCOP * line.qty;
      const saleLine = saleUnit * line.qty;
      return {
        cost: acc.cost + costLine,
        sale: acc.sale + saleLine,
        gain: acc.gain + Math.max(0, saleLine - costLine),
      };
    },
    { cost: 0, sale: 0, gain: 0 }
  );

  const activeInventory = inventory.filter((i) => i.active);
  const addInventoryGroups = useMemo(
    () => groupInventoryByCategory(activeInventory, customCats, addItemQuery),
    [activeInventory, customCats, addItemQuery]
  );
  const selectedAddItem = activeInventory.find((item) => item.id === addItemId);
  const addProductLabel = selectedAddItem
    ? `${selectedAddItem.brand} · ${selectedAddItem.model || selectedAddItem.name}`
    : addInventoryGroups.length
      ? "Seleccionar…"
      : "Sin coincidencias";

  useEffect(() => {
    if (!addItemQuery.trim()) return;
    setAddMenuOpen(true);
    setAddCategory((current) =>
      current && addInventoryGroups.some((group) => group.id === current)
        ? current
        : (addInventoryGroups[0]?.id ?? null)
    );
  }, [addItemQuery, addInventoryGroups]);

  useEffect(() => {
    if (!addMenuOpen) return;
    function onPointerDown(event: MouseEvent) {
      if (!addMenuRef.current?.contains(event.target as Node)) {
        setAddMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [addMenuOpen]);

  function toggleVisitLink(next: boolean) {
    setVisitLinked(next);
    const stored = loadStoredSiteVisit();
    if (stored) saveStoredSiteVisit({ visit: stored.visit, linked: next });
    else if (siteVisit) saveStoredSiteVisit({ visit: siteVisit, linked: next });
    const v = stored?.visit ?? siteVisit;
    if (next && v) {
      if (v.clientName) setClientName(v.clientName);
      if (v.location) setClientCity(v.location);
      if (visitHasCoords(v)) applySiteCoords(v.lat as number, v.lon as number);
      setMount(mountFromRoof(v.roofType));
      setQuoteLines((lines) => applyVisitToQuoteLines(lines, inventory, v));
      setEngAddons((prev) => applyVisitToAddons(prev, v));
      if (v.energyBill) {
        applyEnergyBill(v.energyBill);
      }
    } else {
      setQuoteLines((lines) => stripVisitQuoteLines(lines));
    }
  }

  function applyEnergyBill(bill: EnergyBill) {
    setEnergyBill(bill);
    const kwh = consumptionForQuote(bill);
    const tariff = tariffForQuote(bill);
    if (kwh > 0) setMonthlyConsumption(kwh);
    if (tariff > 0) setEnergyTariff(tariff);
    const stored = loadStoredSiteVisit();
    if (stored?.visit) {
      const nextVisit = { ...stored.visit, energyBill: bill };
      setSiteVisit(nextVisit);
      try {
        saveStoredSiteVisit({
          ...stored,
          visit: nextVisit,
        });
      } catch {
        // El cupo del navegador no debe frenar el dimensionamiento.
      }
    }
    const pedido = pedidoFromEnergyBill(bill);
    if (pedido) {
      setBillSeed({
        key: Date.now(),
        text: pedido,
        source: "recibo de energía",
      });
      setOpenFolds((s) => ({ ...s, recibo: false }));
    }
  }

  function changeMount(value: MountPreference) {
    setMount(value);
    const match =
      filterByCategory(inventory, "structure").find(
        (s) => s.mountType === value && s.isDefault
      ) ||
      filterByCategory(inventory, "structure").find((s) => s.mountType === value);
    if (!match) return;
    setQuoteLines((lines) =>
      lines.map((l) =>
        l.key === "structure"
          ? {
              ...lineFromItem("structure", match, l.qty),
              costUnitCOP: l.costUnitCOP,
              marginPercent: l.marginPercent,
              applyIva: l.applyIva,
            }
          : l
      )
    );
  }

  function toggleBattery(on: boolean) {
    setIncludeBattery(on);
    setQuoteLines((lines) => {
      const hasBat = lines.some((l) => l.key === "battery");
      if (on && !hasBat) {
        const bat = getDefaultsByCategory(inventory).battery;
        if (!bat) return lines;
        const n = Math.max(
          1,
          Math.ceil(batteryKwh / Math.max(bat.capacity ?? 5, 0.1))
        );
        return [...lines, lineFromItem("battery", bat, n)];
      }
      if (!on && hasBat) return lines.filter((l) => l.key !== "battery");
      return lines;
    });
  }

  return (
    <AppShell
      title="Cotizador paramétrico"
      subtitle={
        aliado
          ? "Equipos a su costo de compra. Genera Solutions SAS entra solo con la instalación."
          : "1 kWp → 5.000 kWp · Propuesta comercial en segundos"
      }
      actions={
        <>
          <button type="button" className="os-btn os-btn-ghost" onClick={startBlankQuote}>
            <FilePlus2 size={16} />
            Nueva cotización
          </button>
          {visibleQuotes.length > 0 ? (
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
                  <p className="os-menu-label">
                    {aliado ? "Sus cotizaciones" : "Cotizaciones guardadas"}
                  </p>
                  {visibleQuotes.slice(0, 8).map((q) => (
                    <div key={q.id} className="os-menu-row">
                      <button
                        type="button"
                        role="menuitem"
                        className="os-menu-item"
                        onClick={() => {
                          pinActiveQuote(q.id);
                          sessionStorage.setItem(OPEN_QUOTE_KEY, q.id);
                          window.location.assign(
                            `/cotizador?quote=${encodeURIComponent(q.id)}`
                          );
                        }}
                      >
                        <FileText size={15} />
                        <span>{q.name}</span>
                      </button>
                      <button
                        type="button"
                        className="os-icon-btn is-danger is-sm"
                        aria-label={`Eliminar ${q.name}`}
                        title="Eliminar"
                        onClick={() => {
                          if (!confirm(`¿Eliminar la cotización guardada "${q.name}"?`)) return;
                          deleteSavedQuote(q.id);
                          setSavedQuotes(loadSavedQuotes());
                          void fetch(
                            `/api/archivo?quote=${encodeURIComponent(q.id)}`,
                            { method: "DELETE" }
                          );
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                  {aliado ? null : (
                    <a href="/archivo" className="os-menu-foot">
                      Ver todo el archivo
                    </a>
                  )}
                </div>
              ) : null}
            </div>
          ) : null}
          {visibleQuotes[0] ? (
            <button
              type="button"
              className="os-btn os-btn-ghost"
              title={`Duplicar ${visibleQuotes[0].name}`}
              onClick={() => {
                const copy = snapshotCurrent(`Copia · ${visibleQuotes[0].name}`);
                copy.clientName = `${copy.clientName} (copia)`;
                copy.commercialProposalId = undefined;
                persistQuote(copy);
                loadQuote(copy);
              }}
            >
              <Copy size={16} />
              Duplicar última
            </button>
          ) : null}
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => persistQuote(snapshotCurrent())}
          >
            <Save size={16} />
            Guardar cotización
          </button>
        </>
      }
    >
      <RequirementBrief
        inventory={inventory}
        peakSunHours={peakSunHours}
        onApply={applyRequirement}
        estimate={estimateRequirement}
        seed={billSeed}
      />
      <section className="os-kits print:hidden">
        <div className="os-kits-head">
          <span className="os-kits-label">
            <Sparkles size={15} />
            Tipo de sistema
          </span>
          {aliado ? null : (
            <span className="os-kits-links">
              <Link href="/inventario">Catálogo</Link>
              <Link href="/visita-tecnica">Visita técnica</Link>
            </span>
          )}
        </div>
        <p className="os-kits-note">
          {monthlyConsumption > 0
            ? `Con ${numFmt.format(monthlyConsumption)} kWh/mes, las cotizaciones guardadas de cada rango se ordenan de la más parecida a la más distinta.`
            : "Escribe el consumo en kWh/mes y aquí aparecen primero las cotizaciones guardadas con un consumo parecido."}
        </p>
        <div className="os-kits-list">
          {QUOTE_SCALES.map((scale) => {
            const inRange = quotesInScale(visibleQuotes, scale);
            const ranked = rankQuotesByConsumption(inRange, monthlyConsumption, 1);
            const closest = ranked[0];
            const close =
              closest && monthlyConsumption > 0
                ? consumptionCloseness(closest.monthlyConsumption, monthlyConsumption)
                : "";
            return (
              <button
                key={scale.id}
                type="button"
                className="os-kit"
                data-on={scaleId === scale.id ? "true" : undefined}
                onClick={() => setScaleId((id) => (id === scale.id ? null : scale.id))}
              >
                <span className="os-kit-name">{scale.name}</span>
                <span className="os-kit-hint">{scale.hint}</span>
                <span className="os-kit-meta">
                  {inRange.length
                    ? `${inRange.length} guardada${inRange.length === 1 ? "" : "s"}`
                    : "Sin historial aún"}
                  {closest && close ? ` · ${close}` : ""}
                </span>
              </button>
            );
          })}
        </div>
        {scaleId ? (
          <ScaleMatches
            scale={QUOTE_SCALES.find((s) => s.id === scaleId)!}
            quotes={visibleQuotes}
            monthlyKwh={monthlyConsumption}
            onStart={startScale}
            onUse={applySimilar}
          />
        ) : null}
      </section>
      {!aliado && marginRate < 12 ? (
        <div className="os-alert print:hidden" data-tone="warn" role="status">
          <AlertTriangle size={18} />
          <div>
            <p className="os-alert-title">
              Utilidad neta baja: {numFmt.format(marginRate)}% sobre venta
            </p>
            <p className="os-alert-text">
              El objetivo es 12% o más después de ICA y renta. Ajuste márgenes,
              ingeniería o precio de cuadrilla en el paso Costos y pago.
            </p>
          </div>
        </div>
      ) : null}
      {stockWarnings.length > 0 ? (
        <div className="os-alert print:hidden" data-tone="danger" role="status">
          <PackageX size={18} />
          <div>
            <p className="os-alert-title">Inventario insuficiente</p>
            {stockWarnings.map((w) => (
              <p key={w} className="os-alert-text">
                {w}
              </p>
            ))}
          </div>
        </div>
      ) : null}
      {recoveredDraft ? (
        <div className="os-alert print:hidden" data-tone="info" role="status">
          <div>
            <p className="os-alert-title">Recuperamos tu cotización en curso</p>
            <p className="os-alert-text">
              Se guarda sola mientras trabajas. Si prefieres empezar de cero, usa el botón.{" "}
              <button
                type="button"
                className="font-semibold underline"
                onClick={() => {
                  startBlankQuote();
                }}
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
      {saveFlash ? (
        <div className="os-toast print:hidden" role="status">
          {saveFlash}
        </div>
      ) : null}

      <div ref={stepsRef} className="os-steps-anchor">
        <QuoteStepper active={quoteStep} summaries={stepSummaries} onGo={goToStep} />
      </div>

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        {/* LEFT: inputs */}
        <QuoteStepContext.Provider value={quoteStep}>
        <div className="min-w-0 space-y-3">
          <QuoteFold
            title="Parámetros del proyecto"
            summary={`${numFmt.format(systemKwp)} kWp · ${clientCity} · vigencia ${validUntilDays} d`}
            step={1}
            open={openFolds.params}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, params: !s.params }))
            }
          >
            <div className="space-y-4">
              {aliado ? (
                <div className="rounded-2xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-3">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Empresa que firma el contrato
                    </span>
                    <input
                      className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2"
                      value={partnerCompanyName}
                      onChange={(e) => setPartnerCompanyName(e.target.value)}
                      placeholder="Razón social de su empresa"
                    />
                  </label>
                  <p className="mt-2 text-xs text-[#6d7c74]">
                    El cliente ve su logo y su nombre. Genera no aparece en
                    portada.
                  </p>
                </div>
              ) : (
              <div
                className={`rounded-2xl border px-3 py-3 ${
                  visitLinked
                    ? "border-[#1f6b45]/40 bg-[#e8f6ee]"
                    : "border-[#d8d2c4] bg-[#fbfaf6]"
                }`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={visitLinked}
                  onClick={() => toggleVisitLink(!visitLinked)}
                  className="flex w-full items-start gap-3 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 ${
                      visitLinked ? "bg-[#1f6b45]" : "bg-[#c4bbb0]"
                    }`}
                  >
                    <span
                      className={`h-5 w-5 rounded-full bg-white shadow transition ${
                        visitLinked ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </span>
                  <span>
                    <span className="block text-[10px] font-bold tracking-wider uppercase text-[#1f6b45]">
                      {visitLinked ? "ON" : "OFF"} · Vincular al cotizador
                    </span>
                    <span className="mt-0.5 block text-xs text-[#4d5c55]">
                      {visitLinked && siteVisit
                        ? `Campo: ${siteVisit.dcRunM} m DC · ${siteVisit.acRunM} m AC · montaje ${mountFromRoof(siteVisit.roofType)}${
                            visitHasCoords(siteVisit)
                              ? ` · ${siteVisit.lat}, ${siteVisit.lon}`
                              : ""
                          }.`
                        : "Sin visita: metros genéricos por kWp."}
                    </span>
                  </span>
                </button>
                <Link
                  href="/visita-tecnica"
                  className="mt-2 inline-block text-[11px] font-medium text-[#1f6b45] underline"
                >
                  Abrir formulario de visita
                </Link>
              </div>
              )}
              <label className="block">
                <div className="mb-1.5 flex justify-between text-sm">
                  <span className="font-medium">Potencia (kWp)</span>
                  <span className="font-semibold text-[#1f6b45]">
                    {numFmt.format(systemKwp)} kWp
                  </span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={5000}
                  step={systemKwp < 100 ? 1 : systemKwp < 500 ? 5 : 25}
                  value={systemKwp}
                  onChange={(e) => changeSystemKwp(Number(e.target.value))}
                  className="w-full accent-[#1f6b45]"
                />
                <div className="mt-1 flex justify-between text-[10px] text-[#8a7f70]">
                  <span>1 kWp</span>
                  <span>5.000 kWp</span>
                </div>
                <input
                  className="mt-2 w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2 text-sm"
                  type="number"
                  min={1}
                  max={5000}
                  value={systemKwp}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v))
                      changeSystemKwp(Math.min(5000, Math.max(1, v)));
                  }}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Horas pico sol (HSP)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={2}
                    max={8}
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={peakSunHours}
                    onChange={(e) => setPeakSunHours(Number(e.target.value) || 4.5)}
                  />
                  <span className="os-page-intro mt-1 block text-xs text-[#6b6458]">
                    Se carga del Ideam y puedes afinarlo; la curva mensual conserva la
                    forma del atlas.
                  </span>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Tarifa ($/kWh)</span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={energyTariff}
                    onChange={(e) => setEnergyTariff(Number(e.target.value) || 850)}
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-[#e4dfd4] bg-[#f7f4ee] p-3">
                <WorkFold
                  title="Radiación IDEAM"
                  open={paramExtra.ideam}
                  onToggle={() =>
                    setParamExtra((s) => ({ ...s, ideam: !s.ideam }))
                  }
                >
                <p className="os-page-intro text-xs text-[#6b6458]">
                  Atlas de radiación solar de Colombia · GHI Wh/m²·día. Coordenadas del
                  predio para interpolar las estaciones más cercanas.
                </p>
                <label className="mt-2 block text-sm">
                  <span className="mb-1 block font-medium">Estación de referencia</span>
                  <select
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={irradiance?.station.id ?? ""}
                    onChange={(e) => {
                      const s = IDEAM_STATIONS.find((x) => x.id === e.target.value);
                      if (!s) return;
                      applySiteCoords(s.lat, s.lon);
                    }}
                  >
                    {IDEAM_STATIONS.slice()
                      .sort((a, b) => a.name.localeCompare(b.name, "es"))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">Latitud</span>
                    <input
                      type="number"
                      step={0.0001}
                      className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                      value={siteLat}
                      onChange={(e) => setSiteLat(Number(e.target.value))}
                      onBlur={() => applySiteCoords(siteLat, siteLon)}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">Longitud</span>
                    <input
                      type="number"
                      step={0.0001}
                      className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                      value={siteLon}
                      onChange={(e) => setSiteLon(Number(e.target.value))}
                      onBlur={() => applySiteCoords(siteLat, siteLon)}
                    />
                  </label>
                </div>
                {irradiance ? (
                  <p className="mt-2 text-xs text-[#6b6458]">
                    {irradiance.method === "idw" ? "Interpolado" : "Estación"} ·{" "}
                    {irradiance.label} · {numFmt.format(irradiance.distanceKm)} km · HSP{" "}
                    {numFmt.format(irradiance.hsp)} kWh/m²·día
                  </p>
                ) : null}
                </WorkFold>
              </div>

              <div className="os-panel rounded-2xl border border-[#eee8dc] p-3">
                <ClientRutPanel
                  party={clientParty}
                  onChange={setClientParty}
                  onApply={applyParty}
                />
              </div>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Cliente / proyecto</span>
                <input
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Correo</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    type="email"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Teléfono</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                  />
                </label>
              </div>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Dirección</span>
                <input
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={clientAddress}
                  onChange={(e) => setClientAddress(e.target.value)}
                />
              </label>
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
              <ContractCedulaCheck
                clientName={clientName}
                clientIdType={clientIdType}
                clientNit={clientNit}
                clientDv={clientDv}
              />
              <ParticularTermsEditor
                terms={particularTerms}
                onChange={setParticularTerms}
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Ciudad</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={clientCity}
                    onChange={(e) => setClientCity(e.target.value)}
                    onBlur={() => {
                      const match = matchStationByCity(clientCity);
                      if (match) applySiteCoords(match.lat, match.lon);
                    }}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Consumo (kWh/mes)</span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={monthlyConsumption}
                    onChange={(e) =>
                      setMonthlyConsumption(Number(e.target.value) || 0)
                    }
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Ejecución (días hábiles)</span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={executionDays}
                    onChange={(e) => setExecutionDays(Number(e.target.value) || 7)}
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Fecha de envío</span>
                  <input
                    type="date"
                    max={localISODate()}
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={issuedAt}
                    onChange={(e) => setIssuedAt(e.target.value || localISODate())}
                  />
                  <span className="os-page-intro mt-1 block text-xs text-[#6b6458]">
                    Por defecto hoy. Puedes elegir una fecha anterior.
                  </span>
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">
                    Vigencia de la propuesta ({validUntilDays} días)
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={45}
                    className="w-full accent-[#0f3d2e]"
                    value={validUntilDays}
                    onChange={(e) => setValidUntilDays(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    min={1}
                    max={45}
                    className="mt-2 w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={validUntilDays}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setValidUntilDays(
                        Number.isFinite(n) ? Math.min(45, Math.max(1, n)) : 15
                      );
                    }}
                  />
                  <span className="os-page-intro mt-1 block text-xs text-[#6b6458]">
                    De 1 a 45 días calendario.
                  </span>
                </label>
              </div>

              <div className="rounded-2xl border border-[#e4dfd4] bg-[#f7f4ee] p-3">
                <WorkFold
                  title="Foto del lugar y logo"
                  open={paramExtra.imagen}
                  onToggle={() =>
                    setParamExtra((s) => ({ ...s, imagen: !s.imagen }))
                  }
                >
                <p className="os-page-intro text-xs text-[#6b6458]">
                  Casa, finca, empresa o cubierta. Se muestra en la cotización.
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer rounded-xl bg-[#0f3d2e] px-3 py-2 text-sm font-semibold text-white">
                    Adjuntar imagen
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        try {
                          setSiteImageDataUrl(await compressSiteImage(file));
                        } catch {
                          setSiteImageDataUrl("");
                        }
                      }}
                    />
                  </label>
                  {siteImageDataUrl ? (
                    <button
                      type="button"
                      className="rounded-xl border border-[#d8d2c4] px-3 py-2 text-sm"
                      onClick={() => setSiteImageDataUrl("")}
                    >
                      Quitar foto
                    </button>
                  ) : null}
                </div>
                {siteImageDataUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={siteImageDataUrl}
                    alt="Lugar del proyecto"
                    className="mt-3 max-h-40 w-full rounded-xl object-cover"
                  />
                ) : null}
                <label className="mt-3 block text-sm">
                  <span className="mb-1 block font-medium">
                    Tamaño del logo en la cotización ({logoHeight} px)
                  </span>
                  <input
                    type="range"
                    min={48}
                    max={140}
                    className="w-full accent-[#0f3d2e]"
                    value={logoHeight}
                    onChange={(e) => setLogoHeight(Number(e.target.value))}
                  />
                </label>
                {aliado ? (
                  <div className="mt-3 space-y-2">
                    <label className="cursor-pointer rounded-xl bg-[#0f3d2e] px-3 py-2 text-sm font-semibold text-white">
                      Logo de su empresa
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          try {
                            setPartnerLogoDataUrl(await compressSiteImage(file));
                          } catch {
                            setPartnerLogoDataUrl("");
                          }
                        }}
                      />
                    </label>
                    {partnerLogoDataUrl ? (
                      <button
                        type="button"
                        className="rounded-xl border border-[#d8d2c4] px-3 py-2 text-sm"
                        onClick={() => setPartnerLogoDataUrl("")}
                      >
                        Quitar logo
                      </button>
                    ) : null}
                    <div className="flex justify-center rounded-xl bg-[#070b16] p-4">
                      {partnerLogoDataUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={partnerLogoDataUrl}
                          alt=""
                          style={{ height: logoHeight, width: "auto" }}
                        />
                      ) : (
                        <p className="text-xs text-[#8aa0c2]">Sin logo aún</p>
                      )}
                    </div>
                  </div>
                ) : (
                  <>
                <div className="mt-3 flex justify-center rounded-xl bg-[#070b16] p-4">
                  <BrandLogo height={logoHeight} />
                </div>
                <p className="mt-2 text-center text-[11px] tracking-widest text-[#6b6458] uppercase">
                  Cotización EPC · Genera Solutions SAS
                </p>
                  </>
                )}
                </WorkFold>
              </div>

              <fieldset>
                <legend className="mb-2 text-sm font-medium">Montaje</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ["cubierta", "Cubierta"],
                      ["suelo", "Suelo"],
                      ["pergola", "Pérgola"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => changeMount(value)}
                      className={`rounded-lg px-2 py-2 text-sm font-semibold ${
                        mount === value
                          ? "bg-[#1f6b45] text-white"
                          : "bg-[#fbfaf6] ring-1 ring-[#d8d2c4]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">
                    Gastos de obra / logística %
                  </span>
                  <input
                    type="number"
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={overheadPercent}
                    onChange={(e) =>
                      setOverheadPercent(Number(e.target.value) || 0)
                    }
                  />
                  <span className="mt-1 block text-[11px] text-[#6d7c74]">
                    Costo interno de obra. El transporte se edita aparte y no
                    entra en este porcentaje.
                  </span>
                </label>
                <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={chargeIva}
                    onChange={(e) => setChargeIva(e.target.checked)}
                  />
                  Cobrar IVA 19% (interno)
                </label>
                <div className="sm:col-span-2 rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={includeTransport}
                      onChange={(e) => setIncludeTransport(e.target.checked)}
                    />
                    Transporte
                  </label>
                  {includeTransport ? (
                    <label className="mt-2 block text-sm">
                      <span className="mb-1 block font-medium">
                        Costo del transporte (COP)
                      </span>
                      <input
                        type="number"
                        min={0}
                        className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5"
                        value={transportCostCOP}
                        onChange={(e) =>
                          setTransportCostCOP(
                            Math.max(0, Number(e.target.value) || 0)
                          )
                        }
                      />
                      <span className="mt-1 block text-[11px] text-[#6d7c74]">
                        Queda fuera de logística. Se suma al costo y al precio
                        del cliente por el mismo valor.
                      </span>
                    </label>
                  ) : (
                    <p className="mt-1 text-[11px] text-[#6d7c74]">
                      Actívalo para escribir el costo del transporte de esta
                      obra.
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] p-3">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={includeBattery}
                    onChange={(e) => toggleBattery(e.target.checked)}
                  />
                  Incluir BESS (baterías de litio)
                </label>
                {includeBattery ? (
                  <label className="mt-2 block text-sm">
                    <span className="mb-1 block">Capacidad BESS (kWh)</span>
                    <input
                      type="number"
                      className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2"
                      value={batteryKwh}
                      onChange={(e) => setBatteryKwh(Number(e.target.value) || 0)}
                    />
                  </label>
                ) : null}
              </div>

              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={applyLey1715}
                  onChange={(e) => setApplyLey1715(e.target.checked)}
                />
                Proyecto elegible Ley 1715 / 2099
              </label>
            </div>
          </QuoteFold>

          <QuoteFold
            title="Recibo de energía"
            summary={
              consumptionForQuote(energyBill)
                ? `${consumptionForQuote(energyBill).toLocaleString("es-CO")} kWh/mes · $${tariffForQuote(energyBill).toLocaleString("es-CO")}/kWh`
                : "Foto del recibo · lectura automática"
            }
            step={1}
            open={openFolds.recibo}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, recibo: !s.recibo }))
            }
            printHidden
          >
            <EnergyBillPanel
              bill={energyBill}
              peakSunHours={peakSunHours}
              applyLabel="Dimensionar desde el recibo"
              onChange={setEnergyBill}
              onApply={applyEnergyBill}
            />
          </QuoteFold>

          <QuoteFold
            title="Forma de pago"
            summary={
              paymentKind === "two_shot"
                ? `Dos contados · ${advancePercent}/${100 - advancePercent}`
                : paymentKind === "three_shot"
                  ? `Tres contados · ${threeStartPercent}/${threeEquipmentPercent}/${Math.max(0, 100 - threeStartPercent - threeEquipmentPercent)}`
                  : paymentKind === "financed"
                    ? `Financiado ${financedPercent}% · ${financedMonths} meses`
                    : `PPA ${ppaYears} años · $${ppaPricePerKWh}/kWh`
            }
            step={3}
            open={openFolds.pago}
            onToggle={() => setOpenFolds((s) => ({ ...s, pago: !s.pago }))}
          >
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["two_shot", "2 contados"],
                    ["three_shot", "3 contados"],
                    ["financed", "Financiado"],
                    ["ppa", "PPA"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPaymentKind(value)}
                    className={`rounded-lg px-2 py-2 text-sm font-semibold ${
                      paymentKind === value
                        ? "bg-[#1f6b45] text-white"
                        : "bg-[#fbfaf6] ring-1 ring-[#d8d2c4]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {paymentKind === "two_shot" ? (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">
                    Anticipo inicial ({advancePercent}%) · resto {100 - advancePercent}% a
                    la entrega
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={90}
                    className="w-full accent-[#0f3d2e]"
                    value={advancePercent}
                    onChange={(e) => setAdvancePercent(Number(e.target.value))}
                  />
                </label>
              ) : null}

              {paymentKind === "three_shot" ? (
                <>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Anticipo inicial ({threeStartPercent}%)
                    </span>
                    <input
                      type="range"
                      min={10}
                      max={80}
                      className="w-full accent-[#0f3d2e]"
                      value={threeStartPercent}
                      onChange={(e) => {
                        const start = Number(e.target.value);
                        setThreeStartPercent(start);
                        if (start + threeEquipmentPercent > 95) {
                          setThreeEquipmentPercent(Math.max(5, 95 - start));
                        }
                      }}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Entrega de equipos ({threeEquipmentPercent}%)
                    </span>
                    <input
                      type="range"
                      min={5}
                      max={80}
                      className="w-full accent-[#0f3d2e]"
                      value={threeEquipmentPercent}
                      onChange={(e) => {
                        const equip = Number(e.target.value);
                        const maxEquip = Math.max(5, 95 - threeStartPercent);
                        setThreeEquipmentPercent(Math.min(equip, maxEquip));
                      }}
                    />
                  </label>
                  <p className="text-xs text-[#6b6458]">
                    Entrega del proyecto:{" "}
                    {Math.max(0, 100 - threeStartPercent - threeEquipmentPercent)}%
                  </p>
                </>
              ) : null}

              {paymentKind === "financed" ? (
                <>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Porcentaje financiado ({financedPercent}%)
                    </span>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={5}
                      className="w-full accent-[#0f3d2e]"
                      value={financedPercent}
                      onChange={(e) => setFinancedPercent(Number(e.target.value))}
                    />
                    <span className="mt-1 block text-xs text-[#6b6458]">
                      {financedPercent >= 100
                        ? "Se financia el 100%."
                        : `${100 - financedPercent}% de cuota inicial.`}
                    </span>
                  </label>
                  <fieldset>
                    <legend className="mb-2 text-sm font-medium">Plazo</legend>
                    <div className="flex flex-wrap gap-2">
                      {FINANCED_MONTH_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setFinancedMonths(m)}
                          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                            financedMonths === m
                              ? "bg-[#1f6b45] text-white"
                              : "bg-[#fbfaf6] ring-1 ring-[#d8d2c4]"
                          }`}
                        >
                          {m} meses
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Tasa efectiva anual TEA (%)
                    </span>
                    <input
                      type="number"
                      min={0}
                      step={0.1}
                      className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                      value={financedEaPercent}
                      onChange={(e) =>
                        setFinancedEaPercent(Number(e.target.value) || 0)
                      }
                    />
                    <span className="mt-1 block text-xs text-[#6b6458]">
                      0 = cuotas sin intereses.
                    </span>
                  </label>
                </>
              ) : null}

              {paymentKind === "ppa" ? (
                <>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">
                      Plazo del PPA ({ppaYears} años, máx. 25)
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={25}
                      className="w-full accent-[#0f3d2e]"
                      value={ppaYears}
                      onChange={(e) => setPpaYears(Number(e.target.value))}
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block font-medium">Costo del kWh PPA (COP)</span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                      value={ppaPricePerKWh}
                      onChange={(e) =>
                        setPpaPricePerKWh(Number(e.target.value) || 0)
                      }
                    />
                    <span className="mt-1 block text-xs text-[#6b6458]">
                      Tarifa actual del cliente: {copFmt.format(energyTariff)}/kWh. El
                      PPA se calcula con la generación IDEAM.
                    </span>
                  </label>
                </>
              ) : null}
            </div>
          </QuoteFold>

          <QuoteFold
            title="Equipos y cantidades"
            summary={`${qty.panels} paneles · ${qty.inverters} inversor(es)`}
            step={2}
            open={openFolds.equipos}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, equipos: !s.equipos }))
            }
          >
            <p className="text-xs text-[#6d7c74]">
              {aliado
                ? "Ponga en Costo COP lo que usted paga al proveedor. En venta, lo que le cobra al cliente. Las cantidades las sugiere el kWp."
                : "Precio base del inventario, con margen e IVA por línea. Puede agregar o quitar productos; el cliente no ve este desglose."}
            </p>
            <div className="mt-3 rounded-xl border border-[#e4dfd4] bg-white px-3 py-2 text-xs text-[#4d5c55]">
              {qtyLocked ? (
                <>
                  <p>
                    Cantidades fijas: se conservan al guardar y al reabrir. La
                    sugerencia por kWp queda en segundo plano (
                    {liveSuggested.panels} paneles · {liveSuggested.cabling} m
                    cable · {liveSuggested.structure} estructura ·{" "}
                    {liveSuggested.protectionDc} prot. DC ·{" "}
                    {liveSuggested.protectionAc} prot. AC).
                  </p>
                  <button
                    type="button"
                    className="mt-1 font-semibold text-[#1f6b45] underline"
                    onClick={applySuggestion}
                  >
                    Aplicar sugerencia ahora
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Al crear la cotización se sugiere cantidad según kWp y el panel.
                    Si cambia el kWp después, use el botón para recalcular. Editar
                    una cantidad la deja fija.
                  </p>
                  <button
                    type="button"
                    className="mt-1 font-semibold text-[#1f6b45] underline"
                    onClick={applySuggestion}
                  >
                    Aplicar sugerencia ahora
                  </button>
                </>
              )}
            </div>
            <div className="mt-4 space-y-3">
              {quoteLines.map((line) => {
                const item = inventory.find((i) => i.id === line.itemId);
                const saleUnit = saleFromCost(
                  line.costUnitCOP,
                  line.marginPercent
                );
                const saleLine = saleUnit * line.qty;
                const gainUnit = Math.max(0, saleUnit - line.costUnitCOP);
                const gainLine = gainUnit * line.qty;
                const options = (
                  item
                    ? activeInventory.filter((i) => i.category === item.category)
                    : activeInventory
                )
                  .slice()
                  .sort(
                    (a, b) =>
                      a.brand.localeCompare(b.brand, "es") ||
                      (a.model || a.name).localeCompare(b.model || b.name, "es")
                  );
                const open = openEquipKey === line.key;
                const productOpen = lineProductKey === line.key;
                const title = item
                  ? `${item.brand} ${item.model || item.name}`.trim()
                  : "Equipo";
                return (
                  <div
                    key={line.key}
                    className="overflow-hidden rounded-2xl border border-[#e4dfd4] bg-[#fbfaf6] text-sm"
                  >
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                        aria-expanded={open}
                        onClick={() => {
                          setOpenEquipKey(open ? null : line.key);
                          if (open) setLineProductKey(null);
                        }}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-[#12241c]">
                            {title}
                          </span>
                          <span className="block truncate text-xs text-[#6d7c74]">
                            {item
                              ? categoryLabel(item.category, customCats)
                              : "Equipo"}{" "}
                            · {line.qty} {item?.unit || "und"} ·{" "}
                            {copFmt.format(saleUnit)}
                          </span>
                        </span>
                        <span aria-hidden className="text-[#6d7c74]">
                          {open ? "▴" : "▾"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="shrink-0 text-xs font-medium text-[#9a3b2f] underline"
                        onClick={() => {
                          setQuoteLines((rows) =>
                            rows.filter((r) => r.key !== line.key)
                          );
                          setOpenEquipKey((current) =>
                            current === line.key ? null : current
                          );
                        }}
                      >
                        Quitar
                      </button>
                    </div>
                    {open ? (
                    <div className="border-t border-[#e4dfd4] px-3 py-3">
                    <div className="text-sm">
                      <span className="mb-1 block font-medium">Producto</span>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-left"
                        aria-expanded={productOpen}
                        onClick={() =>
                          setLineProductKey(productOpen ? null : line.key)
                        }
                      >
                        <span className={item ? "text-[#12241c]" : "text-[#6d7c74]"}>
                          {item
                            ? `${item.brand} · ${item.model || item.name}`
                            : "Seleccionar…"}
                        </span>
                        <span aria-hidden className="text-[#6d7c74]">
                          {productOpen ? "▴" : "▾"}
                        </span>
                      </button>
                      {productOpen ? (
                        <ul className="mt-1 max-h-56 space-y-1 overflow-y-auto rounded-xl border border-[#e6e0d4] bg-white px-2 py-2">
                          {options.map((opt) => {
                            const selected = opt.id === line.itemId;
                            return (
                              <li key={opt.id}>
                                <button
                                  type="button"
                                  className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                                    selected
                                      ? "bg-[#0f3d2e] font-medium text-white"
                                      : "text-[#12241c] hover:bg-[#f7f4ee]"
                                  }`}
                                  onClick={() => {
                                    setQuoteLines((rows) =>
                                      rows.map((r) =>
                                        r.key === line.key
                                          ? lineFromItem(line.key, opt, r.qty)
                                          : r
                                      )
                                    );
                                    setLineProductKey(null);
                                  }}
                                >
                                  {opt.brand} · {opt.model || opt.name}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : null}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">
                          Cant. ({item?.unit || "und"})
                        </span>
                        <input
                          type="number"
                          min={0}
                          className="w-full rounded-xl border border-[#d8d2c4] bg-white px-2 py-2"
                          value={line.qty}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            lockQuantities(true);
                            setQuoteLines((rows) => {
                              const next = rows.map((r) =>
                                r.key === line.key ? { ...r, qty: n } : r
                              );
                              quoteLinesRef.current = next;
                              if (editingQuoteId.current) {
                                putQuoteLines(editingQuoteId.current, next);
                              }
                              return next;
                            });
                          }}
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Costo COP</span>
                        <input
                          type="number"
                          min={0}
                          className="w-full rounded-xl border border-[#d8d2c4] bg-white px-2 py-2"
                          value={line.costUnitCOP}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            setQuoteLines((rows) =>
                              rows.map((r) =>
                                r.key === line.key ? { ...r, costUnitCOP: n } : r
                              )
                            );
                          }}
                        />
                        {item && item.priceCOP !== line.costUnitCOP ? (
                          <button
                            type="button"
                            className="mt-1 text-[11px] text-[#1f6b45] underline"
                            onClick={() =>
                              setQuoteLines((rows) =>
                                rows.map((r) =>
                                  r.key === line.key
                                    ? { ...r, costUnitCOP: item.priceCOP }
                                    : r
                                )
                              )
                            }
                          >
                            Base {copFmt.format(item.priceCOP)}
                          </button>
                        ) : (
                          <span className="mt-1 block text-[11px] text-[#6b6458]">
                            Precio inventario
                          </span>
                        )}
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Ganancia %</span>
                        <input
                          type="number"
                          min={0}
                          step={0.1}
                          className="w-full rounded-xl border border-[#d8d2c4] bg-white px-2 py-2"
                          value={line.marginPercent}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            setQuoteLines((rows) =>
                              rows.map((r) =>
                                r.key === line.key ? { ...r, marginPercent: n } : r
                              )
                            );
                          }}
                        />
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">
                          Aumento / und
                        </span>
                        <input
                          type="number"
                          min={0}
                          className="w-full rounded-xl border border-[#1f6b45]/35 bg-[#e8f6ee] px-2 py-2 font-medium"
                          value={gainUnit}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            setQuoteLines((rows) =>
                              rows.map((r) =>
                                r.key === line.key
                                  ? {
                                      ...r,
                                      marginPercent: marginFromSale(
                                        r.costUnitCOP,
                                        r.costUnitCOP + n
                                      ),
                                    }
                                  : r
                              )
                            );
                          }}
                        />
                        <span className="mt-1 block text-[11px] text-[#1f6b45]">
                          Venta − costo · línea {copFmt.format(gainLine)}
                        </span>
                      </label>
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">
                          Venta / und
                        </span>
                        <input
                          type="number"
                          min={0}
                          className="w-full rounded-xl border border-[#1f6b45]/35 bg-[#e8f6ee] px-2 py-2 font-medium"
                          value={saleUnit}
                          onChange={(e) => {
                            const n = Math.max(0, Number(e.target.value) || 0);
                            setQuoteLines((rows) =>
                              rows.map((r) =>
                                r.key === line.key
                                  ? {
                                      ...r,
                                      marginPercent: marginFromSale(
                                        r.costUnitCOP,
                                        n
                                      ),
                                    }
                                  : r
                              )
                            );
                          }}
                        />
                        <span className="mt-1 block text-[11px] text-[#1f6b45]">
                          Costo + {numFmt.format(line.marginPercent)}% · línea{" "}
                          {copFmt.format(saleLine)}
                        </span>
                      </label>
                      <label className="flex items-end gap-2 pb-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={line.applyIva}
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
                        IVA 19%
                      </label>
                    </div>
                    </div>
                    ) : null}
                  </div>
                );
              })}
              {quoteLines.length ? (
                <div className="grid gap-2 rounded-2xl border border-[#1f6b45]/30 bg-[#e8f6ee] px-3 py-3 text-sm sm:grid-cols-3">
                  <p>
                    <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                      Total costo
                    </span>
                    <span className="font-semibold text-[#12241c]">
                      {copFmt.format(equiposTotals.cost)}
                    </span>
                  </p>
                  <p>
                    <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                      Total venta
                    </span>
                    <span className="font-semibold text-[#12241c]">
                      {copFmt.format(equiposTotals.sale)}
                    </span>
                  </p>
                  <p>
                    <span className="block text-[11px] font-semibold tracking-wide text-[#4d5c55] uppercase">
                      Total ganancia
                    </span>
                    <span className="font-semibold text-[#1f6b45]">
                      {copFmt.format(equiposTotals.gain)}
                    </span>
                  </p>
                </div>
              ) : null}
              <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-dashed border-[#d8d2c4] p-3">
                <label className="min-w-[160px] flex-1 text-sm">
                  <span className="mb-1 block font-medium">Buscar</span>
                  <input
                    className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2"
                    value={addItemQuery}
                    onChange={(e) => setAddItemQuery(e.target.value)}
                    placeholder="Marca, modelo o tipo…"
                  />
                </label>
                <div
                  ref={addMenuRef}
                  className="relative min-w-[220px] flex-[2] text-sm"
                >
                  <span className="mb-1 block font-medium">Producto</span>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-left"
                    aria-expanded={addMenuOpen}
                    aria-haspopup="listbox"
                    onClick={() => setAddMenuOpen((open) => !open)}
                  >
                    <span className={selectedAddItem ? "text-[#12241c]" : "text-[#6d7c74]"}>
                      {addProductLabel}
                    </span>
                    <span aria-hidden className="text-[#6d7c74]">
                      {addMenuOpen ? "▴" : "▾"}
                    </span>
                  </button>
                  {addMenuOpen ? (
                    <div className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border border-[#e6e0d4] bg-white shadow-lg">
                      {addInventoryGroups.length === 0 ? (
                        <p className="px-3 py-3 text-sm text-[#6d7c74]">
                          Sin coincidencias
                        </p>
                      ) : (
                        addInventoryGroups.map((group) => {
                          const open = addCategory === group.id;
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
                                  setAddCategory(open ? null : group.id)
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
                                  {group.items.map((opt) => {
                                    const selected = addItemId === opt.id;
                                    return (
                                      <li key={opt.id}>
                                        <button
                                          type="button"
                                          className={`w-full rounded-lg px-3 py-2 text-left text-sm ${
                                            selected
                                              ? "bg-[#0f3d2e] font-medium text-white"
                                              : "text-[#12241c] hover:bg-white"
                                          }`}
                                          onClick={() => {
                                            setAddItemId(opt.id);
                                            setAddMenuOpen(false);
                                          }}
                                        >
                                          {opt.brand} · {opt.model || opt.name}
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
                  className="rounded-xl bg-[#0f3d2e] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                  disabled={!addItemId}
                  onClick={() => {
                    const item = inventory.find((i) => i.id === addItemId);
                    if (!item) return;
                    const key = `extra-${item.id}-${Date.now()}`;
                    setQuoteLines((rows) => [
                      ...rows,
                      lineFromItem(key, item, 1),
                    ]);
                    setOpenEquipKey(key);
                    setAddItemId("");
                    setAddMenuOpen(false);
                  }}
                >
                  Agregar producto
                </button>
              </div>
            </div>
          </QuoteFold>

          {aliado ? (
          <QuoteFold
            title="Instalación Genera"
            summary={`${copFmt.format(engineeringCostCOP)} · ${installBand?.label ?? ""}`}
            step={2}
            open={openFolds.ingenieria}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, ingenieria: !s.ingenieria }))
            }
          >
            <p className="text-xs text-[#6d7c74]">
              Mano de obra Genera: tarifa por kWp (mínimo{" "}
              {installConfig.minBillableKwp} kWp), herramienta, viaje y ARL.
              {installBand
                ? ` Franja ${installBand.label} · ${copFmt.format(installBand.copPerKwp)} / kWp.`
                : ""}
            </p>
            <div className="mt-3">
              <p className="mb-1 text-sm font-medium">Viaje / movilización</p>
              <div className="flex flex-wrap gap-2">
                {installConfig.trips.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setAliadoTrip(t.id);
                      setInstallLocked(false);
                    }}
                    className={`rounded-xl px-3 py-2 text-left text-xs ${
                      aliadoTrip === t.id
                        ? "bg-[#0f2a1f] text-white"
                        : "bg-white ring-1 ring-[#d8d2c4]"
                    }`}
                  >
                    <span className="block font-semibold">{t.label}</span>
                    <span className={aliadoTrip === t.id ? "text-[#c9d7cf]" : "text-[#6d7c74]"}>
                      {t.hint} · {copFmt.format(t.cop)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <ul className="mt-3 space-y-1 rounded-xl bg-[#f7f4ee] px-3 py-2 text-xs text-[#4d5c55]">
              <li>
                Mano de obra{" "}
                {installPlan.billableKwp !== installPlan.kwp
                  ? `(se cobra como ${installPlan.billableKwp} kWp)`
                  : `(${numFmt.format(installPlan.kwp)} kWp)`}
                : {copFmt.format(installPlan.laborCOP)}
              </li>
              <li>
                Herramienta ({copFmt.format(installConfig.toolCopPerKwp)} / kWp):{" "}
                {copFmt.format(installPlan.toolsCOP)}
              </li>
              <li>
                Viaje {installPlan.trip.label}: {copFmt.format(installPlan.tripCOP)}
              </li>
              <li>ARL del proyecto: {copFmt.format(installPlan.arlCOP)}</li>
              <li className="font-semibold text-[#12241c]">
                Total a Genera: {copFmt.format(installPlan.totalCOP)}
              </li>
            </ul>
            <p className="mt-2 text-[11px] text-[#6d7c74]">
              Piso de gente (no se cobra aparte): {installPlan.crew.technicians}{" "}
              personas × {installPlan.crew.days} días ×{" "}
              {copFmt.format(installConfig.dailyWageCOP)} ={" "}
              {copFmt.format(installPlan.jornalesCOP)} + ARL. Si ese piso se
              acerca al total, la tarifa queda justa.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Lo que paga a Genera (COP)
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={engineeringCostCOP}
                  onChange={(e) => {
                    setInstallLocked(true);
                    const n = Math.max(0, Number(e.target.value) || 0);
                    setEngineeringCostCOP(n);
                    if (engineeringSaleCOP < n) setEngineeringSaleCOP(n);
                  }}
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Lo que cobra al cliente (COP)
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={engineeringSaleCOP}
                  onChange={(e) => {
                    setInstallLocked(true);
                    setEngineeringSaleCOP(Math.max(0, Number(e.target.value) || 0));
                  }}
                />
              </label>
            </div>
            {engineeringSaleCOP < engineeringCostCOP ? (
              <p className="mt-2 text-sm text-[#9a5b00]">
                La venta al cliente está por debajo de lo que cuesta la
                instalación. El presupuesto queda corto.
              </p>
            ) : null}
            {engineeringCostCOP < suggestedInstall ? (
              <p className="mt-2 text-sm text-[#9a5b00]">
                Está por debajo del sugerido de Genera. Confirme con Camilo
                antes de comprometer la obra.
              </p>
            ) : null}
            <button
              type="button"
              className="mt-2 text-xs font-semibold text-[#1f6b45] underline"
              onClick={() => {
                setInstallLocked(false);
                setEngineeringCostCOP(suggestedInstall);
                setEngineeringSaleCOP(suggestedInstall);
              }}
            >
              Volver al sugerido
            </button>
            <p className="mt-3 text-sm font-medium text-[#12241c]">
              Precio al cliente: {copFmt.format(quote.totalCapexCOP)}
              {systemKwp > 0
                ? ` · ${copFmt.format(Math.round(quote.totalCapexCOP / systemKwp))} / kWp`
                : ""}
            </p>
          </QuoteFold>
          ) : (
          <>
          <QuoteFold
            title="Ingeniería y cuadrilla"
            summary={`${quote.addons.filter((a) => a.enabled).length} partidas · ${technicians} técnicos`}
            step={2}
            open={openFolds.ingenieria}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, ingenieria: !s.ingenieria }))
            }
          >
            <p className="text-xs text-[#6d7c74]">
              Prende o apaga cada partida. El valor se sugiere por kWp, personas o
              días; puedes editarlo. El cliente ve el total, no este desglose.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Técnicos en obra</span>
                <input
                  type="number"
                  min={0}
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={technicians}
                  onChange={(e) =>
                    setTechnicians(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Jornal diario bruto (COP)</span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={dailyWageCOP}
                  onChange={(e) =>
                    setDailyWageCOP(Math.max(0, Number(e.target.value) || 0))
                  }
                />
                <span className="mt-1 block text-[11px] text-[#6d7c74]">
                  Días = ejecución ({executionDays}). Costo cargado ×{" "}
                  {numFmt.format(quote.labor.factor)}.
                </span>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  % ganancia servicios
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={laborMarginPercent}
                  onChange={(e) =>
                    setLaborMarginPercent(Number(e.target.value) || 0)
                  }
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Venta cuadrilla al cliente (0 = auto)
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={laborSaleCOP}
                  onChange={(e) =>
                    setLaborSaleCOP(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
            </div>
            <div className="mt-3 rounded-xl bg-[#fbfaf6] px-3 py-2 text-xs text-[#4d5c55]">
              <p>
                Salario: {copFmt.format(quote.labor.salaryBaseCOP)} · Prestaciones:{" "}
                {copFmt.format(quote.labor.prestacionesCOP)} · Aportes (pensión,
                caja, ARL
                {taxConfig.applyExoneracion114 ? "" : ", salud, SENA, ICBF"}):{" "}
                {copFmt.format(quote.labor.aportesCOP)}
                {quote.labor.auxilioCOP > 0
                  ? ` · Auxilio transporte: ${copFmt.format(quote.labor.auxilioCOP)}`
                  : ""}
              </p>
              <p className="mt-1 font-medium">
                Costo real cuadrilla: {copFmt.format(quote.labor.costCOP)} · Se
                cobra: {copFmt.format(quote.labor.saleCOP)}
              </p>
            </div>

            {(
              [
                ["engineering", "Ingeniería y trámites"],
                ["site", "Obra, SST y extras"],
              ] as const
            ).map(([group, heading]) => (
              <div key={group} className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1f6b45]">
                  {heading}
                </p>
                <div className="mt-2 space-y-2">
                  {quote.addons
                    .filter((a) => a.group === group)
                    .map((a) => (
                      <div
                        key={a.id}
                        className={`rounded-xl border px-3 py-2.5 ${
                          a.enabled
                            ? "border-[#1f6b45]/35 bg-white"
                            : "border-[#d8d2c4] bg-[#fbfaf6] opacity-75"
                        }`}
                      >
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={a.enabled}
                            onChange={() =>
                              patchAddon(a.id, { enabled: !a.enabled })
                            }
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-[#12241c]">
                              {a.label}
                            </span>
                            <span className="block text-[11px] text-[#6d7c74]">
                              {a.hint}
                              {a.manual ? " · editado" : ""}
                            </span>
                          </span>
                        </label>
                        {a.id === "overtime" ? (
                          <label className="mt-2 block text-[11px] font-medium">
                            Días extra
                            <input
                              type="number"
                              min={0}
                              className="mt-1 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 py-1.5 text-sm"
                              value={a.extraQty}
                              onChange={(e) =>
                                patchAddon(a.id, {
                                  extraQty: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                  manual: false,
                                })
                              }
                            />
                          </label>
                        ) : null}
                        {a.enabled ? (
                          <div className="mt-2 grid grid-cols-2 gap-2">
                            <label className="text-[11px] font-medium">
                              Costo
                              <input
                                type="number"
                                className="mt-1 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 py-1.5 text-sm"
                                value={a.costCOP}
                                onChange={(e) => {
                                  const cost = Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  );
                                  patchAddon(a.id, {
                                    manual: true,
                                    costCOP: cost,
                                    saleCOP: saleFromCost(
                                      cost,
                                      laborMarginPercent
                                    ),
                                  });
                                }}
                              />
                            </label>
                            <label className="text-[11px] font-medium">
                              Venta
                              <input
                                type="number"
                                className="mt-1 w-full rounded-lg border border-[#d8d2c4] bg-white px-2 py-1.5 text-sm"
                                value={a.saleCOP}
                                onChange={(e) =>
                                  patchAddon(a.id, {
                                    manual: true,
                                    costCOP: a.costCOP,
                                    saleCOP: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  })
                                }
                              />
                            </label>
                          </div>
                        ) : null}
                        {a.enabled && a.manual ? (
                          <button
                            type="button"
                            className="mt-1 text-[11px] font-medium text-[#1f6b45] underline"
                            onClick={() =>
                              patchAddon(a.id, { manual: false })
                            }
                          >
                            Volver al sugerido{" "}
                            {copFmt.format(a.suggestedCostCOP)}
                          </button>
                        ) : null}
                      </div>
                    ))}
                </div>
              </div>
            ))}

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Ajuste ingeniería venta (COP)
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={engineeringSaleCOP}
                  onChange={(e) =>
                    setEngineeringSaleCOP(Math.max(0, Number(e.target.value) || 0))
                  }
                />
                <button
                  type="button"
                  className="mt-1 text-[11px] font-medium text-[#1f6b45] underline"
                  onClick={() => setEngineeringSaleCOP(suggestedEngineering)}
                >
                  12% equipos {copFmt.format(suggestedEngineering)}
                </button>
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Ajuste ingeniería costo (COP)
                </span>
                <input
                  type="number"
                  className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                  value={engineeringCostCOP}
                  onChange={(e) =>
                    setEngineeringCostCOP(Math.max(0, Number(e.target.value) || 0))
                  }
                />
              </label>
            </div>
          </QuoteFold>

          <QuoteFold
            title="Impuestos Colombia (interno)"
            summary={`ICA ${taxConfig.icaComercioPerMil}‰ / ${taxConfig.icaServiciosPerMil}‰ · renta ${taxConfig.rentaPercent}%`}
            step={3}
            open={openFolds.impuestos}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, impuestos: !s.impuestos }))
            }
            printHidden
          >
            <p className="text-xs text-[#6d7c74]">
              ICA es el impuesto municipal real. ReteFuente, ReteICA y ReteIVA las
              retiene el cliente: bajan la caja, no la utilidad (se descuentan en
              la declaración). Renta del 35% se estima sobre la utilidad después
              de ICA. Confirme tasas con su contador; ICA cambia por ciudad.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-full bg-[#0f2a1f] px-3 py-1.5 text-xs text-white"
                onClick={() => {
                  const next = applyCityPreset(taxConfig, clientCity);
                  setTaxConfig(next);
                  saveTaxConfig(next);
                }}
              >
                Usar ICA de {clientCity || "la ciudad"}
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["icaComercioPerMil", "ICA equipos (‰)"],
                  ["icaServiciosPerMil", "ICA servicios (‰)"],
                  ["reteIcaOfIcaPercent", "ReteICA (% del ICA)"],
                  ["reteFuenteBienesPercent", "ReteFuente bienes %"],
                  ["reteFuenteServiciosPercent", "ReteFuente servicios %"],
                  ["reteIvaPercent", "ReteIVA % del IVA"],
                  ["rentaPercent", "Renta sociedades %"],
                  ["smmlvCOP", "SMMLV (COP)"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block text-sm">
                  <span className="mb-1 block font-medium">{label}</span>
                  <input
                    type="number"
                    step="any"
                    className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                    value={taxConfig[key]}
                    onChange={(e) => {
                      const next = {
                        ...taxConfig,
                        [key]: Number(e.target.value) || 0,
                      };
                      setTaxConfig(next);
                      saveTaxConfig(next);
                    }}
                  />
                </label>
              ))}
            </div>
            <fieldset className="mt-3">
              <legend className="mb-1 text-sm font-medium">ARL cuadrilla</legend>
              <div className="flex flex-wrap gap-1">
                {(["I", "II", "III", "IV", "V"] as const).map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => {
                      const next = { ...taxConfig, arlClass: cls };
                      setTaxConfig(next);
                      saveTaxConfig(next);
                    }}
                    className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                      taxConfig.arlClass === cls
                        ? "bg-[#1f6b45] text-white"
                        : "bg-[#fbfaf6] ring-1 ring-[#d8d2c4]"
                    }`}
                  >
                    Clase {cls}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-[#6d7c74]">
                Instalación en altura / cubierta suele ser IV o V.
              </p>
            </fieldset>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={taxConfig.applyExoneracion114}
                onChange={(e) => {
                  const next = {
                    ...taxConfig,
                    applyExoneracion114: e.target.checked,
                  };
                  setTaxConfig(next);
                  saveTaxConfig(next);
                }}
              />
              Exoneración art. 114-1 (sin salud/SENA/ICBF si salario menor a 10 SMMLV)
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={clientWithholds}
                onChange={(e) => setClientWithholds(e.target.checked)}
              />
              Cliente agente retenedor (ReteFuente y ReteICA)
            </label>
            <label className="mt-2 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={clientGranContribuyente}
                onChange={(e) => setClientGranContribuyente(e.target.checked)}
              />
              Cliente gran contribuyente (ReteIVA)
            </label>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">
                Utilidad neta mínima que quiere ganar (COP)
              </span>
              <input
                type="number"
                className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                value={targetNetProfitCOP}
                onChange={(e) =>
                  setTargetNetProfitCOP(Math.max(0, Number(e.target.value) || 0))
                }
              />
              <span className="mt-1 block text-[11px] text-[#6d7c74]">
                0 = 12% sobre costos. El sistema calcula el piso de venta.
              </span>
            </label>
          </QuoteFold>

          <QuoteFold
            title="Costeo y utilidad"
            kicker="Solo interno · no va al cliente"
            summary={`Neto ${copFmt.format(quote.pl.netProfitCOP)} · cliente ${copFmt.format(quote.pl.totalClientCOP)}`}
            step={3}
            open={openFolds.costeo}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, costeo: !s.costeo }))
            }
            dark
            printHidden
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[#8aa398]">
                  <tr>
                    <th className="py-1 pr-2 font-medium">Ítem</th>
                    <th className="py-1 pr-2 font-medium">Cant.</th>
                    <th className="py-1 pr-2 font-medium">Costo</th>
                    <th className="py-1 pr-2 font-medium">%</th>
                    <th className="py-1 pr-2 font-medium">Venta</th>
                    <th className="py-1 font-medium">IVA</th>
                  </tr>
                </thead>
                <tbody>
                  {quote.lines.map((line) => (
                    <tr key={line.key} className="border-t border-[#1f4636]">
                      <td className="py-1.5 pr-2">{line.label}</td>
                      <td className="py-1.5 pr-2">
                        {line.qty} {line.unit}
                      </td>
                      <td className="py-1.5 pr-2">{copFmt.format(line.costTotalCOP)}</td>
                      <td className="py-1.5 pr-2">{line.marginPercent}%</td>
                      <td className="py-1.5 pr-2">{copFmt.format(line.saleTotalCOP)}</td>
                      <td className="py-1.5">{copFmt.format(line.ivaTotalCOP)}</td>
                    </tr>
                  ))}
                  {engineeringSaleCOP > 0 || engineeringCostCOP > 0 ? (
                    <tr className="border-t border-[#1f4636]">
                      <td className="py-1.5 pr-2">Ajuste ingeniería</td>
                      <td className="py-1.5 pr-2">1 gl</td>
                      <td className="py-1.5 pr-2">
                        {copFmt.format(engineeringCostCOP)}
                      </td>
                      <td className="py-1.5 pr-2">
                        {engineeringSaleCOP
                          ? numFmt.format(
                              ((engineeringSaleCOP - engineeringCostCOP) /
                                engineeringSaleCOP) *
                                100
                            )
                          : 0}
                        %
                      </td>
                      <td className="py-1.5 pr-2">
                        {copFmt.format(engineeringSaleCOP)}
                      </td>
                      <td className="py-1.5">
                        {copFmt.format(
                          chargeIva
                            ? Math.round(engineeringSaleCOP * IVA_RATE)
                            : 0
                        )}
                      </td>
                    </tr>
                  ) : null}
                  {quote.addons
                    .filter((a) => a.enabled && a.group === "engineering")
                    .map((a) => (
                      <tr key={a.id} className="border-t border-[#1f4636]">
                        <td className="py-1.5 pr-2">{a.label}</td>
                        <td className="py-1.5 pr-2">1 gl</td>
                        <td className="py-1.5 pr-2">
                          {copFmt.format(a.costCOP)}
                        </td>
                        <td className="py-1.5 pr-2">
                          {a.saleCOP
                            ? numFmt.format(
                                ((a.saleCOP - a.costCOP) / a.saleCOP) * 100
                              )
                            : 0}
                          %
                        </td>
                        <td className="py-1.5 pr-2">
                          {copFmt.format(a.saleCOP)}
                        </td>
                        <td className="py-1.5">
                          {copFmt.format(
                            chargeIva ? Math.round(a.saleCOP * IVA_RATE) : 0
                          )}
                        </td>
                      </tr>
                    ))}
                  <tr className="border-t border-[#1f4636]">
                    <td className="py-1.5 pr-2">Cuadrilla</td>
                    <td className="py-1.5 pr-2">
                      {quote.labor.technicians} × {quote.labor.days} d
                    </td>
                    <td className="py-1.5 pr-2">
                      {copFmt.format(quote.labor.costCOP)}
                    </td>
                    <td className="py-1.5 pr-2">
                      {quote.labor.saleCOP
                        ? numFmt.format(
                            ((quote.labor.saleCOP - quote.labor.costCOP) /
                              quote.labor.saleCOP) *
                              100
                          )
                        : 0}
                      %
                    </td>
                    <td className="py-1.5 pr-2">
                      {copFmt.format(quote.labor.saleCOP)}
                    </td>
                    <td className="py-1.5">{copFmt.format(quote.labor.ivaCOP)}</td>
                  </tr>
                  {quote.transportCostCOP > 0 ? (
                    <tr className="border-t border-[#1f4636]">
                      <td className="py-1.5 pr-2">Transporte</td>
                      <td className="py-1.5 pr-2">1 gl</td>
                      <td className="py-1.5 pr-2">
                        {copFmt.format(quote.transportCostCOP)}
                      </td>
                      <td className="py-1.5 pr-2">0%</td>
                      <td className="py-1.5 pr-2">
                        {copFmt.format(quote.transportSaleCOP)}
                      </td>
                      <td className="py-1.5">
                        {copFmt.format(quote.transportIvaCOP)}
                      </td>
                    </tr>
                  ) : null}
                  {quote.addons
                    .filter((a) => a.enabled && a.group === "site")
                    .map((a) => (
                      <tr key={a.id} className="border-t border-[#1f4636]">
                        <td className="py-1.5 pr-2">{a.label}</td>
                        <td className="py-1.5 pr-2">
                          {a.id === "overtime" ? `${a.extraQty} d` : "1 gl"}
                        </td>
                        <td className="py-1.5 pr-2">
                          {copFmt.format(a.costCOP)}
                        </td>
                        <td className="py-1.5 pr-2">
                          {a.saleCOP
                            ? numFmt.format(
                                ((a.saleCOP - a.costCOP) / a.saleCOP) * 100
                              )
                            : 0}
                          %
                        </td>
                        <td className="py-1.5 pr-2">
                          {copFmt.format(a.saleCOP)}
                        </td>
                        <td className="py-1.5">
                          {copFmt.format(
                            chargeIva ? Math.round(a.saleCOP * IVA_RATE) : 0
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-[#d4b46a] text-sm font-semibold text-white">
                    <td className="py-2 pr-2">Total</td>
                    <td className="py-2 pr-2" />
                    <td className="py-2 pr-2">
                      {copFmt.format(costeoTotals.cost)}
                    </td>
                    <td className="py-2 pr-2" />
                    <td className="py-2 pr-2">
                      {copFmt.format(costeoTotals.sale)}
                    </td>
                    <td className="py-2">
                      {copFmt.format(costeoTotals.iva)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-sm text-[#c9d7cf]">
              <div className="space-y-1">
                <p className="text-[10px] font-semibold tracking-wide text-[#d4b46a] uppercase">
                  Qué se cobra
                </p>
                <p>Equipos: {copFmt.format(quote.pl.saleEquipmentCOP)}</p>
                <p>Ingeniería: {copFmt.format(quote.pl.saleEngineeringCOP)}</p>
                <p>Cuadrilla: {copFmt.format(quote.pl.saleLaborCOP)}</p>
                <p>Transporte: {copFmt.format(quote.pl.saleTransportCOP)}</p>
                <p>Subtotal: {copFmt.format(quote.pl.saleNetCOP)}</p>
                <p>IVA: {copFmt.format(quote.pl.ivaCOP)}</p>
                <p className="font-semibold text-white">
                  Total cliente: {copFmt.format(quote.pl.totalClientCOP)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-[10px] font-semibold tracking-wide text-[#d4b46a] uppercase">
                  En qué sale
                </p>
                <p>Costo equipos: {copFmt.format(quote.pl.costEquipmentCOP)}</p>
                <p>Costo ingeniería: {copFmt.format(quote.pl.costEngineeringCOP)}</p>
                <p>Costo cuadrilla: {copFmt.format(quote.pl.costLaborCOP)}</p>
                <p>Transporte: {copFmt.format(quote.pl.costTransportCOP)}</p>
                <p>Logística ({overheadPercent}%): {copFmt.format(quote.pl.overheadCOP)}</p>
                <p className="font-medium text-white">
                  Costo total: {copFmt.format(quote.pl.totalCostCOP)}
                </p>
                <p>Utilidad bruta: {copFmt.format(quote.pl.grossProfitCOP)}</p>
              </div>
            </div>
            <div className="mt-4 rounded-xl bg-[#0a1f17] p-3 text-sm">
              <p className="text-[10px] font-semibold tracking-wide text-[#d4b46a] uppercase">
                Impuestos y caja
              </p>
              <div className="mt-2 grid gap-1 text-[#c9d7cf] sm:grid-cols-2">
                <p>
                  ICA equipos ({taxConfig.icaComercioPerMil}‰):{" "}
                  {copFmt.format(quote.pl.taxes.icaBienesCOP)}
                </p>
                <p>
                  ICA servicios ({taxConfig.icaServiciosPerMil}‰):{" "}
                  {copFmt.format(quote.pl.taxes.icaServiciosCOP)}
                </p>
                <p>ICA a pagar: {copFmt.format(quote.pl.taxes.icaCOP)}</p>
                <p>ReteICA (caja): {copFmt.format(quote.pl.taxes.reteIcaCOP)}</p>
                <p>
                  ReteFuente bienes: {copFmt.format(quote.pl.taxes.reteFuenteBienesCOP)}
                </p>
                <p>
                  ReteFuente servicios:{" "}
                  {copFmt.format(quote.pl.taxes.reteFuenteServiciosCOP)}
                </p>
                <p>ReteIVA (caja): {copFmt.format(quote.pl.taxes.reteIvaCOP)}</p>
                <p>
                  Renta {taxConfig.rentaPercent}%:{" "}
                  {copFmt.format(quote.pl.taxes.rentaCOP)}
                </p>
              </div>
              <p className="mt-3 text-base font-semibold text-white">
                Ganancia neta: {copFmt.format(quote.pl.netProfitCOP)} (
                {numFmt.format(quote.pl.netMarginPercent)}%)
              </p>
              <p className="mt-1 text-xs text-[#8aa398]">
                El cliente paga {copFmt.format(quote.pl.totalClientCOP)} y retiene{" "}
                {copFmt.format(quote.pl.taxes.withholdingsCOP)}. Caja que entra:{" "}
                {copFmt.format(quote.pl.cashFromClientCOP)}. Después de costos e IVA
                a DIAN: {copFmt.format(quote.pl.cashAfterCostsCOP)}.
              </p>
              <p className="mt-2 text-sm text-[#e8d9a8]">
                Directriz: para ganar al menos{" "}
                {copFmt.format(
                  targetNetProfitCOP || Math.round(quote.pl.totalCostCOP * 0.12)
                )}{" "}
                netos, el subtotal de venta no debería bajar de{" "}
                <span className="font-semibold">
                  {copFmt.format(quote.pl.minSaleForTargetNetCOP)}
                </span>
                {quote.pl.saleNetCOP < quote.pl.minSaleForTargetNetCOP
                  ? " — hoy está por debajo; suba ingeniería, cuadrilla o márgenes de estructura/cable."
                  : " — esta cotización sí cubre el piso."}
              </p>
            </div>
            <div className="mt-4 space-y-2">
              <p className="text-[10px] font-semibold tracking-wide text-[#d4b46a] uppercase">
                A qué sí subir precio (y a qué no)
              </p>
              {quote.tactics.map((t) => (
                <div
                  key={t.category}
                  className="rounded-lg bg-[#0a1f17] px-3 py-2 text-xs"
                >
                  <p className="font-semibold text-white">
                    {t.label}: {numFmt.format(t.currentPercent)}%{" "}
                    <span className="font-normal text-[#8aa398]">
                      (banda {t.minPercent}–{t.maxPercent}%)
                    </span>{" "}
                    {t.status === "bajo"
                      ? "· bajo"
                      : t.status === "alto"
                        ? "· alto"
                        : "· ok"}
                    {t.canRaise ? " · puede subir" : ""}
                  </p>
                  <p className="mt-0.5 text-[#c9d7cf]">{t.advice}</p>
                </div>
              ))}
            </div>
          </QuoteFold>
          </>
          )}

          <QuoteFold
            title="Garantías del sistema"
            summary={warrantySummary(warranties, includeBattery)}
            step={4}
            open={openFolds.garantias}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, garantias: !s.garantias }))
            }
            printHidden
          >
            <p className="text-xs text-[#6d7c74]">
              Este texto aparece al final de la cotización comercial. Cambie años,
              detalle o quite partidas. Lo que edite aquí es lo que ve el cliente.
            </p>
            <div className="mt-4 space-y-3">
              {warranties.items.map((item) => {
                const hiddenBattery =
                  !includeBattery && item.id === "batteries";
                return (
                  <div
                    key={item.id}
                    className={`rounded-xl border px-3 py-3 ${
                      hiddenBattery
                        ? "border-[#eee9de] bg-[#f7f4ee] opacity-60"
                        : "border-[#ddd6c8] bg-[#fbfaf6]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={(e) =>
                            patchWarranty(item.id, {
                              enabled: e.target.checked,
                            })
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
                    {hiddenBattery ? (
                      <p className="mt-1 text-[11px] text-[#6d7c74]">
                        Esta partida no se muestra mientras el sistema no tenga
                        baterías.
                      </p>
                    ) : null}
                    <div className="mt-2 grid gap-2 sm:grid-cols-[1.4fr_0.6fr]">
                      <label className="block text-sm">
                        <span className="mb-1 block font-medium">Concepto</span>
                        <input
                          className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5"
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
                          className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5"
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
                        className="w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5"
                        value={item.detail}
                        placeholder="fábrica, corrosión, ≥80%…"
                        onChange={(e) =>
                          patchWarranty(item.id, { detail: e.target.value })
                        }
                      />
                    </label>
                  </div>
                );
              })}
            </div>
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium">
                Nota adicional de garantías
              </span>
              <textarea
                rows={3}
                className="w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5"
                value={warranties.notes}
                placeholder="Condiciones, exclusiones o cobertura extra para este proyecto."
                onChange={(e) =>
                  setWarranties((w) => ({ ...w, notes: e.target.value }))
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
                onClick={() => setWarranties(cloneWarranties())}
                className="rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-sm"
              >
                Restaurar valores GENERA
              </button>
              <button
                type="button"
                onClick={() => {
                  saveCompanyWarranties(warranties);
                  setWarrantyFlash(
                    "Estas garantías quedan como estándar en cotizaciones nuevas."
                  );
                  window.setTimeout(() => setWarrantyFlash(""), 3500);
                }}
                className="rounded-xl border border-[#1f6b45] bg-[#e8f6ee] px-3 py-2 text-sm text-[#1f6b45]"
              >
                Usar en cotizaciones nuevas
              </button>
            </div>
            {warrantyFlash ? (
              <p className="mt-2 text-sm text-[#1f6b45]">{warrantyFlash}</p>
            ) : null}
          </QuoteFold>

          <QuoteFold
            title="Bonos y compromisos Genera Solutions SAS"
            summary={`${bonusIds.length} de ${GENERA_BONUSES.length} encendidos`}
            step={4}
            open={openFolds.bonos}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, bonos: !s.bonos }))
            }
            printHidden
          >
            <p className="text-xs text-[#6d7c74]">
              Encienda solo lo que va en esta cotización. Los documentos (manual,
              explicación, factura y certificado) se arman con los equipos de
              este proyecto. No hace falta adjuntar fichas aquí: si el inventario
              ya tiene URL o PDF del fabricante, el manual las enlaza.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl border border-[#d8d2c4] bg-white px-3 py-1.5 text-xs"
                onClick={() => setBonusIds(defaultBonusIds())}
              >
                Encender todos
              </button>
              <button
                type="button"
                className="rounded-xl border border-[#d8d2c4] bg-white px-3 py-1.5 text-xs"
                onClick={() => setBonusIds([])}
              >
                Apagar todos
              </button>
            </div>
            <div className="mt-4 grid gap-2">
              {GENERA_BONUSES.map((bonus) => {
                const on = bonusIds.includes(bonus.id);
                return (
                  <div
                    key={bonus.id}
                    className={`rounded-xl border px-3 py-3 ${
                      on
                        ? "border-[#1f6b45]/35 bg-[#e8f6ee]"
                        : "border-[#ddd6c8] bg-[#fbfaf6] opacity-70"
                    }`}
                  >
                    <Toggle
                      checked={on}
                      onChange={(next) =>
                        setBonusIds((ids) =>
                          next
                            ? [...ids, bonus.id]
                            : ids.filter((id) => id !== bonus.id)
                        )
                      }
                      label={bonus.title}
                      description={bonus.tagline}
                    />
                    <p className="mt-2 text-xs leading-5 text-[#4d5c55]">
                      {bonus.description}
                    </p>
                    {on && bonus.document && liveProposal ? (
                      <button
                        type="button"
                        className="mt-2 text-sm font-medium text-[#1f6b45] underline"
                        onClick={() => {
                          saveProposal(liveProposal);
                          window.open(
                            `/propuesta/epc/${liveProposal.id}/${bonus.document!.slug}`,
                            "_blank",
                            "noopener,noreferrer"
                          );
                        }}
                      >
                        {bonus.document.cta}
                        {bonus.document.moment === "handover"
                          ? " · se entrega al finalizar"
                          : " · para enviar con la cotización"}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </QuoteFold>

          <QuoteFold
            title="Panel de control · Propuesta"
            summary="TIR, ROI, Ley 1715 y gráficos para el cliente"
            step={4}
            open={openFolds.propuesta}
            onToggle={() =>
              setOpenFolds((s) => ({ ...s, propuesta: !s.propuesta }))
            }
            printHidden
          >
            <p className="text-xs text-[#6d7c74]">
              Interruptores ACTIVABLE / DESACTIVABLE para personalizar la vista del cliente
            </p>
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <Toggle
                checked={toggles.showTir}
                onChange={(v) => updateToggle("showTir", v)}
                label="Mostrar TIR"
                description="Tasa Interna de Retorno"
              />
              <Toggle
                checked={toggles.showRoiPayback}
                onChange={(v) => updateToggle("showRoiPayback", v)}
                label="Mostrar ROI y Payback"
                description="Retorno y recuperación de inversión"
              />
              <Toggle
                checked={toggles.showDeductionLey1715}
                onChange={(v) => updateToggle("showDeductionLey1715", v)}
                label="Deducción de Renta Ley 1715 (50%)"
                description="Beneficio tributario en renta"
              />
              <Toggle
                checked={toggles.showIvaAranceles}
                onChange={(v) => updateToggle("showIvaAranceles", v)}
                label="Exención de IVA y Aranceles"
                description="Beneficios aduaneros / IVA"
              />
              <Toggle
                checked={toggles.showDepreciacion}
                onChange={(v) => updateToggle("showDepreciacion", v)}
                label="Depreciación Acelerada"
                description="Activos en 5 años"
              />
              <Toggle
                checked={Boolean(toggles.showPricePerKwp)}
                onChange={(v) => updateToggle("showPricePerKwp", v)}
                label="Mostrar COP / kWp instalado"
                description="Precio de venta al cliente por kWp, no el costo"
              />
              <Toggle
                checked={toggles.showCharts}
                onChange={(v) => updateToggle("showCharts", v)}
                label="Gráficos de flujo y ahorro 25 años"
                description="Visualización ejecutiva"
              />
            </div>
            <p className="mt-5 text-xs font-semibold tracking-wide text-[#8a6b2a] uppercase">
              Entregables visibles para el cliente
            </p>
            <p className="os-page-intro mt-1 text-xs text-[#6d7c74]">
              Cada interruptor muestra u oculta ese documento en la cotización.
              Las fichas técnicas no se entregan con la oferta: úselas cuando
              el cliente pague anticipo o se cierre la obra, y pulse Liberar
              fichas junto al enlace comercial.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {CLIENT_DELIVERABLE_LABELS.map((item) => (
                <Toggle
                  key={item.key}
                  checked={resolveClientDeliverables(toggles)[item.key]}
                  onChange={(v) => updateDeliverable(item.key, v)}
                  label={item.label}
                  description={item.description}
                />
              ))}
            </div>
          </QuoteFold>
          <QuoteStepNav
            active={quoteStep}
            onGo={goToStep}
            onSave={() => persistQuote(snapshotCurrent())}
          />
        </div>
        </QuoteStepContext.Provider>

        {/* RIGHT: misma propuesta estilo Vercel, en vivo */}
        <div className="os-quote-preview space-y-4">
          <dl className="os-quote-sum print:hidden">
            <div>
              <dt>Sistema</dt>
              <dd>{numFmt.format(systemKwp)} kWp</dd>
              <span>{scaleLabel}</span>
            </div>
            <div>
              <dt>Precio al cliente</dt>
              <dd>{copFmt.format(clientPrice)}</dd>
              <span>
                {systemKwp > 0
                  ? `${copFmt.format(Math.round(clientPrice / systemKwp))} / kWp`
                  : "—"}
              </span>
            </div>
            {aliado ? null : (
              <div data-tone={marginRate < 12 ? "warn" : "ok"}>
                <dt>Utilidad neta</dt>
                <dd>{numFmt.format(marginRate)}%</dd>
                <span>{copFmt.format(quote.pl.netProfitCOP)}</span>
              </div>
            )}
          </dl>
          <p className="os-page-intro print:hidden text-sm text-[#4d5c55]">
            Esta es la hoja que abre el cliente. Lo que cambias a la izquierda se
            refleja aquí. El enlace comercial abre esta misma página.
          </p>
          <section
            id="propuesta-comercial"
            className="overflow-hidden rounded-2xl ring-1 ring-[#163226] shadow-[0_18px_40px_-28px_rgba(7,17,12,0.55)]"
          >
            <div className="max-h-[85vh] overflow-y-auto print:max-h-none">
              {liveProposal ? (
                <EpcProposalView proposal={liveProposal} embedded />
              ) : (
                <div className="bg-[#07110c] p-10 text-center text-[#8aa497]">
                  Cargando propuesta…
                </div>
              )}
            </div>
          </section>

          <p className="text-xs leading-5 text-[#6d7c74] print:hidden">
            Para un término distinto, ábralo en Contrato PDF: el cuadro
            Condiciones particulares queda arriba de la hoja y no sale en el PDF.
          </p>

          <div className="flex flex-wrap gap-3 print:hidden">
            <button
              type="button"
              onClick={handlePdfPro}
              className="flex-1 rounded-xl bg-[#d4b46a] px-4 py-2.5 text-sm font-semibold tracking-wide text-[#12241c] uppercase hover:bg-[#c7a45a]"
            >
              Generar PDF Pro
            </button>
            <button
              type="button"
              disabled={publishingLink || !liveProposal}
              onClick={() => void publishCommercial({ open: true })}
              className="flex-1 rounded-xl bg-[#0f2a1f] px-4 py-2.5 text-sm font-semibold tracking-wide text-white uppercase hover:bg-[#163d2c] disabled:opacity-50"
            >
              {publishingLink ? "Publicando…" : "Enlace comercial"}
            </button>
            <button
              type="button"
              disabled={publishingLink || !liveProposal}
              onClick={() =>
                void publishCommercial({ open: true, doc: "contrato" })
              }
              className="flex-1 rounded-xl border border-[#d4b46a] bg-[#fff8e8] px-4 py-2.5 text-sm font-semibold tracking-wide text-[#8a6b2a] uppercase disabled:opacity-50"
            >
              Contrato PDF
            </button>
            <button
              type="button"
              disabled={publishingLink || !liveProposal}
              onClick={() =>
                void publishCommercial({
                  fichas: !datasheetsReleased(toggles),
                  open: false,
                })
              }
              className="flex-1 rounded-xl border border-[#1f6b45] bg-white px-4 py-2.5 text-sm font-semibold tracking-wide text-[#1f6b45] uppercase disabled:opacity-50"
            >
              {datasheetsReleased(toggles)
                ? "Ocultar fichas técnicas"
                : "Liberar fichas técnicas"}
            </button>
            <button
              type="button"
              disabled={publishingLink || !liveProposal}
              onClick={() =>
                void publishCommercial({
                  contrato: !contractReleased(toggles),
                  open: false,
                })
              }
              className="flex-1 rounded-xl border border-[#d4b46a] bg-white px-4 py-2.5 text-sm font-semibold tracking-wide text-[#8a6b2a] uppercase disabled:opacity-50"
            >
              {contractReleased(toggles)
                ? "Ocultar contrato"
                : "Liberar contrato"}
            </button>
          </div>
          <p className="os-page-intro text-center text-xs leading-5 text-[#6d7c74] print:hidden">
            Al enviar la cotización el cliente no ve fichas ni contrato. Cuando
            haya anticipo o cierre, pulse Liberar fichas o Liberar contrato: el
            botón aparece en el mismo enlace.
          </p>
          {commercialProposalId ? (
            <p className="text-center text-xs leading-5 text-[#6d7c74] print:hidden">
              Enlace actual:{" "}
              <a
                className="font-medium text-[#1f6b45] underline"
                href={`/propuesta/epc/${commercialProposalId}`}
                target="_blank"
                rel="noreferrer"
              >
                abrir cotización
              </a>
              {contractReleased(toggles) ? (
                <>
                  {" · "}
                  <a
                    className="font-medium text-[#1f6b45] underline"
                    href={`/propuesta/epc/${commercialProposalId}/contrato`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    abrir contrato
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
          {commercialProposalId ? (
            <div className="print:hidden">
              <ClientQuoteShare proposalId={commercialProposalId} />
            </div>
          ) : null}
          {linkFlash ? (
            <p className="text-center text-sm font-medium text-[#1f6b45] print:hidden">
              {linkFlash}
            </p>
          ) : null}

          {aliado ? null : (
          <p className="text-center text-xs text-[#8a7f70] print:hidden">
            ¿Necesita un unifilar o concepto CREG?{" "}
            <Link href="/inteligencia" className="font-medium text-[#1f6b45] underline">
              Abrir Centro de Inteligencia
            </Link>
          </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

type QuoteStep = 1 | 2 | 3 | 4;
type FoldKey =
  | "params"
  | "equipos"
  | "ingenieria"
  | "impuestos"
  | "pago"
  | "costeo"
  | "propuesta"
  | "garantias"
  | "bonos"
  | "recibo";

const QUOTE_STEPS: { id: QuoteStep; label: string; folds: FoldKey[] }[] = [
  { id: 1, label: "Cliente y consumo", folds: ["params", "recibo"] },
  { id: 2, label: "Equipos e instalación", folds: ["equipos", "ingenieria"] },
  { id: 3, label: "Costos y pago", folds: ["impuestos", "costeo", "pago"] },
  { id: 4, label: "Propuesta", folds: ["garantias", "bonos", "propuesta"] },
];

const QuoteStepContext = createContext<QuoteStep | null>(null);

function QuoteStepper({
  active,
  summaries,
  onGo,
}: {
  active: QuoteStep | null;
  summaries: Record<QuoteStep, string>;
  onGo: (step: QuoteStep | null) => void;
}) {
  return (
    <div className="os-steps print:hidden">
      <ol className="os-steps-list">
        {QUOTE_STEPS.map((s) => {
          const state =
            active === null ? "all" : s.id === active ? "current" : s.id < active ? "done" : "todo";
          return (
            <li key={s.id}>
              <button
                type="button"
                className="os-step"
                data-state={state}
                aria-current={state === "current" ? "step" : undefined}
                onClick={() => onGo(s.id)}
              >
                <span className="os-step-num">
                  {state === "done" ? <Check size={14} strokeWidth={3} /> : s.id}
                </span>
                <span className="os-step-text">
                  <span className="os-step-label">{s.label}</span>
                  <span className="os-step-sum">{summaries[s.id]}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        className="os-steps-all"
        aria-pressed={active === null}
        onClick={() => onGo(active === null ? 1 : null)}
      >
        <LayoutList size={15} />
        {active === null ? "Ver por pasos" : "Ver todo"}
      </button>
    </div>
  );
}

function QuoteStepNav({
  active,
  onGo,
  onSave,
}: {
  active: QuoteStep | null;
  onGo: (step: QuoteStep) => void;
  onSave: () => void;
}) {
  if (active === null) return null;
  const prev = QUOTE_STEPS.find((s) => s.id === active - 1);
  const next = QUOTE_STEPS.find((s) => s.id === active + 1);
  return (
    <div className="os-step-nav print:hidden">
      {prev ? (
        <button type="button" className="os-btn os-btn-ghost" onClick={() => onGo(prev.id)}>
          <ArrowLeft size={16} />
          {prev.label}
        </button>
      ) : (
        <span />
      )}
      {next ? (
        <button type="button" className="os-btn os-btn-primary" onClick={() => onGo(next.id)}>
          Siguiente: {next.label}
          <ArrowRight size={16} />
        </button>
      ) : (
        <button type="button" className="os-btn os-btn-primary" onClick={onSave}>
          <Save size={16} />
          Guardar cotización
        </button>
      )}
    </div>
  );
}

function QuoteFold({
  title,
  summary,
  kicker,
  step,
  open,
  onToggle,
  dark,
  printHidden,
  children,
}: {
  title: string;
  summary?: string;
  kicker?: string;
  step?: QuoteStep;
  open: boolean;
  onToggle: () => void;
  dark?: boolean;
  printHidden?: boolean;
  children: ReactNode;
}) {
  const activeStep = useContext(QuoteStepContext);
  const offStep = activeStep !== null && step !== undefined && step !== activeStep;
  return (
    <section
      className={`os-fold rounded-2xl border p-4 ${
        dark
          ? "os-fold-dark border-[#1a3d2e] bg-[#0f2a1f] text-white"
          : "border-[#ddd6c8] bg-white"
      } ${printHidden ? "print:hidden" : ""} ${offStep ? "os-fold-off" : ""}`}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-start justify-between gap-3 text-left"
      >
        <div className="min-w-0">
          {kicker ? (
            <p
              className={`text-[10px] font-semibold tracking-[0.2em] uppercase ${
                dark ? "text-[#d4b46a]" : "text-[#8a6b2a]"
              }`}
            >
              {kicker}
            </p>
          ) : null}
          <h3 className="text-base font-semibold">{title}</h3>
          {!open && summary ? (
            <p
              className={`mt-0.5 truncate text-xs ${
                dark ? "text-[#8aa398]" : "text-[#6d7c74]"
              }`}
            >
              {summary}
            </p>
          ) : null}
        </div>
        <span
          aria-hidden
          className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-lg font-semibold ${
            dark ? "bg-[#163d2c] text-[#d4b46a]" : "bg-[#fbfaf6] text-[#1f6b45]"
          }`}
        >
          {open ? "−" : "+"}
        </span>
      </button>
      {open ? (
        <div className="mt-4">
          <FoldBoundary label={title}>{children}</FoldBoundary>
        </div>
      ) : null}
    </section>
  );
}

function ScaleMatches({
  scale,
  quotes,
  monthlyKwh,
  onStart,
  onUse,
}: {
  scale: QuoteScale;
  quotes: SavedQuote[];
  monthlyKwh: number;
  onStart: (scale: QuoteScale) => void;
  onUse: (quote: SavedQuote) => void;
}) {
  const ranked = rankQuotesByConsumption(quotesInScale(quotes, scale), monthlyKwh, 4);
  return (
    <div className="os-scale-matches">
      <div className="os-scale-matches-head">
        <p>
          <strong>{scale.name}</strong>
          <span> · {scale.hint}</span>
        </p>
        <button type="button" className="os-btn os-btn-primary os-btn-sm" onClick={() => onStart(scale)}>
          Armar {numFmt.format(scale.startKwp)} kWp
        </button>
      </div>
      {ranked.length ? (
        <ul>
          {ranked.map((q) => {
            const close = consumptionCloseness(q.monthlyConsumption, monthlyKwh);
            return (
              <li key={q.id}>
                <div className="min-w-0">
                  <p className="os-scale-name">{q.clientName || q.name}</p>
                  <p className="os-scale-meta">
                    {q.monthlyConsumption > 0
                      ? `${numFmt.format(q.monthlyConsumption)} kWh/mes`
                      : "Sin consumo"}
                    {" · "}
                    {numFmt.format(q.systemKwp)} kWp
                    {q.clientCity ? ` · ${q.clientCity}` : ""}
                    {close ? ` · ${close}` : ""}
                  </p>
                </div>
                <button type="button" className="os-btn os-btn-ghost os-btn-sm" onClick={() => onUse(q)}>
                  Usar este armado
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="os-scale-empty">
          Todavía no hay cotizaciones guardadas en este rango. Al guardarlas, la próxima vez salen aquí ordenadas por el consumo.
        </p>
      )}
    </div>
  );
}

export default function CotizadorPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Cotizador paramétrico" subtitle="Cargando…">
          <p className="text-sm text-[#6d7c74]">Preparando motor de cotización…</p>
        </AppShell>
      }
    >
      <CotizadorInner />
    </Suspense>
  );
}
