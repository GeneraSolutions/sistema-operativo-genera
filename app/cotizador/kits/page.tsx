"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { QuoteSessionBanner, saveMessage, useQuoteSession } from "@/components/cotizador/QuoteSession";
import { DEFAULT_TAX_CONFIG } from "@/lib/colombia-tax";
import { AppShell } from "@/components/AppShell";
import { ClientQuoteShare } from "@/components/cotizador/ClientQuoteShare";
import { KitVoiceOrder } from "@/components/cotizador/KitVoiceOrder";
import { EpcProposalView } from "@/components/proposal/EpcProposalView";
import { isAliadoRole } from "@/lib/auth/roles";
import {
  householdNote,
  householdSentence,
  kitSupplyPower,
  suggestHouseholdLoads,
  type KitHouseholdLoad,
} from "@/lib/kit-loads";
import {
  categoryLabel,
  groupInventoryByCategory,
  loadCustomCategories,
  loadInventory,
} from "@/lib/inventory";
import { IVA_RATE } from "@/lib/pricing";
import { saveProposal } from "@/lib/proposal-store";
import {
  catalogForQuote,
  loadSavedQuotes,
  mergeQuotes,
  quotesForCotizador,
  quoteDeskPath,
  withQuoteCatalog,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { quoteRecentLabel, quotesWithDisplayNumbers } from "@/lib/quote-number";
import {
  buildServiceProposal,
  serviceQuoteTotals,
  type ServiceQuoteTotals,
} from "@/lib/service-quote";
import {
  emptySolarKit,
  KIT_SIZES,
  kitInvestmentText,
  kitCommercialLines,
  kitToQuoteLines,
  lineFromInventory,
  loadSolarKits,
  parseKitSize,
  saveSolarKits,
  type SolarKit,
  type SolarKitLine,
} from "@/lib/solar-kits";
import type { KitVoiceResult } from "@/lib/kit-voice";
import { cloneWarranties, type SystemWarranties } from "@/lib/warranties";
import type { CustomCategory, InventoryItem } from "@/types/inventory";
import type { ProposalToggles } from "@/types/proposal";

const field = "w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const toggles: ProposalToggles = {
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

function localISODate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function KitsInner() {
  const waitingRemote = useRef(false);
  const [quoteCatalog, setQuoteCatalog] = useState<InventoryItem[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [customCats, setCustomCats] = useState<CustomCategory[]>([]);
  const [kits, setKits] = useState<SolarKit[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SolarKit | null>(null);
  const [addQuery, setAddQuery] = useState("");
  const [addItemId, setAddItemId] = useState("");
  const [addQty, setAddQty] = useState(1);
  const [addLoadLabel, setAddLoadLabel] = useState("");
  const [openLineKey, setOpenLineKey] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientCity, setClientCity] = useState("");
  const [chargeIva, setChargeIva] = useState(true);
  const [gain, setGain] = useState(20);

  const [commercialProposalId, setCommercialProposalId] = useState("");
  const [quoteNumber, setQuoteNumber] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [allQuotes, setAllQuotes] = useState<SavedQuote[]>([]);
  const [flash, setFlash] = useState("");
  const [showDoc, setShowDoc] = useState(false);

  const [warranties, setWarranties] = useState<SystemWarranties>(() => kitWarrantyDefaults());
  const [aliado, setAliado] = useState(false);
  const [sessionUser, setSessionUser] = useState<{ username: string; name: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!data?.user) return;
        setSessionUser({ username: data.user.username, name: data.user.name });
        setAliado(isAliadoRole(data.user.role));
      })
      .catch(() => null);
  }, []);

  const catalog = useMemo(() => withQuoteCatalog(inventory, quoteCatalog), [inventory, quoteCatalog]);
  const savedQuotes = quotesForCotizador(allQuotes, {
    aliado,
    username: sessionUser?.username,
    kind: "kits",
  });

  function openLatest(list: SavedQuote[], items: InventoryItem[], stored: SolarKit[]) {
    const fromLastQuote = kitFromLatestMaterials(mergeQuotes(list, []), items);
    const opening = fromLastQuote ?? (stored[0] ? structuredClone(stored[0]) : null);
    setDraft(opening);
    setActiveId(opening?.id ?? null);
  }

  const session = useQuoteSession({
    desk: "kits",
    snapshot: () => snapshotCurrent(),
    extra: () => draft,
    prepare: () => {
      const items = loadInventory();
      setInventory(items);
      setCustomCats(loadCustomCategories());
      setKits(loadSolarKits(items));
    },
    onList: (list) => setAllQuotes(quotesWithDisplayNumbers(list)),
    onNumber: (number) => setQuoteNumber(number),
    onRemoteList: (list) => {
      // Sin copia local, la lista base llega del servidor.
      if (waitingRemote.current && list.some((q) => q.kind === "kits")) {
        waitingRemote.current = false;
        const items = loadInventory();
        openLatest(list, items, loadSolarKits(items));
      }
    },
    onSettings: () => {
      const items = loadInventory();
      setInventory(items);
      setCustomCats(loadCustomCategories());
      setKits(loadSolarKits(items));
    },
    load: (quote, saved) => {
      waitingRemote.current = false;
      const items = withQuoteCatalog(loadInventory(), quote.catalogItems);
      const kept = saved?.extra as SolarKit | undefined;
      const opened = kept?.lines ? kept : kitFromQuote(quote, items);
      setQuoteCatalog(quote.catalogItems ?? []);
      setDraft(opened);
      setActiveId(opened.id);
      setCommercialProposalId(quote.commercialProposalId ?? "");
      setQuoteNumber(quote.quoteNumber || "");
      setClientName(quote.clientName || "");
      setClientCity(quote.clientCity || "");
      setChargeIva(quote.chargeIva);
      setWarranties(quote.warranties ? cloneWarranties(quote.warranties) : kitWarrantyDefaults());
      setShowDoc(false);
    },
    startNew: () => {
      const items = loadInventory();
      const local = loadSavedQuotes();
      waitingRemote.current = !local.some((q) => q.kind === "kits");
      setQuoteCatalog([]);
      setCommercialProposalId("");
      setQuoteNumber("");
      setClientName("");
      setClientCity("");
      setChargeIva(true);
      setWarranties(kitWarrantyDefaults());
      setShowDoc(false);
      openLatest(local, items, loadSolarKits(items));
    },
  });
  const ready = session.ready;

  const grouped = groupInventoryByCategory(
    inventory.filter((item) => item.active !== false),
    customCats,
    addQuery
  );

  const quoteLines = useMemo(() => (draft ? kitToQuoteLines(draft) : []), [draft]);
  const priced = useMemo(() => {
    const base = serviceQuoteTotals(quoteLines, catalog, {
      taxConfig: DEFAULT_TAX_CONFIG,
      chargeIva: true,
      clientWithholds: false,
      clientGranContribuyente: false,
    });
    return applyClientTotals(base, draft?.lines ?? []);
  }, [quoteLines, catalog, draft?.lines]);
  const totals = useMemo(() => (chargeIva ? priced : withoutProjectIva(priced)), [priced, chargeIva]);
  const equipmentKeys = useMemo(
    () => new Set((draft?.lines ?? []).filter((line) => line.itemId).map((line) => line.key)),
    [draft?.lines]
  );
  const equipmentCostCOP = useMemo(
    () =>
      priced.lines.reduce(
        (sum, line) =>
          equipmentKeys.has(line.key) ? sum + Math.round(line.costUnitCOP * line.qty) : sum,
        0
      ),
    [priced.lines, equipmentKeys]
  );
  const gananciaCOP = priced.subtotalCOP - priced.costCOP;
  const gananciaPercent = priced.costCOP > 0 ? (gananciaCOP / priced.costCOP) * 100 : 0;

  const proposal = useMemo(() => {
    if (!draft || !quoteLines.length) return null;
    const built = buildServiceProposal({
      id: session.id() || undefined,
      quoteNumber: quoteNumber || undefined,
      issuedAt: localISODate(),
      validUntilDays: 15,
      clientName: clientName || "Cliente",
      clientCity: clientCity || "Colombia",
      advancePercent: 50,
      totals,
      serviceDescription: draft.investmentText?.trim() || kitInvestmentText(draft.sizeLabel || ""),
      warranties,
    });
    const supply = kitSupplyPower(draft.lines, catalog);
    const householdLoads = draft.householdLoads ?? [];
    return {
      ...built,
      kind: "kits" as const,
      companyTag: "COTIZACIÓN DE KIT SOLAR · Genera Solutions SAS",
      systemKwp: draft.kwp,
      mountLabel: draft.sizeLabel?.trim() || (draft.kwp ? `${draft.kwp} kW` : "Kit solar"),
      commercialLines: kitCommercialLines(totals.lines),
      kitLoads: householdLoads
        .filter((row) => row.qty > 0 && row.label.trim())
        .map((row) => ({ id: row.id, label: row.label.trim(), qty: row.qty })),
      kitLoadNote: householdNote(supply.inverterKw, supply.batteryKwh, householdLoads),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, quoteLines.length, clientName, clientCity, totals, warranties, catalog, quoteNumber]);

  function choose(kit: SolarKit) {
    waitingRemote.current = false;
    session.restart();
    setQuoteCatalog([]);
    setActiveId(kit.id);
    setDraft(structuredClone(kit));
    setCommercialProposalId("");
    setQuoteNumber("");
    setShowDoc(false);
    setFlash("");
  }

  function patchLine(key: string, patch: Partial<SolarKitLine>) {
    setDraft((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)),
          }
        : current
    );
  }

  function removeLine(key: string) {
    setDraft((current) =>
      current ? { ...current, lines: current.lines.filter((line) => line.key !== key) } : current
    );
    setOpenLineKey((current) => (current === key ? null : current));
  }

  function applyGain(percent: number) {
    const next = Number.isFinite(percent) ? percent : 0;
    setGain(next);
    setDraft((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line) =>
              line.itemId ? { ...line, marginPercent: next, clientTotalCOP: undefined } : line
            ),
          }
        : current
    );
  }

  function addEquipment() {
    const item = inventory.find((row) => row.id === addItemId);
    if (!item || !draft) return;
    const line = lineFromInventory(item, Math.max(1, addQty));
    line.marginPercent = gain;
    setDraft({ ...draft, lines: insertBeforeCommercial(draft.lines, line) });
    setOpenLineKey(line.key);
    setAddItemId("");
    setAddQty(1);
  }

  function applyVoice(result: KitVoiceResult) {
    setDraft((current) => {
      if (!current) return current;
      let lines = current.lines.map((line) => ({ ...line }));
      for (const hit of result.hits) {
        const index = lines.findIndex((line) => line.itemId && line.itemId === hit.itemId);
        if (index >= 0) {
          lines[index] = {
            ...lines[index],
            qty: hit.add ? lines[index].qty + hit.qty : hit.qty,
            label: hit.label || lines[index].label,
            missing: false,
            clientTotalCOP: undefined,
          };
        } else {
          const item = inventory.find((row) => row.id === hit.itemId);
          if (!item) continue;
          const line = lineFromInventory(item, hit.qty);
          line.marginPercent = gain;
          line.label = hit.label;
          lines = insertBeforeCommercial(lines, line);
        }
      }
      for (const extra of result.commercial) {
        const exists = lines.some(
          (line) => !line.itemId && plain(line.label) === plain(extra.label)
        );
        if (exists) continue;
        lines.push({
          key: `extra-${crypto.randomUUID().slice(0, 8)}`,
          itemId: "",
          qty: 1,
          label: extra.label,
          marginPercent: extra.label === "Viáticos" ? 0 : gain,
          costUnitCOP: 0,
          applyIva: extra.applyIva,
        });
      }
      const sizeLabel = result.setSize && result.sizeLabel ? result.sizeLabel : current.sizeLabel;
      const nextKwp = result.setSize && result.kwp > 0 ? result.kwp : current.kwp;
      const previousDefault = kitInvestmentText(current.sizeLabel || "").trim();
      const investment = current.investmentText?.trim() || "";
      const investmentText =
        result.setSize && (!investment || investment === previousDefault)
          ? kitInvestmentText(sizeLabel || "")
          : current.investmentText;
      return {
        ...current,
        lines,
        sizeLabel,
        kwp: nextKwp,
        investmentText,
        name: current.name === "Kit nuevo" && sizeLabel ? `Kit ${sizeLabel}` : current.name,
      };
    });
    setShowDoc(false);
  }

  function addCommercial(label: string, applyIva: boolean) {
    if (!draft) return;
    const key = `extra-${crypto.randomUUID().slice(0, 8)}`;
    setDraft({
      ...draft,
      lines: [
        ...draft.lines,
        {
          key,
          itemId: "",
          qty: 1,
          label,
          marginPercent: label === "Viáticos" ? 0 : gain,
          costUnitCOP: 0,
          applyIva,
        },
      ],
    });
    setOpenLineKey(key);
  }

  function saveKit() {
    if (!draft) return;
    const next = kits.some((kit) => kit.id === draft.id)
      ? kits.map((kit) => (kit.id === draft.id ? draft : kit))
      : [draft, ...kits];
    setKits(next);
    saveSolarKits(next, kits);
    setActiveId(draft.id);
    setFlash("Kit guardado. Se verá en sus otros equipos.");
    window.setTimeout(() => setFlash(""), 3500);
  }

  function createBlank() {
    const kit = emptySolarKit();
    waitingRemote.current = false;
    session.restart();
    setQuoteCatalog([]);
    setDraft(kit);
    setActiveId(kit.id);
    setCommercialProposalId("");
    setQuoteNumber("");
    setShowDoc(false);
  }

  function snapshotCurrent(): SavedQuote | null {
    if (!draft) return null;
    return {
      id: session.id(),
      catalogItems: catalogForQuote(quoteLines, catalog),
      kind: "kits",
      name: `${draft.name} · ${clientName || "Cliente"}`,
      savedAt: new Date().toISOString(),
      quoteNumber: quoteNumber || undefined,
      serviceDescription: draft.investmentText?.trim() || kitInvestmentText(draft.sizeLabel || ""),
      kitSizeLabel: draft.sizeLabel,
      kitLoads: draft.householdLoads,
      clientName: clientName || "Cliente",
      clientCity: clientCity || "Colombia",
      systemKwp: draft.kwp,
      peakSunHours: 0,
      energyTariff: 0,
      includeBattery: draft.lines.some((line) => line.itemId.startsWith("batt-")),
      batteryKwh: 0,
      mount: "cubierta",
      softCostPercent: 0,
      chargeIva,
      applyLey1715: false,
      monthlyConsumption: 0,
      executionDays: 5,
      validUntilDays: 15,
      issuedAt: localISODate(),
      advancePercent: 50,
      paymentKind: "two_shot",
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
      commercialProposalId: commercialProposalId || undefined,
      qtyLocked: true,
      warranties: cloneWarranties(warranties),
      toggles,
      channel: aliado ? "aliado" : "genera",
      savedBy: sessionUser?.username,
      savedByName: sessionUser?.name,
    };
  }

  async function saveQuote(opts?: { publishedId?: string; quiet?: boolean }) {
    if (!draft || !proposal) return;
    waitingRemote.current = false;
    const result = await session.save(opts?.publishedId ? { commercialProposalId: opts.publishedId } : undefined);
    if (!result) return result;
    if (result.quote.quoteNumber) setQuoteNumber(result.quote.quoteNumber);
    saveProposal({ ...proposal, id: result.quote.id, quoteNumber: result.quote.quoteNumber });
    if (!opts?.quiet || result.status !== "saved") {
      if (result.status === "saved" || result.status === "pending") setShowDoc(true);
      setFlash(saveMessage(result, "Cotización del kit guardada."));
      window.setTimeout(() => setFlash(""), result.status === "saved" ? 4000 : 9000);
    }
    return result;
  }

  async function shareWithClient() {
    if (!proposal || !draft) return;
    const saved = await saveQuote({ quiet: true });
    const number = saved?.quote.quoteNumber || quoteNumber;
    if (number) setQuoteNumber(number);
    const id = crypto.randomUUID();
    setPublishing(true);
    try {
      const body = {
        ...proposal,
        id,
        quoteId: session.id(),
        quoteNumber: number || undefined,
      };
      const res = await fetch("/api/propuestas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setFlash(data.error || "No se pudo publicar el enlace.");
        window.setTimeout(() => setFlash(""), 4000);
        return;
      }
      saveProposal(body);
      setCommercialProposalId(id);
      const url = `${window.location.origin}/propuesta/epc/${id}`;
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      await saveQuote({ publishedId: id, quiet: true });
      setFlash(
        "Enlace nuevo copiado. El que ya envió queda igual. Envíe este para que el cliente vea esta versión."
      );
      window.setTimeout(() => setFlash(""), 5000);
    } catch {
      setFlash("Sin conexión para publicar el enlace.");
      window.setTimeout(() => setFlash(""), 4000);
    } finally {
      setPublishing(false);
    }
  }

  const equipment = draft?.lines.filter((line) => line.itemId) ?? [];
  const commercial = draft?.lines.filter((line) => !line.itemId) ?? [];
  const missing = equipment.filter((line) => line.missing || !catalog.some((item) => item.id === line.itemId));

  return (
    <AppShell
      title={quoteNumber ? `Cotización ${quoteNumber}` : "Kits solares"}
      subtitle={
        quoteNumber
          ? "Elija un kit, pídalo por voz o sume equipos, mano de obra, logística, viáticos y ganancia."
          : "El número se asigna al guardar. Cada año vuelve a 001."
      }
    >
      <QuoteSessionBanner
        session={session}
        onCopy={() => {
          setCommercialProposalId("");
          setQuoteNumber("");
        }}
        onSaved={(r) => {
          if (r.quote.quoteNumber) setQuoteNumber(r.quote.quoteNumber);
          setFlash(saveMessage(r, "Cotización del kit guardada."));
        }}
      />
      {!ready ? <p className="text-sm text-[#4d5c55]">Cargando kits…</p> : null}
      <div className="grid gap-3 md:grid-cols-2">
        {kits.map((kit) => (
          <button
            key={kit.id}
            type="button"
            onClick={() => choose(kit)}
            className={`rounded-2xl border p-4 text-left ${
              activeId === kit.id
                ? "border-[#1f6b45] bg-[#f3faf6]"
                : "border-[#ddd6c8] bg-white"
            }`}
          >
            <p className="text-xs font-semibold tracking-wide text-[#1f6b45]">
              {kit.sizeLabel?.trim() || (kit.kwp ? `${kit.kwp.toLocaleString("es-CO")} kW` : "A medida")}
            </p>
            <h2 className="mt-1 text-lg font-semibold">{kit.name}</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">{kit.summary}</p>
            {householdSentence(kit.householdLoads ?? []) ? (
              <p className="mt-2 text-sm text-[#1f6b45]">
                Alimenta {householdSentence(kit.householdLoads ?? [])}.
              </p>
            ) : null}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <button
          type="button"
          className="rounded-xl border border-[#0f3d2e] px-3 py-2 text-sm font-semibold text-[#0f3d2e]"
          onClick={createBlank}
        >
          + Kit vacío
        </button>
      </div>

      {draft ? (
        <div className="mt-6 space-y-4">
          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <label className="block text-sm font-medium">
              Nombre del kit
              <input
                className={`${field} mt-1`}
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              />
            </label>
            <p className="mt-3 text-sm font-medium">Tamaño del kit</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {KIT_SIZES.map((size) => (
                <button
                  key={size.label}
                  type="button"
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                    draft.sizeLabel === size.label
                      ? "border-[#1f6b45] bg-[#1f6b45] text-white"
                      : "border-[#0f3d2e] text-[#0f3d2e]"
                  }`}
                  onClick={() => setDraft({ ...draft, sizeLabel: size.label, kwp: size.kwp })}
                >
                  {size.label}
                </button>
              ))}
            </div>
            <label className="mt-3 block text-sm font-medium">
              O escríbalo
              <input
                className={`${field} mt-1 max-w-[220px]`}
                value={draft.sizeLabel ?? ""}
                placeholder="2,5 kW"
                onChange={(event) => {
                  const sizeLabel = event.target.value;
                  const parsed = parseKitSize(sizeLabel);
                  setDraft({
                    ...draft,
                    sizeLabel,
                    kwp: parsed > 0 ? parsed : draft.kwp,
                  });
                }}
              />
            </label>
            <label className="mt-3 block text-sm font-medium">
              Texto de Inversión
              <textarea
                className={`${field} mt-1 min-h-[96px]`}
                value={draft.investmentText ?? ""}
                onChange={(event) => setDraft({ ...draft, investmentText: event.target.value })}
              />
            </label>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Este texto es el que sale en la sección Inversión de la cotización.
            </p>
            {draft.notes.length ? (
              <ul className="mt-3 space-y-1 text-sm text-[#4d5c55]">
                {draft.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            ) : null}
            {missing.length ? (
              <p className="mt-3 text-sm text-[#9b2c2c]">
                {missing.length} equipo{missing.length === 1 ? "" : "s"} no está en el inventario
                activo. Cámbielo o quítelo.
              </p>
            ) : null}
          </section>

          <HouseholdLoads
            draft={draft}
            inventory={inventory}
            addLoadLabel={addLoadLabel}
            onAddLoadLabel={setAddLoadLabel}
            onChange={(householdLoads) => setDraft({ ...draft, householdLoads })}
          />

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Equipos del inventario</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              El costo, la ganancia y el aporte de cada ítem se quedan aquí. En la
              cotización solo se ve el nombre del equipo y, al final, el total del proyecto.
            </p>
            <KitVoiceOrder
              inventory={inventory}
              kwp={draft.kwp}
              sizeLabel={draft.sizeLabel || ""}
              onApply={applyVoice}
            />
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <label className="min-w-[140px] flex-1 text-sm">
                Buscar
                <input
                  className={`${field} mt-1`}
                  value={addQuery}
                  onChange={(event) => setAddQuery(event.target.value)}
                  placeholder="Pytes, Deye, riel, MC4…"
                />
              </label>
              <label className="min-w-[200px] flex-[2] text-sm">
                Equipo
                <select
                  className={`${field} mt-1`}
                  value={addItemId}
                  onChange={(event) => setAddItemId(event.target.value)}
                >
                  <option value="">{grouped.length ? "Seleccionar…" : "Sin coincidencias"}</option>
                  {grouped.map((group) => (
                    <optgroup key={group.id} label={`${group.label} (${group.items.length})`}>
                      {group.items.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.brand} · {item.model || item.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="w-24 text-sm">
                Cant.
                <input
                  type="number"
                  min={1}
                  className={`${field} mt-1`}
                  value={addQty}
                  onChange={(event) => setAddQty(Math.max(1, Number(event.target.value) || 1))}
                />
              </label>
              <button
                type="button"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                disabled={!addItemId}
                onClick={addEquipment}
              >
                Agregar
              </button>
            </div>
            <label className="mt-4 block max-w-[220px] text-sm">
              Ganancia de los equipos %
              <input
                type="number"
                className={`${field} mt-1`}
                value={gain}
                onChange={(event) => applyGain(Number(event.target.value))}
              />
            </label>
            <div className="mt-4 space-y-3">
              {equipment.map((line) => (
                <KitLineRow
                  key={line.key}
                  line={line}
                  inventory={inventory}
                  customCats={customCats}
                  open={openLineKey === line.key}
                  onToggle={() =>
                    setOpenLineKey((current) => (current === line.key ? null : line.key))
                  }
                  onChange={patchLine}
                  onRemove={removeLine}
                />
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Mano de obra, logística, viáticos y otros</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="text-sm font-semibold text-[#0f3d2e] underline" onClick={() => addCommercial("Mano de obra", true)}>
                  + Mano de obra
                </button>
                <button type="button" className="text-sm font-semibold text-[#0f3d2e] underline" onClick={() => addCommercial("Logística", true)}>
                  + Logística
                </button>
                <button type="button" className="text-sm font-semibold text-[#0f3d2e] underline" onClick={() => addCommercial("Viáticos", false)}>
                  + Viáticos
                </button>
              </div>
            </div>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Escriba el costo. La ganancia de estos ítems es aparte de la de los equipos.
            </p>
            <div className="mt-4 space-y-3">
              {commercial.map((line) => (
                <KitLineRow
                  key={line.key}
                  line={line}
                  inventory={inventory}
                  customCats={customCats}
                  open={openLineKey === line.key}
                  onToggle={() =>
                    setOpenLineKey((current) => (current === line.key ? null : line.key))
                  }
                  onChange={patchLine}
                  onRemove={removeLine}
                />
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Garantías</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Lo que escriba aquí sale en la cotización. Quite el chulo si una garantía no aplica.
            </p>
            <div className="mt-3 space-y-3">
              {warranties.items.map((item) => (
                <div key={item.id} className="rounded-xl border border-[#eee8dc] p-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={item.enabled}
                      onChange={(event) =>
                        setWarranties((current) => ({
                          ...current,
                          items: current.items.map((row) =>
                            row.id === item.id ? { ...row, enabled: event.target.checked } : row
                          ),
                        }))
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
                        onChange={(event) =>
                          setWarranties((current) => ({
                            ...current,
                            items: current.items.map((row) =>
                              row.id === item.id ? { ...row, label: event.target.value } : row
                            ),
                          }))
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
                        onChange={(event) =>
                          setWarranties((current) => ({
                            ...current,
                            items: current.items.map((row) =>
                              row.id === item.id
                                ? { ...row, years: Number(event.target.value) || 0 }
                                : row
                            ),
                          }))
                        }
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-sm">
                    Detalle
                    <input
                      className={`${field} mt-1`}
                      value={item.detail}
                      onChange={(event) =>
                        setWarranties((current) => ({
                          ...current,
                          items: current.items.map((row) =>
                            row.id === item.id ? { ...row, detail: event.target.value } : row
                          ),
                        }))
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
                onChange={(event) =>
                  setWarranties((current) => ({ ...current, notes: event.target.value }))
                }
              />
            </label>
          </section>

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Cotizar</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="text-sm">
                Cliente
                <input
                  className={`${field} mt-1`}
                  value={clientName}
                  onChange={(event) => setClientName(event.target.value)}
                  placeholder="Nombre"
                />
              </label>
              <label className="text-sm">
                Ciudad
                <input
                  className={`${field} mt-1`}
                  value={clientCity}
                  onChange={(event) => setClientCity(event.target.value)}
                  placeholder="Ciudad"
                />
              </label>
            </div>
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[#6d7c74]">Costo de solo los equipos</dt>
                <dd className="font-semibold">{cop.format(equipmentCostCOP)}</dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">Ganancia total</dt>
                <dd className="font-semibold">
                  {cop.format(gananciaCOP)}
                  <span className="ml-1 font-normal text-[#6d7c74]">
                    · {gananciaPercent.toLocaleString("es-CO", { maximumFractionDigits: 1 })}% sobre el costo
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">Suma de los precios</dt>
                <dd className="font-semibold">{cop.format(priced.subtotalCOP)}</dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">IVA de todo el proyecto</dt>
                <dd className="font-semibold">{cop.format(priced.ivaCOP)}</dd>
              </div>
            </dl>
            <label className="mt-4 flex items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={chargeIva}
                onChange={(event) => setChargeIva(event.target.checked)}
              />
              Incluir el IVA en la suma final
            </label>
            <p className="mt-2 text-sm text-[#4d5c55]">
              {chargeIva
                ? `La suma final lleva ${cop.format(priced.ivaCOP)} de IVA, el de los productos marcados.`
                : `La suma final queda sin IVA. Esos ${cop.format(priced.ivaCOP)} no se le cobran al cliente.`}
            </p>
            <p className="mt-3 text-sm text-[#6d7c74]">Suma final</p>
            <p className="text-lg font-semibold">{cop.format(totals.totalCOP)}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white"
                disabled={session.busy}
                onClick={() => void saveQuote()}
              >
                {session.busy ? "Guardando…" : "Guardar cotización"}
              </button>
              <button
                type="button"
                className="rounded-xl border border-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-[#0f3d2e]"
                onClick={saveKit}
              >
                Guardar kit
              </button>
              <button
                type="button"
                className="rounded-xl border border-[#d8d2c4] px-4 py-2.5 text-sm font-semibold"
                onClick={() => setShowDoc((value) => !value)}
              >
                {showDoc ? "Ocultar cotización" : "Ver cotización"}
              </button>
              <button
                type="button"
                className="rounded-xl border border-[#1f6b45] bg-[#f3faf6] px-4 py-2.5 text-sm font-semibold text-[#1f6b45] disabled:opacity-50"
                disabled={!proposal || publishing}
                onClick={() => void shareWithClient()}
              >
                {publishing ? "Publicando enlace…" : "Compartir con el cliente"}
              </button>
            </div>
            {commercialProposalId ? <ClientQuoteShare proposalId={commercialProposalId} /> : null}
            {flash ? <p className="mt-3 text-sm text-[#1f6b45]">{flash}</p> : null}
          </section>

          {savedQuotes.length ? (
            <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
              <h2 className="font-semibold">Cotizaciones de kits</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {savedQuotes.slice(0, 8).map((quote) => (
                  <li key={quote.id}>
                    <a className="font-semibold text-[#0f3d2e] underline" href={quoteDeskPath(quote)}>
                      {quoteRecentLabel(quote)}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {showDoc && proposal ? <EpcProposalView proposal={proposal} embedded /> : null}
        </div>
      ) : null}
    </AppShell>
  );
}

function kitWarrantyDefaults(): SystemWarranties {
  const base = cloneWarranties();
  base.notes =
    "Garantías de fábrica de los equipos de este kit. La mano de obra de Genera Solutions SAS es de 1 año, salvo que aquí se escriba otra cosa.";
  return base;
}

function applyClientTotals(totals: ServiceQuoteTotals, lines: SolarKitLine[]): ServiceQuoteTotals {
  const priced = totals.lines.map((row) => {
    const source = lines.find((line) => line.key === row.key);
    if (source?.clientTotalCOP == null || !Number.isFinite(source.clientTotalCOP)) return row;
    const saleTotal = Math.max(0, Math.round(source.clientTotalCOP));
    const qty = row.qty > 0 ? row.qty : 1;
    const ivaTotal = source.applyIva ? Math.round(saleTotal * IVA_RATE) : 0;
    return {
      ...row,
      saleUnitCOP: Math.round(saleTotal / qty),
      saleTotalCOP: saleTotal,
      ivaUnitCOP: Math.round(ivaTotal / qty),
      ivaTotalCOP: ivaTotal,
      applyIva: source.applyIva,
    };
  });
  const subtotalCOP = priced.reduce((sum, row) => sum + row.saleTotalCOP, 0);
  const ivaCOP = priced.reduce((sum, row) => sum + row.ivaTotalCOP, 0);
  const costCOP = priced.reduce((sum, row) => sum + Math.round(row.costUnitCOP * row.qty), 0);
  return { ...totals, lines: priced, subtotalCOP, ivaCOP, totalCOP: subtotalCOP + ivaCOP, costCOP };
}

function withoutProjectIva(totals: ServiceQuoteTotals): ServiceQuoteTotals {
  return {
    ...totals,
    ivaCOP: 0,
    totalCOP: totals.subtotalCOP,
    lines: totals.lines.map((line) => ({
      ...line,
      ivaUnitCOP: 0,
      ivaTotalCOP: 0,
      applyIva: false,
    })),
  };
}

function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function insertBeforeCommercial(lines: SolarKitLine[], line: SolarKitLine): SolarKitLine[] {
  const index = lines.findIndex((row) => !row.itemId);
  if (index < 0) return [...lines, line];
  return [...lines.slice(0, index), line, ...lines.slice(index)];
}

function kitNameFromQuote(quote: SavedQuote): string {
  let name = quote.name || "Kit solar";
  const suffix = ` · ${quote.clientName || "Cliente"}`;
  while (name.endsWith(suffix) && name.length > suffix.length) name = name.slice(0, -suffix.length);
  return name;
}

function kitFromQuote(quote: SavedQuote, inventory: InventoryItem[]): SolarKit {
  const lines = (quote.quoteLines ?? []).map((line) => ({
    key: line.key,
    itemId: line.itemId,
    qty: line.qty,
    label: line.label || "Ítem",
    marginPercent: line.marginPercent,
    costUnitCOP: line.costUnitCOP,
    applyIva: line.applyIva,
    clientTotalCOP: line.clientTotalCOP,
  }));
  const power = kitSupplyPower(lines, inventory);
  return {
    id: `quote-${quote.id}`,
    name: kitNameFromQuote(quote),
    kwp: quote.systemKwp || 0,
    sizeLabel: quote.kitSizeLabel || (quote.systemKwp ? `${quote.systemKwp} kW` : ""),
    investmentText: quote.serviceDescription || "",
    summary: quote.clientName ? `Cotización de ${quote.clientName}` : "Cotización guardada",
    notes: [],
    lines,
    householdLoads: Array.isArray(quote.kitLoads)
      ? quote.kitLoads
      : suggestHouseholdLoads(power.inverterKw, power.batteryKwh),
  };
}

/** Lista de materiales de la última cotización de kit, sin datos del cliente. */
function kitFromLatestMaterials(quotes: SavedQuote[], inventory: InventoryItem[]): SolarKit | null {
  const latest = quotes.find((quote) => quote.kind === "kits" && quote.quoteLines?.length);
  if (!latest) return null;
  const size =
    latest.kitSizeLabel || (latest.systemKwp ? `${latest.systemKwp} kW` : "");
  const materials = kitFromQuote(latest, inventory);
  return {
    ...materials,
    id: `kit-${crypto.randomUUID().slice(0, 8)}`,
    name: size ? `Kit ${size}` : "Kit nuevo",
    sizeLabel: size,
    investmentText: kitInvestmentText(size),
    summary: "Lista de la última cotización guardada.",
    notes: [],
  };
}

function HouseholdLoads({
  draft,
  inventory,
  addLoadLabel,
  onAddLoadLabel,
  onChange,
}: {
  draft: SolarKit;
  inventory: InventoryItem[];
  addLoadLabel: string;
  onAddLoadLabel: (value: string) => void;
  onChange: (loads: KitHouseholdLoad[]) => void;
}) {
  const loads = draft.householdLoads ?? [];
  const supply = kitSupplyPower(draft.lines, inventory);
  const power =
    supply.inverterKw > 0 || supply.batteryKwh > 0
      ? [
          supply.inverterKw > 0 ? `${supply.inverterKw.toLocaleString("es-CO")} kW de inversor` : "",
          supply.batteryKwh > 0 ? `${supply.batteryKwh.toLocaleString("es-CO")} kW de batería` : "",
        ]
          .filter(Boolean)
          .join(" y ")
      : "";

  function patch(id: string, next: Partial<KitHouseholdLoad>) {
    onChange(loads.map((row) => (row.id === id ? { ...row, ...next } : row)));
  }

  return (
    <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
      <h2 className="font-semibold">Qué puede alimentar</h2>
      <p className="mt-1 text-sm text-[#4d5c55]">
        {power
          ? `Con ${power}, estos son los equipos de un hogar que el kit puede tener encendidos.`
          : "Agregue el inversor y la batería del kit para calcular los equipos de un hogar."}{" "}
        Puede cambiar las cantidades. En la cotización del cliente sale esta lista, sin precios.
      </p>
      <div className="mt-3 space-y-2">
        {loads.map((row) => (
          <div key={row.id} className="flex items-center gap-2">
            <input
              className={field}
              value={row.label}
              onChange={(event) => patch(row.id, { label: event.target.value })}
            />
            <input
              type="number"
              min={0}
              className={`${field} w-24 shrink-0`}
              value={row.qty}
              onChange={(event) =>
                patch(row.id, { qty: Math.max(0, Number(event.target.value) || 0) })
              }
            />
            <button
              type="button"
              className="shrink-0 text-xs font-medium text-[#9a3b2f] underline"
              onClick={() => onChange(loads.filter((item) => item.id !== row.id))}
            >
              Quitar
            </button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="min-w-[180px] flex-1 text-sm">
          Otro equipo
          <input
            className={`${field} mt-1`}
            value={addLoadLabel}
            placeholder="Televisor, ventilador…"
            onChange={(event) => onAddLoadLabel(event.target.value)}
          />
        </label>
        <button
          type="button"
          className="rounded-xl border border-[#0f3d2e] px-3 py-2.5 text-sm font-semibold text-[#0f3d2e] disabled:opacity-50"
          disabled={!addLoadLabel.trim()}
          onClick={() => {
            const label = addLoadLabel.trim();
            if (!label) return;
            onChange([
              ...loads,
              {
                id: `home-${crypto.randomUUID().slice(0, 8)}`,
                label,
                qty: 1,
                watts: 50,
                peakWatts: 80,
              },
            ]);
            onAddLoadLabel("");
          }}
        >
          Agregar
        </button>
        <button
          type="button"
          className="rounded-xl bg-[#0f3d2e] px-3 py-2.5 text-sm font-semibold text-white"
          onClick={() =>
            onChange(suggestHouseholdLoads(supply.inverterKw, supply.batteryKwh))
          }
        >
          Calcular con inversor y batería
        </button>
      </div>
      <p className="mt-3 text-sm leading-6 text-[#4d5c55]">
        {householdNote(supply.inverterKw, supply.batteryKwh, loads)}
      </p>
    </section>
  );
}

function KitLineRow({
  line,
  inventory,
  customCats,
  open,
  onToggle,
  onChange,
  onRemove,
}: {
  line: SolarKitLine;
  inventory: InventoryItem[];
  customCats: CustomCategory[];
  open: boolean;
  onToggle: () => void;
  onChange: (key: string, patch: Partial<SolarKitLine>) => void;
  onRemove: (key: string) => void;
}) {
  const item = inventory.find((row) => row.id === line.itemId);
  const sale = Math.round(line.costUnitCOP * (1 + (Number(line.marginPercent) || 0) / 100));
  const title = line.label.trim() || "Ítem";
  return (
    <div className="overflow-hidden rounded-xl border border-[#eee8dc] text-sm">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
          aria-expanded={open}
          onClick={onToggle}
        >
          <span className="min-w-0">
            <span className="block truncate font-semibold text-[#12241c]">{title}</span>
            <span className="block truncate text-xs text-[#6d7c74]">
              {item
                ? `${categoryLabel(item.category, customCats)} · ${item.unit}`
                : line.itemId
                  ? "No está en el inventario"
                  : "Ítem libre"}{" "}
              · {line.qty} und · {cop.format(sale)}
            </span>
          </span>
          <span aria-hidden className="text-[#6d7c74]">
            {open ? "▴" : "▾"}
          </span>
        </button>
        <button
          type="button"
          className="shrink-0 text-xs font-semibold text-[#9b2c2c] underline"
          onClick={() => onRemove(line.key)}
        >
          Quitar
        </button>
      </div>
      {open ? (
      <div className="border-t border-[#eee8dc] px-3 py-3">
      <label className="block">
        Descripción
        <input
          className={`${field} mt-1`}
          value={line.label}
          onChange={(event) => onChange(line.key, { label: event.target.value })}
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
            onChange={(event) =>
              onChange(line.key, { qty: Math.max(0, Number(event.target.value) || 0) })
            }
          />
        </label>
        <label>
          Costo unitario
          <input
            type="number"
            min={0}
            className={`${field} mt-1`}
            value={line.costUnitCOP}
            onChange={(event) =>
              onChange(line.key, {
                costUnitCOP: Math.max(0, Number(event.target.value) || 0),
                clientTotalCOP: undefined,
              })
            }
          />
        </label>
        <label>
          Ganancia %
          <input
            type="number"
            className={`${field} mt-1`}
            value={line.marginPercent}
            onChange={(event) =>
              onChange(line.key, {
                marginPercent: Number(event.target.value) || 0,
                clientTotalCOP: undefined,
              })
            }
          />
        </label>
      </div>
      <label className="mt-2 block">
        Aporte interno al total
        <input
          type="number"
          min={0}
          className={`${field} mt-1`}
          value={line.clientTotalCOP ?? Math.round(sale * line.qty)}
          onChange={(event) => {
            const total = Math.max(0, Math.round(Number(event.target.value) || 0));
            const qty = line.qty > 0 ? line.qty : 1;
            const margin =
              line.costUnitCOP > 0
                ? Math.round((total / qty / line.costUnitCOP - 1) * 1000) / 10
                : line.marginPercent;
            onChange(line.key, { clientTotalCOP: total, marginPercent: margin });
          }}
        />
      </label>
      <p className="mt-1 text-xs text-[#6d7c74]">No sale en la cotización. Solo suma al total del proyecto.</p>
      <label className="mt-3 flex items-center gap-2">
        <input
          type="checkbox"
          checked={line.applyIva}
          onChange={(event) => onChange(line.key, { applyIva: event.target.checked })}
        />
        Lleva IVA
      </label>
      <p className="mt-2 text-xs text-[#6d7c74]">
        {line.applyIva ? "Este producto entra en el IVA del proyecto." : "Este producto no lleva IVA."}
      </p>
      </div>
      ) : null}
    </div>
  );
}

export default function KitsPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Kits solares" subtitle="Cargando…">
          <p className="text-sm text-[#4d5c55]">Cargando kits…</p>
        </AppShell>
      }
    >
      <KitsInner />
    </Suspense>
  );
}
