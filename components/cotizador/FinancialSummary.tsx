"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { ColombiaTaxConfig, LaborCostResult, ProjectPL } from "@/lib/colombia-tax";
import type { ResolvedAddon } from "@/lib/eng-labor-addons";
import type { QuoteBreakdownLine } from "@/lib/quote-engine";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});

const pct = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });
const rate = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });

function money(n: number) {
  return cop.format(Math.round(n));
}

function plus(n: number) {
  return `+${money(Math.abs(n))}`;
}

function minus(n: number) {
  return `−${money(Math.abs(n))}`;
}

function marginPct(sale: number, cost: number) {
  if (!sale) return 0;
  return ((sale - cost) / sale) * 100;
}

function Gain({ sale, cost }: { sale: number; cost: number }) {
  const gain = sale - cost;
  const tone = gain >= 0 ? "fin-in" : "fin-tax";
  return (
    <span className={`${tone} fin-num`}>
      {gain >= 0 ? plus(gain) : minus(gain)} · {pct.format(marginPct(sale, cost))}%
    </span>
  );
}

function Fold({
  open,
  children,
}: {
  open: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`fin-fold${open ? " is-open" : ""}`}>
      <div>{children}</div>
    </div>
  );
}

function DetailButton({
  open,
  onClick,
  closedLabel = "Ver detalle paso a paso",
  openLabel = "Ocultar detalle",
}: {
  open: boolean;
  onClick: () => void;
  closedLabel?: string;
  openLabel?: string;
}) {
  return (
    <button type="button" className="fin-detail-btn" onClick={onClick} aria-expanded={open}>
      {open ? `${openLabel} ▲` : `${closedLabel} ▼`}
    </button>
  );
}

type DetailRow = {
  key: string;
  label: string;
  sale: number;
  cost: number;
};

