"use client";

import { useState, type ReactNode } from "react";
import { BrandLogo } from "@/components/BrandLogo";
import { formatDocDate } from "@/components/informes/DocSheet";
import { EpcProposalClassic } from "@/components/proposal/EpcProposalClassic";
import { KitLoadIcon } from "@/components/proposal/KitLoadIcon";
import { resolveKitOffer } from "@/lib/kit-loads";
import { MonthlyEnergyChart } from "@/components/proposal/MonthlyEnergyChart";
import { formatClientDocument } from "@/lib/client-party";
import { GENERA_LEGAL } from "@/lib/company-legal";
import { resolveClientDeliverables } from "@/lib/proposal-bonuses";
import { proposalPlace } from "@/lib/proposal-place";
import { summarizeServiceCommercialLines } from "@/lib/service-quote";
import {
  cloneWarranties,
  DEFAULT_MAINTENANCE_TEXT,
  maintenanceParagraphs,
  serviceWarrantiesFromSaved,
  visibleWarrantyItems,
  yearsLabel,
} from "@/lib/warranties";
import type { EpcProposal } from "@/types/proposal";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

import { formatSpec } from "@/lib/equipment-specs";

const num = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

type QuoteModel = "actual" | "tablero";

/** Toda cotización abre en el modelo Actual; Tablero es una vista opcional. */
function useQuoteModel(): [QuoteModel, (next: QuoteModel) => void] {
  return useState<QuoteModel>("actual");
}

