"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import {
  applyGastoBundle,
  loadCompras,
  loadGastoBundle,
  mergeGastoBundle,
  type CompraGasto,
} from "@/lib/gastos";
import {
  loadSavedQuotes,
  mergeQuotes,
  putQuoteLines,
  quoteDeskPath,
  saveQuoteSnapshot,
  type SavedQuote,
} from "@/lib/saved-quotes";
import {
  emptyContabilidad,
  loadContabilidad,
  mergeContabilidad,
  persistContabilidadCloud,
  projectLedgers,
  purchaseSplit,
  saveContabilidad,
  splitIvaIncluded,
  taxObligations,
  type Collection,
  type ContabilidadBundle,
  type PayrollEntry,
  type PurchaseTax,
  type SaleInvoice,
} from "@/lib/contabilidad";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const field =
  "w-full rounded-xl border border-[#d8d2c4] bg-[#fbfaf6] px-3 py-2.5 text-sm";

type Tab =
  | "resumen"
  | "obras"
  | "compras"
  | "ventas"
  | "impuestos"
  | "nomina"
  | "cierre";

const TABS: { id: Tab; label: string }[] = [
  { id: "resumen", label: "Resumen" },
  { id: "obras", label: "Obras" },
  { id: "compras", label: "Compras" },
  { id: "ventas", label: "Ventas y cobros" },
  { id: "impuestos", label: "Impuestos" },
  { id: "nomina", label: "Nómina" },
  { id: "cierre", label: "Cierre de obra" },
];