function DetailTable({ rows }: { rows: DetailRow[] }) {
  if (!rows.length) {
    return <p className="fin-muted">No hay partidas activas en este grupo.</p>;
  }
  return (
    <table className="fin-table fin-table-detail">
      <thead>
        <tr>
          <th>Partida</th>
          <th>(+) Se cobra</th>
          <th>(−) Te cuesta</th>
          <th>(=) Te queda</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            <td>{row.label}</td>
            <td className="fin-num fin-in">{plus(row.sale)}</td>
            <td className="fin-num fin-cost">{minus(row.cost)}</td>
            <td>
              <Gain sale={row.sale} cost={row.cost} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FinancialSummary({
  lines,
  addons,
  labor,
  pl,
  engineeringSaleCOP,
  engineeringCostCOP,
  overheadPercent,
  transportSaleCOP,
  transportCostCOP,
  taxConfig,
  targetNetProfitCOP,
}: {
  lines: QuoteBreakdownLine[];
  addons: ResolvedAddon[];
  labor: LaborCostResult;
  pl: ProjectPL;
  engineeringSaleCOP: number;
  engineeringCostCOP: number;
  overheadPercent: number;
  transportSaleCOP: number;
  transportCostCOP: number;
  taxConfig: ColombiaTaxConfig;
  targetNetProfitCOP: number;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const keys = ["equipos", "ingenieria", "operacion", "mano", "impuestos", "caja"];
  const allOpen = keys.every((key) => open[key]);

  function toggle(key: string) {
    setOpen((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function toggleAll() {
    const next = !allOpen;
    setOpen(Object.fromEntries(keys.map((key) => [key, next])));
  }

  const equipmentSale = pl.saleEquipmentCOP;
  const equipmentCost = pl.costEquipmentCOP;
  const engineeringSale = pl.saleEngineeringCOP;
  const engineeringCost = pl.costEngineeringCOP;
  const fieldSale = pl.saleLaborCOP;
  const fieldCost = pl.costLaborCOP;
  const showTransport = transportSaleCOP > 0 || transportCostCOP > 0;

  const directSale = pl.saleNetCOP;
  const directCost =
    equipmentCost + engineeringCost + fieldCost + pl.costTransportCOP;
  const directGain = directSale - directCost;
  const directPct = directSale ? (directGain / directSale) * 100 : 0;

  const laborFactor =
    labor.salaryBaseCOP > 0 ? labor.costCOP / labor.salaryBaseCOP : 0;
  const laborMargin = labor.saleCOP - labor.costCOP;

  const engineeringRows = useMemo(() => {
    const rows: DetailRow[] = [];
    if (engineeringSaleCOP > 0 || engineeringCostCOP > 0) {
      rows.push({
        key: "ajuste",
        label: "Ajuste ingeniería",
        sale: engineeringSaleCOP,
        cost: engineeringCostCOP,
      });
    }
    for (const addon of addons.filter((a) => a.enabled && a.group === "engineering")) {
      rows.push({
        key: addon.id,
        label: addon.label,
        sale: addon.saleCOP,
        cost: addon.costCOP,
      });
    }
    return rows;
  }, [addons, engineeringCostCOP, engineeringSaleCOP]);

  const viaticos = addons.find((a) => a.id === "viaticos" && a.enabled);
  const mantenimiento = addons.find((a) => a.id === "om_year1" && a.enabled);
  const otherSite = addons.filter(
    (a) => a.enabled && a.group === "site" && a.id !== "viaticos" && a.id !== "om_year1"
  );

  const belowTarget = pl.saleNetCOP < pl.minSaleForTargetNetCOP;
  const targetNet =
    targetNetProfitCOP || Math.round(pl.totalCostCOP * 0.12);
  const taxTotal = pl.taxes.icaCOP + pl.taxes.rentaCOP;
  const afterIcaEquipos = pl.grossProfitCOP - pl.taxes.icaBienesCOP;
  const aportesLabel = taxConfig.applyExoneracion114
    ? "pensión, caja y ARL"
    : "pensión, caja, ARL, salud, SENA e ICBF";

  return (
    <div className="fin-summary">
      <div className="fin-summary-head">
        <p className="fin-legend">
          <span className="fin-in">(+) entra o queda</span>
          <span className="fin-cost">(−) costo</span>
          <span className="fin-tax">(−) impuesto</span>
          <span className="fin-pass">IVA y retenciones, dinero de paso</span>
        </p>
        <button type="button" className="fin-expand" onClick={toggleAll}>
          {allOpen ? "Colapsar todo" : "Expandir todo"}
        </button>
      </div>

      <section className="fin-block">
        <h3>Lo que cobras vs. lo que te cuesta</h3>
        <p className="fin-muted">Ganancia por ítem, antes de logística e impuestos.</p>
        <div className="fin-scroll">
          <table className="fin-table">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>(+) Se cobra</th>
                <th>(−) Te cuesta</th>
                <th>(=) Te queda</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Equipos</td>
                <td className="fin-num fin-in">{plus(equipmentSale)}</td>
                <td className="fin-num fin-cost">{minus(equipmentCost)}</td>
                <td>
                  <Gain sale={equipmentSale} cost={equipmentCost} />
                </td>
              </tr>
              <tr className="fin-detail-row">
                <td colSpan={4}>
                  <DetailButton open={Boolean(open.equipos)} onClick={() => toggle("equipos")} />
                  <Fold open={Boolean(open.equipos)}>
                    <DetailTable
                      rows={lines.map((line) => ({
                        key: line.key,
                        label: `${line.label} · ${line.qty} ${line.unit}`,
                        sale: line.saleTotalCOP,
                        cost: line.costTotalCOP,
                      }))}
                    />
                  </Fold>
                </td>
              </tr>

              <tr>
                <td>Ingeniería y trámites</td>
                <td className="fin-num fin-in">{plus(engineeringSale)}</td>
                <td className="fin-num fin-cost">{minus(engineeringCost)}</td>
                <td>
                  <Gain sale={engineeringSale} cost={engineeringCost} />
                </td>
              </tr>
              <tr className="fin-detail-row">
                <td colSpan={4}>
                  <DetailButton
                    open={Boolean(open.ingenieria)}
                    onClick={() => toggle("ingenieria")}
                  />
                  <Fold open={Boolean(open.ingenieria)}>
                    <DetailTable rows={engineeringRows} />
                  </Fold>
                </td>
              </tr>

              <tr>
                <td>Operación en campo y soporte</td>
                <td className="fin-num fin-in">{plus(fieldSale)}</td>
                <td className="fin-num fin-cost">{minus(fieldCost)}</td>
                <td>
                  <Gain sale={fieldSale} cost={fieldCost} />
                </td>
              </tr>
              <tr className="fin-detail-row">
                <td colSpan={4}>
                  <DetailButton
                    open={Boolean(open.operacion)}
                    onClick={() => toggle("operacion")}
                  />
                  <Fold open={Boolean(open.operacion)}>
                    <div className="fin-sub">
                      <p className="fin-sub-title">
                        Mano de obra ({labor.technicians} técnicos × {labor.days} días)
                      </p>
                      <DetailButton
                        open={Boolean(open.mano)}
                        onClick={() => toggle("mano")}
                        closedLabel="Ver desglose de mano de obra"
                        openLabel="Ocultar desglose"
                      />
                      <Fold open={Boolean(open.mano)}>
                        <table className="fin-table fin-table-detail">
                          <tbody>
                            <tr>
                              <td>
                                Salario base ({labor.technicians} × {labor.days} ×{" "}
                                {money(labor.dailyWageCOP)})
                              </td>
                              <td className="fin-num">{money(labor.salaryBaseCOP)}</td>
                            </tr>
                            <tr>
                              <td>(+) Prestaciones sociales</td>
                              <td className="fin-num fin-cost">{plus(labor.prestacionesCOP)}</td>
                            </tr>
                            <tr>
                              <td>(+) Aportes y parafiscales ({aportesLabel})</td>
                              <td className="fin-num fin-cost">{plus(labor.aportesCOP)}</td>
                            </tr>
                            <tr>
                              <td>(+) Auxilio de transporte</td>
                              <td className="fin-num fin-cost">{plus(labor.auxilioCOP)}</td>
                            </tr>
                            <tr>
                              <td>
                                (=) Costo real mano de obra · factor{" "}
                                {labor.salaryBaseCOP > 0
                                  ? laborFactor.toLocaleString("es-CO", {
                                      minimumFractionDigits: 2,
                                      maximumFractionDigits: 2,
                                    })
                                  : "—"}
                              </td>
                              <td className="fin-num fin-cost">{minus(labor.costCOP)}</td>
                            </tr>
                            <tr>
                              <td>(+) Margen aplicado</td>
                              <td className="fin-num fin-in">{plus(laborMargin)}</td>
                            </tr>
                            <tr>
                              <td>(=) Total mano de obra cobrada</td>
                              <td className="fin-num fin-in">{plus(labor.saleCOP)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </Fold>
                      <DetailTable
                        rows={[
                          {
                            key: "mano",
                            label: `Mano de obra (${labor.technicians} técnicos × ${labor.days} días)`,
                            sale: labor.saleCOP,
                            cost: labor.costCOP,
                          },
                          ...(viaticos
                            ? [
                                {
                                  key: "viaticos",
                                  label: "Viáticos de personal",
                                  sale: viaticos.saleCOP,
                                  cost: viaticos.costCOP,
                                },
                              ]
                            : []),
                          ...(mantenimiento
                            ? [
                                {
                                  key: "om_year1",
                                  label: "Mantenimiento preventivo año 1",
                                  sale: mantenimiento.saleCOP,
                                  cost: mantenimiento.costCOP,
                                },
                              ]
                            : []),
                          ...otherSite.map((addon) => ({
                            key: addon.id,
                            label: addon.label,
                            sale: addon.saleCOP,
                            cost: addon.costCOP,
                          })),
                        ]}
                      />
                      {!viaticos ? (
                        <p className="fin-muted">Viáticos de personal: no están activos en esta cotización.</p>
                      ) : null}
                      {!mantenimiento ? (
                        <p className="fin-muted">
                          Mantenimiento preventivo año 1: no está activo en esta cotización.
                        </p>
                      ) : null}
                    </div>
                  </Fold>
                </td>
              </tr>

              {showTransport ? (
                <tr>
                  <td>Transporte</td>
                  <td className="fin-num fin-in">{plus(transportSaleCOP)}</td>
                  <td className="fin-num fin-cost">{minus(transportCostCOP)}</td>
                  <td>
                    <Gain sale={transportSaleCOP} cost={transportCostCOP} />
                  </td>
                </tr>
              ) : null}

              <tr className="fin-total-in">
                <td>
                  TOTAL DIRECTO
                  <span className="fin-total-note">
                    Suma de diferencias antes de logística e impuestos
                  </span>
                </td>
                <td className="fin-num">{plus(directSale)}</td>
                <td className="fin-num">{minus(directCost)}</td>
                <td className="fin-num">
                  {directGain >= 0 ? plus(directGain) : minus(directGain)} ·{" "}
                  {pct.format(directPct)}%
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="fin-block">
        <h3>Conciliación paso a paso</h3>
        <p className="fin-explain">
          El sistema sí suma las diferencias de equipos, ingeniería y operación en
          campo ({money(directGain)}), pero luego descuenta logística (
          {money(pl.overheadCOP)}), ICA ({money(pl.taxes.icaCOP)}) y renta del{" "}
          {rate.format(taxConfig.rentaPercent)}% ({money(pl.taxes.rentaCOP)}), dejando{" "}
          {money(pl.netProfitCOP)} ({pct.format(pl.netMarginPercent)}%) de ganancia
          neta.
        </p>
        <table className="fin-table">
          <thead>
            <tr>
              <th>Paso</th>
              <th>Movimiento</th>
              <th>Saldo</th>
            </tr>
          </thead>
          <tbody>
            <tr className="fin-row-in">
              <td>(=) Arrancas con ganancia directa</td>
              <td className="fin-num fin-in">{plus(directGain)}</td>
              <td className="fin-num fin-in">{money(directGain)}</td>
            </tr>
            <tr className="fin-row-cost">
              <td>
                (−) Logística interna ({rate.format(overheadPercent)}% sobre equipos
                cobrados)
              </td>
              <td className="fin-num fin-cost">{minus(pl.overheadCOP)}</td>
              <td className="fin-num">{money(pl.grossProfitCOP)}</td>
            </tr>
            <tr className="fin-row-tax">
              <td>(−) Total impuestos (ICA + renta)</td>
              <td className="fin-num fin-tax">{minus(taxTotal)}</td>
              <td className="fin-num">{money(pl.netProfitCOP)}</td>
            </tr>
            <tr className="fin-detail-row">
              <td colSpan={3}>
                <DetailButton
                  open={Boolean(open.impuestos)}
                  onClick={() => toggle("impuestos")}
                  closedLabel="Ver cálculo de impuestos"
                  openLabel="Ocultar cálculo de impuestos"
                />
                <Fold open={Boolean(open.impuestos)}>
                  <table className="fin-table fin-table-detail">
                    <tbody>
                      <tr>
                        <td>
                          (−) ICA equipos ({rate.format(taxConfig.icaComercioPerMil)}‰
                          sobre equipos cobrados)
                        </td>
                        <td className="fin-num fin-tax">{minus(pl.taxes.icaBienesCOP)}</td>
                        <td className="fin-num">{money(afterIcaEquipos)}</td>
                      </tr>
                      <tr>
                        <td>
                          (−) ICA servicios ({rate.format(taxConfig.icaServiciosPerMil)}‰
                          sobre ingeniería + operación en campo
                          {showTransport ? " + transporte" : ""})
                        </td>
                        <td className="fin-num fin-tax">
                          {minus(pl.taxes.icaServiciosCOP)}
                        </td>
                        <td className="fin-num">{money(pl.profitBeforeRentaCOP)}</td>
                      </tr>
                      <tr>
                        <td>
                          (−) Impuesto de renta ({rate.format(taxConfig.rentaPercent)}%
                          sobre utilidad antes de renta)
                        </td>
                        <td className="fin-num fin-tax">{minus(pl.taxes.rentaCOP)}</td>
                        <td className="fin-num">{money(pl.netProfitCOP)}</td>
                      </tr>
                    </tbody>
                  </table>
                </Fold>
              </td>
            </tr>
          </tbody>
        </table>

        <div className="fin-net">
          <p className="fin-net-kicker">Ganancia neta final (saldo libre)</p>
          <p className="fin-net-value">
            {money(pl.netProfitCOP)}
            <span>{pct.format(pl.netMarginPercent)}% sobre el subtotal de venta</span>
          </p>
          {belowTarget ? (
            <p className="fin-alert fin-alert-low">Por debajo de la directriz</p>
          ) : (
            <p className="fin-alert fin-alert-ok">Cubre el piso de la directriz</p>
          )}
          <p className="fin-muted">
            Para ganar al menos {money(targetNet)} netos, el subtotal de venta no
            debería bajar de {money(pl.minSaleForTargetNetCOP)}.
            {belowTarget
              ? " Hoy está por debajo; suba ingeniería, cuadrilla o márgenes de estructura/cable."
              : " Esta cotización sí cubre el piso."}
          </p>
        </div>
      </section>

      <section className="fin-block fin-pass-card">
        <h3>Factura al cliente e IVA</h3>
        <p className="fin-muted">
          El IVA entra y se gira a la DIAN. No cambia la ganancia.
        </p>
        <table className="fin-table">
          <tbody>
            <tr>
              <td>Subtotal venta (tu ingreso real)</td>
              <td className="fin-num fin-in">{money(pl.saleNetCOP)}</td>
            </tr>
            <tr>
              <td>
                (+) IVA cobrado al cliente
                <span className="fin-total-note">
                  Entra y se gira a la DIAN · efecto {money(0)} en tu ganancia
                </span>
              </td>
              <td className="fin-num fin-pass">{plus(pl.ivaCOP)}</td>
            </tr>
            <tr>
              <td>(=) Total factura al cliente</td>
              <td className="fin-num fin-pass">{money(pl.totalClientCOP)}</td>
            </tr>
          </tbody>
        </table>
        <DetailButton
          open={Boolean(open.caja)}
          onClick={() => toggle("caja")}
          closedLabel="Ver retenciones y flujo de caja"
          openLabel="Ocultar retenciones y flujo de caja"
        />
        <Fold open={Boolean(open.caja)}>
          <table className="fin-table fin-table-detail">
            <tbody>
              <tr>
                <td>ReteICA (caja)</td>
                <td className="fin-num fin-pass">{minus(pl.taxes.reteIcaCOP)}</td>
              </tr>
              <tr>
                <td>ReteFuente bienes</td>
                <td className="fin-num fin-pass">{minus(pl.taxes.reteFuenteBienesCOP)}</td>
              </tr>
              <tr>
                <td>ReteFuente servicios</td>
                <td className="fin-num fin-pass">
                  {minus(pl.taxes.reteFuenteServiciosCOP)}
                </td>
              </tr>
              <tr>
                <td>ReteIVA (caja)</td>
                <td className="fin-num fin-pass">{minus(pl.taxes.reteIvaCOP)}</td>
              </tr>
              <tr>
                <td>El cliente retiene</td>
                <td className="fin-num fin-pass">{minus(pl.taxes.withholdingsCOP)}</td>
              </tr>
              <tr>
                <td>Caja que entra</td>
                <td className="fin-num fin-pass">{money(pl.cashFromClientCOP)}</td>
              </tr>
              <tr>
                <td>Después de costos e IVA a DIAN</td>
                <td className="fin-num fin-pass">{money(pl.cashAfterCostsCOP)}</td>
              </tr>
            </tbody>
          </table>
        </Fold>
      </section>
    </div>
  );
}