export function EpcProposalView({
  proposal: p,
  embedded = false,
}: {
  proposal: EpcProposal;
  embedded?: boolean;
}) {
  const co2Kg = Math.round(p.annualGenerationKWh * 0.126);
  const co2T = co2Kg / 1000;
  const trees = Math.round(co2Kg / 21);
  const km = Math.round(co2Kg / 0.192);
  const keepEmptyWarranties = p.kind === "servicios";
  const warranties = cloneWarranties(
    keepEmptyWarranties ? serviceWarrantiesFromSaved(p.warranties) : p.warranties,
    { keepEmpty: keepEmptyWarranties }
  );
  const commercialLines =
    p.kind === "servicios"
      ? summarizeServiceCommercialLines(p.commercialLines)
      : p.commercialLines;
  const warrantyItems = visibleWarrantyItems(warranties, p.includeBattery, {
    keepEmpty: keepEmptyWarranties,
  });
  const clientDocs = resolveClientDeliverables(p.toggles);
  const isEquipos = p.kind === "equipos";
  const isKits = p.kind === "kits";
  const kitOffer = isKits ? resolveKitOffer(p) : null;
  const isServicios = p.kind === "servicios" || isKits;
  const isSimpleOffer = isEquipos || isServicios;
  const nitLabel = formatClientDocument(
    p.clientIdType,
    p.clientNit || "",
    p.clientDv
  );
  const showLinePrices = commercialLines.some(
    (line) => line.saleTotalCOP != null
  );
  const showItemPrices = showLinePrices && !isKits && p.kind !== "servicios";
  const clientTotalLabel =
    p.kind === "servicios" ? "Total con IVA" : "Valor total";
  const bonuses = p.bonuses.filter(
    (b) => b.id !== "ev-charger" && !/cargador\s*ev/i.test(b.title)
  );
  const pulse: { label: string; value: string; hint: string }[] = [];
  const ledger: { label: string; value: string; hint?: string }[] = [];
  if (!isSimpleOffer) {
    if (p.toggles.showRoiPayback) {
      pulse.push({
        label: "ROI 25 años",
        value: `${num.format(p.roiPercentage)}%`,
        hint: `Payback ${num.format(p.paybackYearsSimple)} años`,
      });
      pulse.push({
        label: "VAN @ 12%",
        value: cop.format(p.npvCOP),
        hint: p.toggles.showTir
          ? `TIR ${num.format(p.irrPercentage)}%`
          : "Valor actual neto",
      });
    }
    pulse.push({
      label: "Ahorro 25 años",
      value: cop.format(p.total25ySavingsCOP),
      hint: "Energía + tributario",
    });
    if (pulse.length < 3) {
      pulse.unshift({
        label: "Ahorro anual",
        value: cop.format(p.annualEnergySavingsCOP),
        hint: "100% factura",
      });
    }
    const shown = new Set(pulse.map((item) => item.label));
    const addMetric = (label: string, value: string, hint?: string) => {
      if (!shown.has(label)) ledger.push({ label, value, hint });
    };
    addMetric("Ahorro anual", cop.format(p.annualEnergySavingsCOP), "100% factura");
    addMetric(
      "Ahorro anual total",
      cop.format(p.blendedAnnualSavingsCOP),
      "Energía + tributario + IVA año 1"
    );
    if (p.toggles.showDeductionLey1715) {
      addMetric(
        "Renta año 1",
        cop.format(p.year1TaxSavingsCOP),
        "50% ÷ 15 años · 35% renta"
      );
      addMetric(
        "Deducción renta",
        cop.format(p.taxes.rentaDeductionBaseCOP),
        "Hasta el 50% de la inversión"
      );
    }
    if (p.toggles.showIvaAranceles) {
      addMetric(
        "Devolución IVA",
        cop.format(p.taxes.ivaRefundCOP),
        "Equipos gravados · Ley 1715/2099"
      );
      addMetric("IVA paneles", "100%", "Excluidos de IVA");
    }
    if (p.toggles.showDepreciacion) {
      addMetric(
        "Depreciación",
        cop.format(p.taxes.acceleratedDepreciationCOP),
        `${cop.format(p.taxes.annualDepreciationCOP)} / año`
      );
    }
    addMetric(
      "Generación",
      `${num.format(p.annualGenerationKWh)} kWh`,
      ["por año", p.peakSunHours ? `${num.format(p.peakSunHours)} HSP` : ""]
        .filter(Boolean)
        .join(" · ")
    );
    addMetric(
      "CO₂ evitado",
      `${num.format(co2T)} t`,
      `${num.format(co2Kg)} kg · ${trees} árboles · ${num.format(km)} km`
    );
  }
  const chapters = [
    !isSimpleOffer ? { id: "gq-sistema", label: "Sistema" } : null,
    { id: "gq-inversion", label: "Inversión" },
    !isSimpleOffer ? { id: "gq-cifras", label: "Cifras" } : null,
    !isSimpleOffer && bonuses.length ? { id: "gq-planta", label: "Planta" } : null,
    { id: "gq-cierre", label: "Cierre" },
  ].filter((item): item is { id: string; label: string } => Boolean(item));
  const index = (id: string) =>
    String(chapters.findIndex((item) => item.id === id) + 1).padStart(2, "0");
  const [model, chooseModel] = useQuoteModel();
  const modelBar = (
    <div className="quote-model-switch print:hidden" role="group" aria-label="Modelo de cotización">
      <span>Modelo</span>
      <button
        type="button"
        aria-pressed={model === "actual"}
        onClick={() => chooseModel("actual")}
      >
        Actual
      </button>
      <button
        type="button"
        aria-pressed={model === "tablero"}
        onClick={() => chooseModel("tablero")}
      >
        Tablero
      </button>
      <em>{embedded ? "Actual es la vista principal; Tablero es opcional." : "Vista opcional de la cotización."}</em>
    </div>
  );

  if (model === "actual") {
    return (
      <>
        {modelBar}
        <EpcProposalClassic proposal={p} embedded={embedded} />
      </>
    );
  }

  return (
    <div className={`proposal-print gq is-brief is-signal ${embedded ? "is-embedded" : ""}`}>
      {modelBar}
      <article className="gq-sheet">
        <section className="gq-cover">
          <div className="gq-cover-top">
            <ProposalMark
              height={embedded ? 36 : 44}
              logoUrl={p.partnerLogoDataUrl}
              companyName={p.companyName}
            />
            <p>
              {p.quoteNumber ? `Cotización ${p.quoteNumber} · ` : ""}
              {formatDocDate(p.createdAt)}
              <span> · {p.validUntilDays} días</span>
            </p>
          </div>
          {p.siteImageDataUrl ? (
            <figure className="gq-photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.siteImageDataUrl}
                alt={`Lugar del proyecto · ${p.clientName}`}
              />
            </figure>
          ) : null}

          <div className="gq-stage">
            <div>
              <p className="gq-tag">{p.companyTag}</p>
              {p.quoteNumber ? (
                <p className="mt-3 text-sm font-semibold tracking-[0.16em] text-[#d4b46a]">
                  COTIZACIÓN {p.quoteNumber}
                </p>
              ) : null}
              <h1>{p.clientName}</h1>
              <p className="gq-place">
                {[
                  proposalPlace(p),
                  nitLabel,
                  isSimpleOffer ? p.clientEmail : "",
                  isSimpleOffer ? p.clientPhone : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="gq-actions print:hidden">
                {clientDocs.contrato ? (
                  <a href={`/propuesta/epc/${p.id}/contrato`}>Contrato</a>
                ) : null}
                {clientDocs.fichas ? (
                  <a href={`/propuesta/epc/${p.id}/fichas`}>Fichas técnicas</a>
                ) : null}
                <button type="button" onClick={() => window.print()}>
                  Imprimir / PDF
                </button>
              </div>
            </div>

            {isKits ? (
              <div className="gq-stack">
                <p>Kit solar</p>
                <strong>{p.mountLabel && p.mountLabel !== "—" ? p.mountLabel : `${num.format(p.systemKwp)} kW`}</strong>
                <span>Tamaño del kit</span>
              </div>
            ) : isSimpleOffer ? (
              <div className="gq-stack">
                <p>{isServicios ? "Servicios" : "Suministro"}</p>
                <strong>
                  {commercialLines.length}
                  <small>
                    {p.kind === "servicios"
                      ? commercialLines.length === 1
                        ? " categoría"
                        : " categorías"
                      : commercialLines.length === 1
                        ? " ítem"
                        : " ítems"}
                  </small>
                </strong>
                <span>
                  {isServicios
                    ? p.kind === "servicios"
                      ? "Alcance resumido por categoría"
                      : "Instalación u otros · con o sin equipos"
                    : "Sin instalación · sin obra"}
                </span>
              </div>
            ) : (
              <div className="gq-stack">
                <p>Composición</p>
                <strong>
                  {num.format(p.systemKwp)}
                  <small> kWp</small>
                </strong>
                <ul>
                  <li>
                    <span>Paneles</span>
                    <b>
                      {p.panelCount} × {p.panelWatts}W
                    </b>
                    <em>{p.panelLabel}</em>
                  </li>
                  <li>
                    <span>Inversor</span>
                    <b>{p.inverterSpec || `1 × ${num.format(p.inverterKwAc)} kW`}</b>
                    <em>{p.inverterLabel}</em>
                  </li>
                  <li>
                    <span>Baterías</span>
                    <b>
                      {!p.includeBattery
                        ? "No incluida"
                        : !p.inverterSpec
                          ? `${p.batteryKwh} kWh`
                          : p.batteryKwh > 0
                            ? `${formatSpec(p.batteryKwh)} kWh`
                            : "Incluida"}
                    </b>
                    <em>{p.includeBattery ? p.batteryLabel : "Solo autoconsumo / red"}</em>
                  </li>
                </ul>
              </div>
            )}
          </div>
          {kitOffer ? (
            <div className="gq-feed">
              <p>Este kit alimenta</p>
              <ul>
                {kitOffer.loads.map((load) => (
                  <li key={load.id}>
                    <KitLoadIcon id={load.id} label={load.label} />
                    <div>
                      <b>{load.qty}</b>
                      <span>{load.label}</span>
                    </div>
                  </li>
                ))}
              </ul>
              {kitOffer.note ? <em>{kitOffer.note}</em> : null}
            </div>
          ) : null}
        </section>

        {!isSimpleOffer ? (
          <Chapter id="gq-sistema" n={index("gq-sistema")} title="El sistema">
            <div className="gq-split">
              <div>
                {p.toggles.showCharts ? (
                  <div className="gq-chart">
                    <div className="gq-chart-head">
                      <h3>Generación solar vs. consumo del cliente</h3>
                      <p>
                        kWh / mes · Atlas IDEAM de radiación solar
                        {p.ideamStationName ? ` · ${p.ideamStationName}` : ""}
                      </p>
                    </div>
                    <MonthlyEnergyChart data={p.monthlyEnergy} tone="signal" />
                  </div>
                ) : null}
                <p className="gq-hint">
                  {num.format(p.systemKwp)} kWp · 8 categorías · Ingeniería integral · NTC 2050 ·
                  NSR-10 — {p.companyName}
                </p>
              </div>
              <div className="gq-bundles">
              {p.bundles.map((b) => (
                <article key={b.index}>
                  <span>{String(b.index).padStart(2, "0")}</span>
                  <div>
                    <strong>{b.title}</strong>
                    <p>{b.description}</p>
                    {b.detail ? <em>{b.detail}</em> : null}
                  </div>
                </article>
              ))}
              </div>
            </div>
          </Chapter>
        ) : null}

        <Chapter
          id="gq-inversion"
          n={index("gq-inversion")}
          title="La inversión"
          hint={
            isKits
              ? "Suministros y servicios integrales · 8 categorías"
              :             isServicios
                ? "Suministros y servicios integrales"
                : isEquipos
                  ? "Suministro de equipos · sin instalación"
                  : "Suministros y servicios integrales · 8 categorías"
          }
        >
          {isServicios && (p.serviceDescription || p.roofType) ? (
            <p className="gq-hint" style={{ marginBottom: "1rem", whiteSpace: "pre-wrap" }}>
              {p.serviceDescription || p.roofType}
            </p>
          ) : null}
          <div className="gq-lines">
            {commercialLines.map((line) => (
              <article key={line.index}>
                <span>{String(line.index).padStart(2, "0")}</span>
                <div>
                  <strong>{line.title}</strong>
                  <p>{line.description}</p>
                </div>
                <b>
                  {showItemPrices ? cop.format(line.saleTotalCOP ?? 0) : line.qty}
                  {showItemPrices ? <em>× {line.qty}</em> : null}
                </b>
              </article>
            ))}
          </div>
          <p className="gq-hint">
            {isKits
              ? "Inversión del kit completo. El desglose por ítem es interno de Genera Solutions SAS."
              : p.kind === "servicios"
                ? "Alcance resumido por categoría. El desglose por ítem es interno de Genera Solutions SAS."
                : isEquipos
                  ? "Suministro de equipos. No incluye instalación, ingeniería, visita técnica ni obra civil."
                  : "Inversión llave en mano. El desglose de costos unitarios es interno de Genera Solutions SAS."}
          </p>
          {p.withholdingsNote ? <p className="gq-note">{p.withholdingsNote}</p> : null}
          <div className="gq-settle">
          <div className="gq-math">
            <p>
              <span>Subtotal</span>
              <span>{cop.format(p.subtotalCOP)}</span>
            </p>
            <p>
              <span>{p.ivaCOP > 0 ? "IVA (19%)" : "IVA"}</span>
              <span>{p.ivaCOP > 0 ? cop.format(p.ivaCOP) : "No aplicado"}</span>
            </p>
            {p.toggles.showPricePerKwp && p.systemKwp > 0 ? (
              <p>
                <span>Por kWp</span>
                <span>{cop.format(Math.round(p.totalCOP / p.systemKwp))}</span>
              </p>
            ) : null}
          </div>
          <div className="gq-total">
            <span>{clientTotalLabel}</span>
            <strong>{cop.format(p.totalCOP)}</strong>
          </div>
          <div className="gq-pay">
            {p.payment.installments.map((item) => (
              <article key={item.key}>
                <p>{item.label}</p>
                <strong>
                  {item.key === "tarifa"
                    ? `${cop.format(item.amountCOP)}/kWh`
                    : cop.format(item.amountCOP)}
                </strong>
                <span>
                  {item.percent != null ? `${item.percent} % del total` : item.hint}
                </span>
              </article>
            ))}
          </div>
          </div>
          {p.payment.kind === "ppa" ? (
            <p className="gq-prose">
              Modelo PPA: Genera Solutions SAS invierte y opera la planta. El cliente paga la energía
              generada a {cop.format(p.payment.ppaPricePerKWhCOP ?? 0)}/kWh durante{" "}
              {p.payment.ppaYears} años (máximo 25). Inversión de planta (referencia):{" "}
              {cop.format(p.totalCOP)}.
            </p>
          ) : p.payment.kind === "financed" ? (
            <p className="gq-prose">
              Cuota mensual estimada {cop.format(p.payment.monthlyInstallmentCOP ?? 0)}{" "}
              durante {p.payment.financedMonths} meses
              {p.payment.financedEaPercent
                ? ` · TEA ${p.payment.financedEaPercent}%.`
                : " · sin intereses."}
            </p>
          ) : null}
        </Chapter>

        {!isSimpleOffer ? (
          <Chapter id="gq-cifras" n={index("gq-cifras")} title="Las cifras">
            <div className="gq-pulse">
              {pulse.map((item) => (
                <div key={item.label}>
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                  <em>{item.hint}</em>
                </div>
              ))}
            </div>
            <div className="gq-ledger">
              {ledger.map((item, i) => (
                <div
                  key={item.label}
                  className={
                    i === ledger.length - 1 && ledger.length % 2 === 1 ? "is-wide" : undefined
                  }
                >
                  <span>
                    {item.label}
                    {item.hint ? <em>{item.hint}</em> : null}
                  </span>
                  <b>{item.value}</b>
                </div>
              ))}
            </div>
          </Chapter>
        ) : null}

        {!isSimpleOffer && bonuses.length ? (
          <Chapter
            id="gq-planta"
            n={index("gq-planta")}
            title="Con la planta"
            hint="Bonos y compromisos Genera Solutions SAS · valor agregado incluido en su propuesta"
          >
            <div className="gq-pledges">
                {bonuses.map((b, i) => (
                  <article key={b.id}>
                    <span>{String(i + 1).padStart(2, "0")}</span>
                    <div>
                      <strong>{b.title}</strong>
                      <em>{b.tagline}</em>
                      {b.document && clientDocs[b.document.slug] ? (
                        <a href={`/propuesta/epc/${p.id}/${b.document.slug}`}>
                          {b.document.cta}
                        </a>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            <p className="gq-hint">
              * Bonos y compromisos sujetos a condiciones del contrato y alcance del
              proyecto cotizado. Los documentos se personalizan con los equipos de
              esta oferta.
            </p>
          </Chapter>
        ) : null}

        <Chapter id="gq-cierre" n={index("gq-cierre")} title="Cierre" hint="">
          <div className="gq-ledger">
            {isSimpleOffer ? (
              <div className="is-wide">
                <span>
                  Alcance
                  <em>
                    {isServicios
                      ? "Según la descripción de esta oferta. Puede incluir mano de obra, instalación y equipos del inventario."
                      : "Equipos listados, con ficha de fábrica cuando exista. No incluye instalación, tableros, cableado de obra, RETIE ni trámites UPME."}
                  </em>
                </span>
                <b>{isServicios ? "Servicios" : "Suministro"}</b>
              </div>
            ) : (
              <div className="is-wide">
                <span>
                  Mantenimiento
                  {typeof p.warranties?.maintenance === "string" ? (
                    maintenanceParagraphs(warranties).map((text, i) => (
                      <em key={i} className="whitespace-pre-line">
                        {text}
                      </em>
                    ))
                  ) : (
                    // Enlaces publicados antes de que el texto fuera editable.
                    <em>
                      Limpieza de paneles, estructura, conexiones, inversor y monitoreo.
                      Primer año incluido después de la puesta en marcha.
                    </em>
                  )}
                </span>
                {typeof p.warranties?.maintenance !== "string" ||
                (warranties.maintenance === DEFAULT_MAINTENANCE_TEXT &&
                  !warranties.maintenanceExtra?.some((t) => t.trim())) ? (
                  <b>Año 1</b>
                ) : null}
              </div>
            )}
            {warrantyItems.map((item) => (
              <div key={item.id}>
                <span>
                  {item.label}
                  {item.detail.trim() ? ` · ${item.detail.trim()}` : ""}
                </span>
                <b>{yearsLabel(item.years)}</b>
              </div>
            ))}
          </div>
          {!warrantyItems.length ? (
            <p className="gq-hint">Garantías según acuerdo comercial de este proyecto.</p>
          ) : null}
          {warranties.notes.trim() ? (
            <p className="gq-hint">{warranties.notes.trim()}</p>
          ) : null}
          <div className="gq-close-grid">
            <div>
              <h3>{isSimpleOffer ? "Facturación" : "Marco legal"}</h3>
              <ul>
                {isSimpleOffer ? (
                  <>
                    <li>
                      {isServicios
                        ? "Factura de servicios y/o equipos · IVA según ítem"
                        : "Factura de venta de equipos · IVA según ítem"}
                    </li>
                    {p.withholdingsNote ? (
                      <li>{p.withholdingsNote}</li>
                    ) : (
                      <li>Retenciones según RUT del cliente al momento de facturar</li>
                    )}
                    <li>
                      {isServicios
                        ? "Garantías según ítems y alcance pactado"
                        : "Garantía de fábrica, no de instalación"}
                    </li>
                  </>
                ) : (
                  <>
                    <li>Ley 1715 de 2014</li>
                    <li>Ley 2099 de 2021</li>
                    <li>RETIE · UPME</li>
                  </>
                )}
              </ul>
            </div>
            <div>
              <h3>Condiciones de venta</h3>
              <ul>
                <li>Cotización válida por {p.validUntilDays} días calendario</li>
                <li>Precios sujetos a disponibilidad de equipos</li>
                <li>
                  {isServicios
                    ? "Lo no escrito en el alcance no está incluido"
                    : isEquipos
                      ? "No incluye instalación, ingeniería ni adecuaciones de sitio"
                      : "No incluye obras civiles ni adecuaciones MT salvo mención expresa"}
                </li>
              </ul>
            </div>
          </div>
        </Chapter>

        <footer className="gq-foot">
          <p>
            Transformando el sol en su mejor inversión: en {p.companyName} combinamos
            excelencia técnica y normativa para garantizarle energía limpia, ahorro real y
            respaldo absoluto durante toda la vida útil de su planta.
          </p>
          <div>
            <span>{GENERA_LEGAL.email}</span>
            <span>{GENERA_LEGAL.web}</span>
            <span>{GENERA_LEGAL.phone}</span>
          </div>
          <small>{p.companyName} · Energía limpia · Futuro brillante</small>
        </footer>
      </article>
    </div>
  );
}

function Chapter({
  id,
  n,
  title,
  hint,
  children,
}: {
  id: string;
  n: string;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="gq-sec">
      <div className="gq-kicker">
        <span>{n}</span>
        <h2>{title}</h2>
      </div>
      <div>
        {hint ? <p className="gq-hint gq-lead">{hint}</p> : null}
        {children}
      </div>
    </section>
  );
}

function ProposalMark({
  height,
  logoUrl,
  companyName,
}: {
  height: number;
  logoUrl?: string;
  companyName: string;
}) {
  if (logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logoUrl}
        alt={companyName}
        style={{ height, width: "auto", maxWidth: 220 }}
      />
    );
  }
  return <BrandLogo height={height} />;
}
