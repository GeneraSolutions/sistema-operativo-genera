"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { EpcProposalView } from "@/components/proposal/EpcProposalView";
import { isAliadoRole } from "@/lib/auth/roles";
import {
  categoryLabel,
  groupInventoryByCategory,
  loadCustomCategories,
  loadInventory,
} from "@/lib/inventory";
import { saveProposal } from "@/lib/proposal-store";
import {
  ACTIVE_QUOTE_KEY,
  loadSavedQuotes,
  mergeQuotes,
  pinActiveQuote,
  putQuoteLines,
  quotesForCotizador,
  quoteDeskPath,
  saveQuoteSnapshot,
  type SavedQuote,
} from "@/lib/saved-quotes";
import { OPEN_QUOTE_KEY } from "@/lib/saved-visits";
import { buildServiceProposal, serviceQuoteTotals } from "@/lib/service-quote";
import {
  emptySolarKit,
  kitToQuoteLines,
  lineFromInventory,
  loadSolarKits,
  saveSolarKits,
  type SolarKit,
  type SolarKitLine,
} from "@/lib/solar-kits";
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
  const searchParams = useSearchParams();
  const router = useRouter();
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [customCats, setCustomCats] = useState<CustomCategory[]>([]);
  const [kits, setKits] = useState<SolarKit[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [draft, setDraft] = useState<SolarKit | null>(null);
  const [addQuery, setAddQuery] = useState("");
  const [addItemId, setAddItemId] = useState("");
  const [addQty, setAddQty] = useState(1);
  const [clientName, setClientName] = useState("");
  const [clientCity, setClientCity] = useState("");
  const [chargeIva, setChargeIva] = useState(true);
  const [gain, setGain] = useState(20);
  const [quoteId, setQuoteId] = useState("");
  const [savedQuotes, setSavedQuotes] = useState<SavedQuote[]>([]);
  const [flash, setFlash] = useState("");
  const [showDoc, setShowDoc] = useState(false);
  const [ready, setReady] = useState(false);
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

  useEffect(() => {
    const items = loadInventory();
    setInventory(items);
    setCustomCats(loadCustomCategories());
    const stored = loadSolarKits(items);
    setKits(stored);
    const urlQuote = searchParams.get("quote");
    if (urlQuote) {
      const quote = loadSavedQuotes().find((row) => row.id === urlQuote && row.kind === "kits");
      if (quote?.quoteLines?.length) {
        const opened = kitFromQuote(quote);
        setDraft(opened);
        setActiveId(opened.id);
        setQuoteId(quote.id);
        setClientName(quote.clientName || "");
        setClientCity(quote.clientCity || "");
        setChargeIva(quote.chargeIva);
        setReady(true);
        return;
      }
    }
    setDraft(stored[0] ? structuredClone(stored[0]) : null);
    setActiveId(stored[0]?.id ?? null);
    setReady(true);
  }, [searchParams]);

  useEffect(() => {
    setSavedQuotes(
      quotesForCotizador(loadSavedQuotes(), {
        aliado,
        username: sessionUser?.username,
        kind: "kits",
      })
    );
  }, [aliado, sessionUser]);

  const grouped = groupInventoryByCategory(
    inventory.filter((item) => item.active !== false),
    customCats,
    addQuery
  );

  const quoteLines = useMemo(() => (draft ? kitToQuoteLines(draft) : []), [draft]);
  const totals = useMemo(
    () =>
      serviceQuoteTotals(quoteLines, inventory, {
        chargeIva,
        clientWithholds: false,
        clientGranContribuyente: false,
      }),
    [quoteLines, inventory, chargeIva]
  );

  const proposal = useMemo(() => {
    if (!draft || !quoteLines.length) return null;
    const built = buildServiceProposal({
      id: quoteId || undefined,
      issuedAt: localISODate(),
      validUntilDays: 15,
      clientName: clientName || "Cliente",
      clientCity: clientCity || "Colombia",
      advancePercent: 50,
      totals,
      serviceDescription: [draft.name, draft.summary, ...draft.notes].filter(Boolean).join("\n"),
    });
    return {
      ...built,
      kind: "kits" as const,
      companyTag: "COTIZACIÓN DE KIT SOLAR · Genera Solutions SAS",
      systemKwp: draft.kwp,
    };
  }, [draft, quoteLines.length, quoteId, clientName, clientCity, totals]);

  function choose(kit: SolarKit) {
    setActiveId(kit.id);
    setDraft(structuredClone(kit));
    setQuoteId("");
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
  }

  function applyGain(percent: number) {
    const next = Number.isFinite(percent) ? percent : 0;
    setGain(next);
    setDraft((current) =>
      current
        ? {
            ...current,
            lines: current.lines.map((line) =>
              line.itemId ? { ...line, marginPercent: next } : line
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
    setAddItemId("");
    setAddQty(1);
  }

  function addCommercial(label: string, applyIva: boolean) {
    if (!draft) return;
    setDraft({
      ...draft,
      lines: [
        ...draft.lines,
        {
          key: `extra-${crypto.randomUUID().slice(0, 8)}`,
          itemId: "",
          qty: 1,
          label,
          marginPercent: label === "Viáticos" ? 0 : gain,
          costUnitCOP: 0,
          applyIva,
        },
      ],
    });
  }

  function saveKit() {
    if (!draft) return;
    const next = kits.some((kit) => kit.id === draft.id)
      ? kits.map((kit) => (kit.id === draft.id ? draft : kit))
      : [draft, ...kits];
    setKits(next);
    saveSolarKits(next);
    setActiveId(draft.id);
    setFlash("Kit guardado en este equipo.");
    window.setTimeout(() => setFlash(""), 3500);
  }

  function createBlank() {
    const kit = emptySolarKit();
    setDraft(kit);
    setActiveId(kit.id);
    setQuoteId("");
    setShowDoc(false);
  }

  async function saveQuote() {
    if (!draft || !proposal) return;
    const id = quoteId || crypto.randomUUID();
    const quote: SavedQuote = {
      id,
      kind: "kits",
      name: `${draft.name} · ${clientName || "Cliente"}`,
      savedAt: new Date().toISOString(),
      serviceDescription: proposal.serviceDescription,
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
      qtyLocked: true,
      toggles,
      channel: aliado ? "aliado" : "genera",
      savedBy: sessionUser?.username,
      savedByName: sessionUser?.name,
    };
    try {
      const saved = saveQuoteSnapshot(quote, { replaceLines: true });
      putQuoteLines(saved.id, quoteLines);
      pinActiveQuote(saved.id);
      sessionStorage.setItem(OPEN_QUOTE_KEY, saved.id);
      sessionStorage.setItem(ACTIVE_QUOTE_KEY, saved.id);
      saveProposal({ ...proposal, id: saved.id });
      setQuoteId(saved.id);
      const url = new URL(window.location.href);
      url.searchParams.set("quote", saved.id);
      router.replace(`${url.pathname}${url.search}`, { scroll: false });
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
          putQuoteLines(saved.id, quoteLines);
        }
      }
      setSavedQuotes(
        quotesForCotizador(loadSavedQuotes(), {
          aliado,
          username: sessionUser?.username,
          kind: "kits",
        })
      );
      setShowDoc(true);
      setFlash(
        res.ok
          ? "Cotización del kit guardada."
          : "Quedó en este equipo. No llegó al servidor."
      );
    } catch {
      setFlash("No se pudo guardar la cotización.");
    }
    window.setTimeout(() => setFlash(""), 4000);
  }

  const equipment = draft?.lines.filter((line) => line.itemId) ?? [];
  const commercial = draft?.lines.filter((line) => !line.itemId) ?? [];
  const missing = equipment.filter((line) => line.missing || !inventory.some((item) => item.id === line.itemId));

  return (
    <AppShell
      title="Kits solares"
      subtitle="Elija un kit, ajuste equipos y sume mano de obra, logística, viáticos y ganancia."
    >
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
              {kit.kwp ? `${kit.kwp.toLocaleString("es-CO")} kWp` : "A medida"}
            </p>
            <h2 className="mt-1 text-lg font-semibold">{kit.name}</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">{kit.summary}</p>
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
            <label className="mt-3 block text-sm font-medium">
              kWp
              <input
                type="number"
                min={0}
                step="0.05"
                className={`${field} mt-1 max-w-[140px]`}
                value={draft.kwp}
                onChange={(event) =>
                  setDraft({ ...draft, kwp: Math.max(0, Number(event.target.value) || 0) })
                }
              />
            </label>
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

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Equipos del inventario</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Sume uno por uno. La cantidad y la ganancia se editan en cada fila.
            </p>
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
                  onChange={patchLine}
                  onRemove={removeLine}
                />
              ))}
            </div>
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
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={chargeIva}
                onChange={(event) => setChargeIva(event.target.checked)}
              />
              Cobrar IVA en los ítems gravados
            </label>
            <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[#6d7c74]">Costo</dt>
                <dd className="font-semibold">{cop.format(totals.costCOP)}</dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">Ganancia</dt>
                <dd className="font-semibold">{cop.format(totals.subtotalCOP - totals.costCOP)}</dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">IVA</dt>
                <dd className="font-semibold">{cop.format(totals.ivaCOP)}</dd>
              </div>
              <div>
                <dt className="text-[#6d7c74]">Total al cliente</dt>
                <dd className="text-lg font-semibold">{cop.format(totals.totalCOP)}</dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl bg-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-white"
                onClick={() => void saveQuote()}
              >
                Guardar cotización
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
            </div>
            {flash ? <p className="mt-3 text-sm text-[#1f6b45]">{flash}</p> : null}
          </section>

          {savedQuotes.length ? (
            <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
              <h2 className="font-semibold">Cotizaciones de kits</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {savedQuotes.slice(0, 8).map((quote) => (
                  <li key={quote.id}>
                    <a className="font-semibold text-[#0f3d2e] underline" href={quoteDeskPath(quote)}>
                      {quote.name}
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

function insertBeforeCommercial(lines: SolarKitLine[], line: SolarKitLine): SolarKitLine[] {
  const index = lines.findIndex((row) => !row.itemId);
  if (index < 0) return [...lines, line];
  return [...lines.slice(0, index), line, ...lines.slice(index)];
}

function kitFromQuote(quote: SavedQuote): SolarKit {
  return {
    id: `quote-${quote.id}`,
    name: quote.name || "Kit solar",
    kwp: quote.systemKwp || 0,
    summary: quote.clientName ? `Cotización de ${quote.clientName}` : "Cotización guardada",
    notes: [],
    lines: (quote.quoteLines ?? []).map((line) => ({
      key: line.key,
      itemId: line.itemId,
      qty: line.qty,
      label: line.label || "Ítem",
      marginPercent: line.marginPercent,
      costUnitCOP: line.costUnitCOP,
      applyIva: line.applyIva,
    })),
  };
}

function KitLineRow({
  line,
  inventory,
  customCats,
  onChange,
  onRemove,
}: {
  line: SolarKitLine;
  inventory: InventoryItem[];
  customCats: CustomCategory[];
  onChange: (key: string, patch: Partial<SolarKitLine>) => void;
  onRemove: (key: string) => void;
}) {
  const item = inventory.find((row) => row.id === line.itemId);
  const sale = Math.round(line.costUnitCOP * (1 + (Number(line.marginPercent) || 0) / 100));
  return (
    <div className="rounded-xl border border-[#eee8dc] p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-[#6d7c74]">
          {item
            ? `${categoryLabel(item.category, customCats)} · ${item.unit}`
            : line.itemId
              ? "No está en el inventario"
              : "Ítem libre"}{" "}
          · {cop.format(sale)} c/u
        </p>
        <button
          type="button"
          className="text-xs font-semibold text-[#9b2c2c] underline"
          onClick={() => onRemove(line.key)}
        >
          Quitar
        </button>
      </div>
      <label className="mt-2 block">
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
              onChange(line.key, { costUnitCOP: Math.max(0, Number(event.target.value) || 0) })
            }
          />
        </label>
        <label>
          Ganancia %
          <input
            type="number"
            className={`${field} mt-1`}
            value={line.marginPercent}
            onChange={(event) => onChange(line.key, { marginPercent: Number(event.target.value) || 0 })}
          />
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2">
        <input
          type="checkbox"
          checked={line.applyIva}
          onChange={(event) => onChange(line.key, { applyIva: event.target.checked })}
        />
        Lleva IVA
      </label>
      <p className="mt-2 font-semibold">
        {cop.format(sale * line.qty)}
        {line.applyIva ? " · con IVA" : " · sin IVA"}
      </p>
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