function money(n: number) {
  return cop.format(Math.round(n || 0));
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function num(value: string) {
  const n = Number(String(value).replace(/[^\d.-]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

export default function ContabilidadPage() {
  const [tab, setTab] = useState<Tab>("resumen");
  const [bundle, setBundle] = useState<ContabilidadBundle>(emptyContabilidad);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [compras, setCompras] = useState<CompraGasto[]>([]);
  const [year, setYear] = useState(new Date().getFullYear());
  const [flash, setFlash] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [projectId, setProjectId] = useState("");

  const [saleDraft, setSaleDraft] = useState({
    clientName: "",
    nit: "",
    invoiceNumber: "",
    date: today(),
    baseCOP: "",
    ivaCOP: "",
    reteFuenteCOP: "",
    reteIcaCOP: "",
    reteIvaCOP: "",
  });
  const [cobroDraft, setCobroDraft] = useState({
    kind: "cobro" as "anticipo" | "cobro",
    date: today(),
    amountCOP: "",
    ivaCOP: "",
    retencionesCOP: "",
    notes: "",
  });
  const [payrollDraft, setPayrollDraft] = useState({
    period: today().slice(0, 7),
    salariosCOP: "",
    seguridadSocialCOP: "",
    prestacionesCOP: "",
    reteFuenteLaboralCOP: "",
  });

  function commit(next: ContabilidadBundle) {
    const saved = saveContabilidad(next);
    setBundle(saved);
    void persistContabilidadCloud(saved);
  }

  useEffect(() => {
    const local = loadContabilidad();
    setBundle(local);
    setQuotes(loadSavedQuotes());
    setCompras(loadCompras());
    const first = loadGastoBundle().projects[0]?.id || "";
    setProjectId(first);
    setHydrated(true);

    void Promise.all([
      fetch("/api/contabilidad", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/archivo", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([remoteBooks, archivo]) => {
        if (remoteBooks) {
          const merged = mergeContabilidad(loadContabilidad(), remoteBooks);
          setBundle(saveContabilidad(merged));
        }
        if (archivo?.gastos) {
          const gastos = mergeGastoBundle(loadGastoBundle(), archivo.gastos);
          applyGastoBundle(gastos);
          setCompras(gastos.compras);
          if (!projectId && gastos.projects[0]) setProjectId(gastos.projects[0].id);
        }
        if (archivo?.quotes) {
          const nextQuotes = mergeQuotes(loadSavedQuotes(), archivo.quotes);
          nextQuotes.forEach((q) => {
            try {
              saveQuoteSnapshot(q, { replaceLines: false });
              if (q.quoteLines?.length) putQuoteLines(q.id, q.quoteLines);
            } catch {
              /* quota */
            }
          });
          setQuotes(nextQuotes);
        }
      })
      .catch(() => undefined);
    // projectId is only a boot hint
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ledgers = useMemo(
    () => (hydrated ? projectLedgers(bundle) : []),
    [bundle, hydrated, compras, quotes]
  );
  const obligations = useMemo(
    () => (hydrated ? taxObligations(bundle, year) : []),
    [bundle, hydrated, year, compras, quotes]
  );

  const active = ledgers.find((row) => row.project.id === projectId) ?? ledgers[0];

  const totals = useMemo(() => {
    const costo = ledgers.reduce((s, row) => s + row.costoBaseCOP, 0);
    const venta = ledgers.reduce(
      (s, row) => s + (row.facturadoBaseCOP || row.contractedCOP),
      0
    );
    const cobrado = ledgers.reduce((s, row) => s + row.cobradoCOP, 0);
    const anticipos = ledgers.reduce((s, row) => s + row.anticiposCOP, 0);
    const anticipoPorFacturar = ledgers.reduce(
      (s, row) => s + row.anticipoPorFacturarCOP,
      0
    );
    const comprasSinPartir = ledgers.reduce((s, row) => s + row.comprasSinPartir, 0);
    const porCobrar = ledgers.reduce((s, row) => {
      const total = row.facturadoCOP || row.contractedTotalCOP;
      return s + Math.max(0, total - row.cobradoCOP);
    }, 0);
    const porPagar = bundle.purchaseTax
      .filter((row) => row.pendingPay)
      .reduce((s, row) => {
        const compra = compras.find((c) => c.id === row.compraId);
        return s + (compra?.totalCOP || row.baseCOP + row.ivaCOP);
      }, 0);
    const ivaCobrado = bundle.sales.reduce((s, row) => s + row.ivaCOP, 0);
    const retenciones =
      bundle.sales.reduce(
        (s, row) => s + row.reteFuenteCOP + row.reteIcaCOP + row.reteIvaCOP,
        0
      ) +
      bundle.purchaseTax.reduce(
        (s, row) => s + row.reteFuenteCOP + row.reteIvaCOP,
        0
      );
    return {
      costo,
      venta,
      cobrado,
      porCobrar,
      porPagar,
      utilidad: venta - costo,
      ivaCobrado,
      retenciones,
      anticipos,
      anticipoPorFacturar,
      comprasSinPartir,
    };
  }, [ledgers, bundle, compras]);

  const upcoming = obligations
    .filter((row) => row.dueDate >= today() && !row.paidAt)
    .slice(0, 8);

  function purchaseTax(compraId: string): PurchaseTax {
    return (
      bundle.purchaseTax.find((row) => row.compraId === compraId) ?? {
        compraId,
        nit: "",
        invoiceNumber: "",
        baseCOP: 0,
        ivaCOP: 0,
        reteFuenteCOP: 0,
        reteIvaCOP: 0,
        sinIva: false,
        updatedAt: new Date().toISOString(),
      }
    );
  }

  function savePurchaseTax(compra: CompraGasto, patch: Partial<PurchaseTax>) {
    const current = purchaseTax(compra.id);
    const nextRow: PurchaseTax = {
      ...current,
      ...patch,
      compraId: compra.id,
      updatedAt: new Date().toISOString(),
    };
    commit({
      ...bundle,
      purchaseTax: [
        nextRow,
        ...bundle.purchaseTax.filter((row) => row.compraId !== compra.id),
      ],
    });
  }

  function addSale() {
    if (!active) {
      setFlash("Primero cree un proyecto en Gastos.");
      return;
    }
    const baseCOP = num(saleDraft.baseCOP);
    if (!saleDraft.invoiceNumber.trim() || baseCOP <= 0) {
      setFlash("La factura de venta necesita número y base.");
      return;
    }
    const now = new Date().toISOString();
    const row: SaleInvoice = {
      id: crypto.randomUUID(),
      projectId: active.project.id,
      clientName: saleDraft.clientName.trim() || active.project.clientName || active.project.name,
      nit: saleDraft.nit.trim(),
      invoiceNumber: saleDraft.invoiceNumber.trim(),
      date: saleDraft.date || today(),
      baseCOP,
      ivaCOP: num(saleDraft.ivaCOP),
      reteFuenteCOP: num(saleDraft.reteFuenteCOP),
      reteIcaCOP: num(saleDraft.reteIcaCOP),
      reteIvaCOP: num(saleDraft.reteIvaCOP),
      createdAt: now,
      updatedAt: now,
    };
    commit({ ...bundle, sales: [row, ...bundle.sales] });
    setSaleDraft((d) => ({ ...d, invoiceNumber: "", baseCOP: "", ivaCOP: "" }));
    setFlash("Factura de venta registrada.");
  }

  function addCollection() {
    if (!active) return;
    const amountCOP = num(cobroDraft.amountCOP);
    if (amountCOP <= 0) {
      setFlash("El cobro necesita un valor.");
      return;
    }
    const now = new Date().toISOString();
    const row: Collection = {
      id: crypto.randomUUID(),
      projectId: active.project.id,
      kind: cobroDraft.kind,
      date: cobroDraft.date || today(),
      amountCOP,
      ivaCOP: cobroDraft.kind === "anticipo" ? 0 : num(cobroDraft.ivaCOP),
      retencionesCOP: num(cobroDraft.retencionesCOP),
      notes: cobroDraft.notes.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    };
    commit({ ...bundle, collections: [row, ...bundle.collections] });
    setCobroDraft((d) => ({ ...d, amountCOP: "", ivaCOP: "", retencionesCOP: "", notes: "" }));
    setFlash(
      cobroDraft.kind === "anticipo"
        ? "Anticipo registrado. El IVA se causa cuando se facture."
        : "Cobro registrado."
    );
  }

  function saveBooks(contractedCOP: number, quoteId: string, notes: string, closed: boolean) {
    if (!active) return;
    const now = new Date().toISOString();
    const prev = bundle.books.find((row) => row.projectId === active.project.id);
    const row = {
      projectId: active.project.id,
      quoteId: quoteId || undefined,
      contractedCOP,
      notes: notes.trim() || undefined,
      closedAt: closed ? prev?.closedAt || now : undefined,
      updatedAt: now,
    };
    commit({
      ...bundle,
      books: [row, ...bundle.books.filter((b) => b.projectId !== active.project.id)],
    });
    setFlash(closed ? "Obra cerrada con el costo real." : "Datos de la obra guardados.");
  }

  function addPayroll() {
    const now = new Date().toISOString();
    const row: PayrollEntry = {
      id: payrollDraft.period,
      period: payrollDraft.period,
      salariosCOP: num(payrollDraft.salariosCOP),
      seguridadSocialCOP: num(payrollDraft.seguridadSocialCOP),
      prestacionesCOP: num(payrollDraft.prestacionesCOP),
      reteFuenteLaboralCOP: num(payrollDraft.reteFuenteLaboralCOP),
      paid: false,
      updatedAt: now,
    };
    commit({
      ...bundle,
      payroll: [row, ...bundle.payroll.filter((p) => p.period !== row.period)],
    });
    setFlash("Nómina del periodo guardada.");
  }

  function markTax(id: string, estimatedCOP: number) {
    const now = new Date().toISOString();
    commit({
      ...bundle,
      taxPayments: [
        { obligationId: id, paidCOP: estimatedCOP, paidAt: now },
        ...bundle.taxPayments.filter((p) => p.obligationId !== id),
      ],
    });
    setFlash("Obligación marcada como pagada. Confirme el valor con el contador.");
  }

  if (!hydrated) {
    return (
      <AppShell title="Contabilidad" subtitle="Cargando…">
        <p className="text-sm text-[#6d7c74]">Cargando…</p>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Contabilidad"
      subtitle="Obras, facturas, cobros e impuestos. Gastos y el cotizador siguen en su apartado."
      actions={
        <>
          <Link href="/gastos" className="os-btn os-btn-ghost">
            Gastos
          </Link>
          <Link href="/cotizador" className="os-btn os-btn-ghost">
            Cotizador
          </Link>
        </>
      }
    >
      {flash ? <p className="mb-3 text-sm text-[#1f6b45]">{flash}</p> : null}

      <p className="mb-4 max-w-3xl text-sm leading-6 text-[#4d5c55]">
        Este es el libro de control. Las compras y los pagos se siguen registrando
        en Gastos. El precio cotizado sale del Cotizador y aquí se puede corregir
        al valor contratado. La declaración ante la DIAN y el municipio la presenta
        el contador; las fechas de abajo son de referencia.
      </p>

      <div className="mb-5 flex flex-wrap gap-2">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={
              tab === item.id ? "os-btn os-btn-primary" : "os-btn os-btn-ghost"
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "resumen" ? (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi label="Costo sin IVA" value={money(totals.costo)} />
            <Kpi label="Venta sin IVA" value={money(totals.venta)} />
            <Kpi label="Utilidad sin IVA, antes de renta" value={money(totals.utilidad)} />
            <Kpi label="Cobrado" value={money(totals.cobrado)} />
            <Kpi label="Anticipos recibidos" value={money(totals.anticipos)} />
            <Kpi label="Anticipo cobrado y aún sin facturar" value={money(totals.anticipoPorFacturar)} />
            <Kpi label="Por cobrar, con IVA" value={money(totals.porCobrar)} />
            <Kpi label="Compras por pagar" value={money(totals.porPagar)} />
            <Kpi label="IVA facturado, no es caja libre" value={money(totals.ivaCobrado)} />
            <Kpi label="Retenciones por consignar" value={money(totals.retenciones)} />
            <Kpi label="Compras sin partir base e IVA" value={String(totals.comprasSinPartir)} />
          </div>
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Próximas obligaciones</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Fechas de referencia según los dos últimos dígitos del NIT. Confírmelas
              en el calendario oficial de la DIAN y del municipio.
            </p>
            {upcoming.length ? (
              <ul className="mt-3 divide-y divide-[#eee8dc]">
                {upcoming.map((row) => (
                  <li key={row.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                    <span>
                      {row.label} · {row.period}
                    </span>
                    <span className="text-[#4d5c55]">
                      {row.dueDate} · {money(row.estimatedCOP)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-[#6d7c74]">
                No quedan obligaciones pendientes en lo que resta del año.
              </p>
            )}
          </section>
        </div>
      ) : null}

      {tab === "obras" || tab === "cierre" ? (
        <div className="space-y-5">
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="font-semibold">
                  {tab === "cierre" ? "Cierre de obra" : "Costo real por obra"}
                </h2>
                <p className="mt-1 text-sm text-[#4d5c55]">
                  El costo sale de las compras y los pagos de Gastos. La cotización
                  se amarra por el nombre del cliente y se puede cambiar.
                </p>
              </div>
              <label className="text-sm">
                Obra
                <select
                  className={`${field} mt-1 min-w-56`}
                  value={active?.project.id || ""}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  {ledgers.map((row) => (
                    <option key={row.project.id} value={row.project.id}>
                      {row.project.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!ledgers.length ? (
              <p className="mt-4 text-sm text-[#6d7c74]">
                Todavía no hay proyectos.{" "}
                <Link href="/gastos" className="underline">
                  Créelos en Gastos
                </Link>
                .
              </p>
            ) : null}
          </section>

          {tab === "obras" ? (
            <div className="overflow-x-auto rounded-2xl border border-[#ddd6c8] bg-white">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-[#f7f4ee] text-[#4d5c55]">
                  <tr>
                    <th className="px-3 py-2 font-medium">Obra</th>
                    <th className="px-3 py-2 font-medium">Cotizado sin IVA</th>
                    <th className="px-3 py-2 font-medium">Contratado sin IVA</th>
                    <th className="px-3 py-2 font-medium">Costo sin IVA</th>
                    <th className="px-3 py-2 font-medium">Utilidad sin IVA</th>
                    <th className="px-3 py-2 font-medium">Anticipo</th>
                    <th className="px-3 py-2 font-medium">Cobrado</th>
                  </tr>
                </thead>
                <tbody>
                  {ledgers.map((row) => (
                    <tr key={row.project.id} className="border-t border-[#eee8dc]">
                      <td className="px-3 py-2">
                        <button
                          type="button"
                          className="text-left font-medium"
                          onClick={() => {
                            setProjectId(row.project.id);
                            setTab("cierre");
                          }}
                        >
                          {row.project.name}
                        </button>
                        <div className="text-xs text-[#6d7c74]">
                          {row.quote ? row.quote.name : "Sin cotización amarrada"}
                        </div>
                      </td>
                      <td className="px-3 py-2">{money(row.quotedCOP)}</td>
                      <td className="px-3 py-2">{money(row.contractedCOP)}</td>
                      <td className="px-3 py-2">{money(row.costoBaseCOP)}</td>
                      <td className="px-3 py-2">{money(row.utilidadCOP)}</td>
                      <td className="px-3 py-2">{money(row.anticiposCOP)}</td>
                      <td className="px-3 py-2">{money(row.cobradoCOP)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === "cierre" && active ? (
            <ClosePanel
              key={active.project.id}
              ledgerName={active.project.name}
              quotedCOP={active.quotedCOP}
              quotedIvaCOP={active.quotedIvaCOP}
              contractedCOP={active.contractedCOP}
              contractedTotalCOP={active.contractedTotalCOP}
              costoRealCOP={active.costoBaseCOP}
              comprasCOP={active.comprasCOP}
              pagosCOP={active.pagosCOP}
              facturadoCOP={active.facturadoCOP}
              facturadoBaseCOP={active.facturadoBaseCOP}
              cobradoCOP={active.cobradoCOP}
              anticiposCOP={active.anticiposCOP}
              anticipoEsperadoCOP={active.anticipoEsperadoCOP}
              anticipoPorFacturarCOP={active.anticipoPorFacturarCOP}
              utilidadCOP={active.utilidadCOP}
              comprasSinPartir={active.comprasSinPartir}
              ivaGeneradoCOP={active.facturadoIvaCOP}
              ivaDescontableCOP={active.ivaDescontableCOP}
              ivaNetoCOP={active.ivaNetoCOP}
              reteFuenteCOP={active.reteFuenteCOP}
              reteIcaCOP={active.reteIcaCOP}
              reteIvaCOP={active.reteIvaCOP}
              retePracticadaCOP={active.retePracticadaCOP}
              icaCOP={active.icaCOP}
              rentaCOP={active.rentaCOP}
              apartarCOP={active.apartarCOP}
              closedAt={active.books?.closedAt}
              notes={active.books?.notes || ""}
              quoteId={active.books?.quoteId || active.quote?.id || ""}
              quotes={quotes}
              onSave={saveBooks}
            />
          ) : null}
        </div>
      ) : null}

      {tab === "compras" ? (
        <section className="space-y-3">
          <p className="text-sm text-[#4d5c55]">
            Las compras vienen de Gastos. Aquí se completa NIT, número de factura,
            base, IVA y retenciones. Si la factura todavía no se ha pagado, márquela.
          </p>
          {!compras.length ? (
            <p className="text-sm text-[#6d7c74]">
              No hay compras.{" "}
              <Link href="/gastos" className="underline">
                Regístrelas en Gastos
              </Link>
              .
            </p>
          ) : null}
          {compras
            .slice()
            .sort((a, b) => b.date.localeCompare(a.date))
            .map((compra) => {
              const tax = purchaseTax(compra.id);
              const split = purchaseSplit(compra, tax);
              const suggested = splitIvaIncluded(compra.totalCOP);
              const project = ledgers.find((row) => row.project.id === compra.projectId);
              const support = compra.invoiceDataUrl || "";
              const supportIsImage =
                support.startsWith("data:image") || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(support);
              return (
                <article
                  key={compra.id}
                  className="rounded-2xl border border-[#ddd6c8] bg-white p-4"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{compra.supplier}</h3>
                      <p className="text-sm text-[#4d5c55]">
                        {compra.date} · {project?.project.name || "Sin proyecto"} ·{" "}
                        {money(compra.totalCOP)}
                        {compra.invoiceName ? ` · ${compra.invoiceName}` : ""}
                      </p>
                      <p className="mt-1 text-sm text-[#4d5c55]">
                        {split.split
                          ? `Base ${money(split.baseCOP)} · IVA ${money(split.ivaCOP)}`
                          : "Falta partir esta compra en base e IVA."}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={Boolean(tax.pendingPay)}
                        onChange={(e) =>
                          savePurchaseTax(compra, { pendingPay: e.target.checked })
                        }
                      />
                      Por pagar
                    </label>
                  </div>
                  <div className="mt-3">
                    {support ? (
                      supportIsImage ? (
                        <a href={support} target="_blank" rel="noreferrer">
                          <img
                            src={support}
                            alt={compra.invoiceName || "Soporte de la compra"}
                            className="max-h-48 rounded-xl border border-[#ddd6c8] object-contain"
                          />
                        </a>
                      ) : (
                        <a href={support} target="_blank" rel="noreferrer" className="text-sm underline">
                          Ver soporte de Gastos
                        </a>
                      )
                    ) : (
                      <p className="text-sm text-[#6d7c74]">
                        Esta compra no tiene foto ni PDF.{" "}
                        <Link href="/gastos" className="underline">
                          Adjúntelo en Gastos
                        </Link>
                        .
                      </p>
                    )}
                  </div>
                  {!split.split ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        onClick={() =>
                          savePurchaseTax(compra, {
                            baseCOP: suggested.baseCOP,
                            ivaCOP: suggested.ivaCOP,
                            sinIva: false,
                          })
                        }
                      >
                        Partir el total con IVA 19%
                      </button>
                      <button
                        type="button"
                        className="os-btn os-btn-ghost"
                        onClick={() =>
                          savePurchaseTax(compra, {
                            baseCOP: compra.totalCOP,
                            ivaCOP: 0,
                            sinIva: true,
                          })
                        }
                      >
                        Esta compra no tiene IVA
                      </button>
                    </div>
                  ) : null}
                  <div
                    key={`${compra.id}-${tax.baseCOP}-${tax.ivaCOP}-${tax.sinIva ? 1 : 0}`}
                    className="mt-3 grid gap-2 sm:grid-cols-3"
                  >
                    <input
                      className={field}
                      placeholder="NIT del proveedor"
                      defaultValue={tax.nit}
                      onBlur={(e) => savePurchaseTax(compra, { nit: e.target.value })}
                    />
                    <input
                      className={field}
                      placeholder="Número de factura"
                      defaultValue={tax.invoiceNumber}
                      onBlur={(e) =>
                        savePurchaseTax(compra, { invoiceNumber: e.target.value })
                      }
                    />
                    <input
                      className={field}
                      placeholder="Base"
                      defaultValue={tax.baseCOP || ""}
                      onBlur={(e) =>
                        savePurchaseTax(compra, { baseCOP: num(e.target.value) })
                      }
                    />
                    <input
                      className={field}
                      placeholder="IVA descontable"
                      defaultValue={tax.ivaCOP || ""}
                      onBlur={(e) =>
                        savePurchaseTax(compra, { ivaCOP: num(e.target.value) })
                      }
                    />
                    <input
                      className={field}
                      placeholder="ReteFuente practicada"
                      defaultValue={tax.reteFuenteCOP || ""}
                      onBlur={(e) =>
                        savePurchaseTax(compra, { reteFuenteCOP: num(e.target.value) })
                      }
                    />
                    <input
                      className={field}
                      placeholder="ReteIVA practicada"
                      defaultValue={tax.reteIvaCOP || ""}
                      onBlur={(e) =>
                        savePurchaseTax(compra, { reteIvaCOP: num(e.target.value) })
                      }
                    />
                  </div>
                </article>
              );
            })}
        </section>
      ) : null}

      {tab === "ventas" ? (
        <div className="space-y-5">
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Factura de venta</h2>
            <label className="mt-3 block text-sm">
              Obra
              <select
                className={`${field} mt-1`}
                value={active?.project.id || ""}
                onChange={(e) => setProjectId(e.target.value)}
              >
                {ledgers.map((row) => (
                  <option key={row.project.id} value={row.project.id}>
                    {row.project.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <input className={field} placeholder="Cliente" value={saleDraft.clientName} onChange={(e) => setSaleDraft({ ...saleDraft, clientName: e.target.value })} />
              <input className={field} placeholder="NIT" value={saleDraft.nit} onChange={(e) => setSaleDraft({ ...saleDraft, nit: e.target.value })} />
              <input className={field} placeholder="Número" value={saleDraft.invoiceNumber} onChange={(e) => setSaleDraft({ ...saleDraft, invoiceNumber: e.target.value })} />
              <input className={field} type="date" value={saleDraft.date} onChange={(e) => setSaleDraft({ ...saleDraft, date: e.target.value })} />
              <input className={field} placeholder="Base" value={saleDraft.baseCOP} onChange={(e) => setSaleDraft({ ...saleDraft, baseCOP: e.target.value })} />
              <input className={field} placeholder="IVA" value={saleDraft.ivaCOP} onChange={(e) => setSaleDraft({ ...saleDraft, ivaCOP: e.target.value })} />
              <input className={field} placeholder="ReteFuente que nos practican" value={saleDraft.reteFuenteCOP} onChange={(e) => setSaleDraft({ ...saleDraft, reteFuenteCOP: e.target.value })} />
              <input className={field} placeholder="ReteICA que nos practican" value={saleDraft.reteIcaCOP} onChange={(e) => setSaleDraft({ ...saleDraft, reteIcaCOP: e.target.value })} />
              <input className={field} placeholder="ReteIVA que nos practican" value={saleDraft.reteIvaCOP} onChange={(e) => setSaleDraft({ ...saleDraft, reteIvaCOP: e.target.value })} />
            </div>
            <button type="button" className="os-btn os-btn-primary mt-3" onClick={addSale}>
              Registrar venta
            </button>
          </section>

          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Cobro</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              El anticipo entra a caja. El IVA se causa cuando se registra la factura
              de venta, no cuando llega el anticipo.
              {active
                ? ` Anticipo esperado de esta obra: ${money(active.anticipoEsperadoCOP)}.`
                : ""}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <select
                className={field}
                value={cobroDraft.kind}
                onChange={(e) =>
                  setCobroDraft({
                    ...cobroDraft,
                    kind: e.target.value === "anticipo" ? "anticipo" : "cobro",
                  })
                }
              >
                <option value="cobro">Cobro de factura</option>
                <option value="anticipo">Anticipo</option>
              </select>
              <input className={field} type="date" value={cobroDraft.date} onChange={(e) => setCobroDraft({ ...cobroDraft, date: e.target.value })} />
              <input className={field} placeholder="Valor recibido" value={cobroDraft.amountCOP} onChange={(e) => setCobroDraft({ ...cobroDraft, amountCOP: e.target.value })} />
              <input className={field} placeholder="IVA incluido en el cobro" value={cobroDraft.ivaCOP} onChange={(e) => setCobroDraft({ ...cobroDraft, ivaCOP: e.target.value })} />
              <input className={field} placeholder="Retenciones descontadas" value={cobroDraft.retencionesCOP} onChange={(e) => setCobroDraft({ ...cobroDraft, retencionesCOP: e.target.value })} />
              <input className={field} placeholder="Nota" value={cobroDraft.notes} onChange={(e) => setCobroDraft({ ...cobroDraft, notes: e.target.value })} />
            </div>
            <button type="button" className="os-btn os-btn-primary mt-3" onClick={addCollection}>
              Registrar cobro
            </button>
          </section>

          <section className="rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Movimientos</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {bundle.sales.map((row) => (
                <li key={row.id} className="flex justify-between gap-3 border-b border-[#eee8dc] py-2">
                  <span>
                    Venta {row.invoiceNumber} · {row.clientName} · {row.date}
                  </span>
                  <span>{money(row.baseCOP + row.ivaCOP)}</span>
                </li>
              ))}
              {bundle.collections.map((row) => (
                <li key={row.id} className="flex justify-between gap-3 border-b border-[#eee8dc] py-2">
                  <span>
                    {row.kind === "anticipo" ? "Anticipo" : "Cobro"} · {row.date}
                    {row.notes ? ` · ${row.notes}` : ""}
                  </span>
                  <span>{money(row.amountCOP)}</span>
                </li>
              ))}
              {!bundle.sales.length && !bundle.collections.length ? (
                <li className="text-[#6d7c74]">Todavía no hay ventas ni cobros.</li>
              ) : null}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "impuestos" ? (
        <div className="space-y-5">
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Datos para el calendario</h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-4">
              <label className="text-sm">
                Dos últimos dígitos del NIT
                <input
                  className={`${field} mt-1`}
                  value={bundle.settings.nitLastTwo}
                  onChange={(e) =>
                    commit({
                      ...bundle,
                      settings: {
                        ...bundle.settings,
                        nitLastTwo: Math.max(0, Math.min(99, num(e.target.value))),
                      },
                    })
                  }
                />
              </label>
              <label className="text-sm">
                Periodo de IVA
                <select
                  className={`${field} mt-1`}
                  value={bundle.settings.ivaPeriod}
                  onChange={(e) =>
                    commit({
                      ...bundle,
                      settings: {
                        ...bundle.settings,
                        ivaPeriod:
                          e.target.value === "cuatrimestral"
                            ? "cuatrimestral"
                            : "bimestral",
                      },
                    })
                  }
                >
                  <option value="bimestral">Bimestral</option>
                  <option value="cuatrimestral">Cuatrimestral</option>
                </select>
              </label>
              <label className="text-sm">
                Municipio del ICA
                <input
                  className={`${field} mt-1`}
                  value={bundle.settings.municipio}
                  onChange={(e) =>
                    commit({
                      ...bundle,
                      settings: { ...bundle.settings, municipio: e.target.value },
                    })
                  }
                />
              </label>
              <label className="text-sm">
                Año
                <input
                  className={`${field} mt-1`}
                  value={year}
                  onChange={(e) => setYear(num(e.target.value) || year)}
                />
              </label>
            </div>
            <p className="mt-3 text-sm text-[#4d5c55]">
              El IVA a pagar es el IVA de las ventas menos el IVA de las compras y
              el ReteIVA que le practicaron. El ICA usa la tarifa ya configurada en
              el cotizador. La renta es una estimación sobre la utilidad del año.
            </p>
          </section>
          <div className="overflow-x-auto rounded-2xl border border-[#ddd6c8] bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-[#f7f4ee] text-[#4d5c55]">
                <tr>
                  <th className="px-3 py-2 font-medium">Obligación</th>
                  <th className="px-3 py-2 font-medium">Periodo</th>
                  <th className="px-3 py-2 font-medium">Fecha de referencia</th>
                  <th className="px-3 py-2 font-medium">Estimado</th>
                  <th className="px-3 py-2 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {obligations.map((row) => (
                  <tr key={row.id} className="border-t border-[#eee8dc]">
                    <td className="px-3 py-2">{row.label}</td>
                    <td className="px-3 py-2">{row.period}</td>
                    <td className="px-3 py-2">{row.dueDate}</td>
                    <td className="px-3 py-2">{money(row.estimatedCOP)}</td>
                    <td className="px-3 py-2">
                      {row.paidAt ? (
                        `Pagado ${row.paidAt.slice(0, 10)}`
                      ) : (
                        <button
                          type="button"
                          className="underline"
                          onClick={() => markTax(row.id, row.estimatedCOP)}
                        >
                          Marcar pagado
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {tab === "nomina" ? (
        <div className="space-y-5">
          <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
            <h2 className="font-semibold">Nómina del mes</h2>
            <p className="mt-1 text-sm text-[#4d5c55]">
              Los pagos a trabajadores de una obra siguen en Gastos. Aquí va la
              nómina de planta: salarios, seguridad social, prestaciones y la
              retención laboral.
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <input className={field} type="month" value={payrollDraft.period} onChange={(e) => setPayrollDraft({ ...payrollDraft, period: e.target.value })} />
              <input className={field} placeholder="Salarios" value={payrollDraft.salariosCOP} onChange={(e) => setPayrollDraft({ ...payrollDraft, salariosCOP: e.target.value })} />
              <input className={field} placeholder="Seguridad social" value={payrollDraft.seguridadSocialCOP} onChange={(e) => setPayrollDraft({ ...payrollDraft, seguridadSocialCOP: e.target.value })} />
              <input className={field} placeholder="Prestaciones" value={payrollDraft.prestacionesCOP} onChange={(e) => setPayrollDraft({ ...payrollDraft, prestacionesCOP: e.target.value })} />
              <input className={field} placeholder="Retención laboral" value={payrollDraft.reteFuenteLaboralCOP} onChange={(e) => setPayrollDraft({ ...payrollDraft, reteFuenteLaboralCOP: e.target.value })} />
            </div>
            <button type="button" className="os-btn os-btn-primary mt-3" onClick={addPayroll}>
              Guardar nómina
            </button>
          </section>
          <ul className="space-y-2 text-sm">
            {bundle.payroll.map((row) => (
              <li key={row.id} className="rounded-2xl border border-[#ddd6c8] bg-white px-4 py-3">
                {row.period} · salarios {money(row.salariosCOP)} · seguridad social{" "}
                {money(row.seguridadSocialCOP)} · prestaciones {money(row.prestacionesCOP)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </AppShell>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-[#ddd6c8] bg-white p-4">
      <p className="text-xs text-[#6d7c74]">{label}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}

function ClosePanel({
  ledgerName,
  quotedCOP,
  quotedIvaCOP,
  contractedCOP,
  contractedTotalCOP,
  costoRealCOP,
  comprasCOP,
  pagosCOP,
  facturadoCOP,
  facturadoBaseCOP,
  cobradoCOP,
  anticiposCOP,
  anticipoEsperadoCOP,
  anticipoPorFacturarCOP,
  utilidadCOP,
  comprasSinPartir,
  ivaGeneradoCOP,
  ivaDescontableCOP,
  ivaNetoCOP,
  reteFuenteCOP,
  reteIcaCOP,
  reteIvaCOP,
  retePracticadaCOP,
  icaCOP,
  rentaCOP,
  apartarCOP,
  closedAt,
  notes,
  quoteId,
  quotes,
  onSave,
}: {
  ledgerName: string;
  quotedCOP: number;
  quotedIvaCOP: number;
  contractedCOP: number;
  contractedTotalCOP: number;
  costoRealCOP: number;
  comprasCOP: number;
  pagosCOP: number;
  facturadoCOP: number;
  facturadoBaseCOP: number;
  cobradoCOP: number;
  anticiposCOP: number;
  anticipoEsperadoCOP: number;
  anticipoPorFacturarCOP: number;
  utilidadCOP: number;
  comprasSinPartir: number;
  ivaGeneradoCOP: number;
  ivaDescontableCOP: number;
  ivaNetoCOP: number;
  reteFuenteCOP: number;
  reteIcaCOP: number;
  reteIvaCOP: number;
  retePracticadaCOP: number;
  icaCOP: number;
  rentaCOP: number;
  apartarCOP: number;
  closedAt?: string;
  notes: string;
  quoteId: string;
  quotes: SavedQuote[];
  onSave: (contractedCOP: number, quoteId: string, notes: string, closed: boolean) => void;
}) {
  const [contracted, setContracted] = useState(String(contractedCOP || ""));
  const [quote, setQuote] = useState(quoteId);
  const [note, setNote] = useState(notes);
  const chosen = quotes.find((q) => q.id === quote);

  return (
    <section className="os-panel rounded-2xl border border-[#ddd6c8] bg-white p-5">
      <h2 className="font-semibold">{ledgerName}</h2>
      <p className="mt-1 text-sm text-[#4d5c55]">
        {closedAt ? `Cerrada el ${closedAt.slice(0, 10)}.` : "Obra abierta."} Cotizado
        sin IVA {money(quotedCOP)}, IVA cotizado {money(quotedIvaCOP)}. Contratado
        con IVA {money(contractedTotalCOP)}. Compras {money(comprasCOP)}. Pagos{" "}
        {money(pagosCOP)}. Costo sin IVA {money(costoRealCOP)}. Facturado{" "}
        {money(facturadoCOP)}, base {money(facturadoBaseCOP)}. Cobrado{" "}
        {money(cobradoCOP)}. Utilidad sin IVA {money(utilidadCOP)}.
      </p>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <p className="text-sm">Anticipo esperado: {money(anticipoEsperadoCOP)}</p>
        <p className="text-sm">Anticipo recibido: {money(anticiposCOP)}</p>
        <p className="text-sm">
          Anticipo cobrado y aún sin facturar: {money(anticipoPorFacturarCOP)}
        </p>
        <p className="text-sm">
          Compras sin partir: {comprasSinPartir}
        </p>
        <p className="text-sm">IVA generado: {money(ivaGeneradoCOP)}</p>
        <p className="text-sm">IVA descontable: {money(ivaDescontableCOP)}</p>
        <p className="text-sm">IVA neto de la obra: {money(ivaNetoCOP)}</p>
        <p className="text-sm">
          Retenciones que nos practicaron:{" "}
          {money(reteFuenteCOP + reteIcaCOP + reteIvaCOP)}
        </p>
        <p className="text-sm">
          Retenciones practicadas a proveedores: {money(retePracticadaCOP)}
        </p>
        <p className="text-sm">ICA estimado: {money(icaCOP)}</p>
        <p className="text-sm">Renta estimada sobre la utilidad: {money(rentaCOP)}</p>
        <p className="text-sm font-semibold">
          Apartar de esta obra: {money(apartarCOP)}
        </p>
      </div>
      <p className="mt-2 text-sm text-[#4d5c55]">
        Lo que hay que apartar suma el IVA neto, las retenciones practicadas, el
        ICA y la renta estimada. El anticipo sin facturar no es utilidad y todavía
        no causa IVA.
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          Cotización
          <select className={`${field} mt-1`} value={quote} onChange={(e) => setQuote(e.target.value)}>
            <option value="">Sin cotización</option>
            {quotes.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Valor contratado sin IVA
          <input
            className={`${field} mt-1`}
            value={contracted}
            onChange={(e) => setContracted(e.target.value)}
          />
        </label>
      </div>
      {chosen ? (
        <p className="mt-2 text-sm">
          <Link href={quoteDeskPath(chosen)} className="underline">
            Abrir esta cotización
          </Link>
        </p>
      ) : null}
      <label className="mt-3 block text-sm">
        Notas del cierre
        <textarea
          className={`${field} mt-1 min-h-24`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          className="os-btn os-btn-ghost"
          onClick={() => onSave(num(contracted), quote, note, false)}
        >
          Guardar
        </button>
        <button
          type="button"
          className="os-btn os-btn-primary"
          onClick={() => onSave(num(contracted), quote, note, true)}
        >
          Cerrar obra
        </button>
      </div>
    </section>
  );
}
