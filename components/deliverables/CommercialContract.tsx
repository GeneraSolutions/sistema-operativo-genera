"use client";

import { useState, type ReactNode } from "react";
import {
  Article,
  Clause,
  ContractEditingProvider,
  Item,
  ItemList,
} from "@/components/deliverables/ContractEditing";
import { DeliverableShell } from "@/components/deliverables/DeliverableShell";
import { GENERA_LEGAL } from "@/lib/company-legal";
import { contractEditCount, type ContractEdits } from "@/lib/contract-edits";
import { cleanParticularTerms } from "@/lib/particular-terms";
import { formatClientDocument } from "@/lib/client-party";
import {
  cloneWarranties,
  visibleWarrantyItems,
  yearsLabel,
} from "@/lib/warranties";
import type { EpcProposal } from "@/types/proposal";

const cop = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});
const num = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 1 });

function todayLabel() {
  return new Date().toLocaleDateString("es-CO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const P = "mt-2 text-sm leading-7 text-[#4d5c55]";

export function CommercialContract({
  proposal: p,
  tools,
  onEdits,
  edits: editsProp,
  editing: editingProp,
  saveState,
}: {
  proposal: EpcProposal;
  tools?: ReactNode;
  /** Si viene, el equipo puede revisar y ajustar el contrato. */
  onEdits?: (next: ContractEdits) => void;
  edits?: ContractEdits;
  /** Si el padre lo manda, controla si se está editando. */
  editing?: boolean;
  saveState?: string;
}) {
  const [editingLocal, setEditingLocal] = useState(false);
  const edits = editsProp ?? p.contractEdits ?? {};
  const review = Boolean(onEdits);
  const editing = review && (editingProp ?? editingLocal);
  const changes = contractEditCount(edits);
  const equipos = p.kind === "equipos";
  const servicios = p.kind === "servicios" || p.kind === "kits";
  const idDoc = formatClientDocument(
    p.clientIdType,
    p.clientNit || "",
    p.clientDv
  );
  const keepEmptyWarranties = p.kind === "servicios";
  const warranties = visibleWarrantyItems(
    cloneWarranties(p.warranties, { keepEmpty: keepEmptyWarranties }),
    p.includeBattery,
    { keepEmpty: keepEmptyWarranties }
  );
  const particularTerms = cleanParticularTerms(p.particularTerms);
  const particularNo = equipos || servicios ? 15 : 19;
  const title = equipos
    ? "Contrato de suministro de equipos"
    : servicios
      ? "Contrato de servicios"
      : "Contrato de suministro, instalación y puesta en marcha de sistema fotovoltaico";
  const idLabel = idDoc
    ? `identificado con ${idDoc}`
    : "identificado según la cotización anexa";
  const reviewBar = review && editingProp == null ? (
    <section className="rounded-2xl border border-[#d4b46a]/50 bg-white p-4 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#8a6b2a] uppercase">
            Revisión del contrato
          </p>
          <p className="mt-1 text-xs leading-5 text-[#6d7c74]">
            {editing
              ? "Edite, quite o agregue párrafos e ítems en cada artículo. Los cambios se guardan solos en esta cotización."
              : "Así lo verá el cliente. Active la edición para ajustar artículos, quitar partes o agregar condiciones de este cliente."}
            {changes ? ` ${changes} ajuste${changes === 1 ? "" : "s"} en este contrato.` : ""}
          </p>
        </div>
        {editingProp == null ? (
          <button
            type="button"
            className={`rounded-xl px-3 py-2 text-sm font-medium ${
              editing ? "bg-[#0f2a1f] text-white" : "border border-[#d4b46a] bg-[#fff8e8] text-[#8a6b2a]"
            }`}
            onClick={() => setEditingLocal((v) => !v)}
          >
            {editing ? "Terminar edición" : "Editar contrato"}
          </button>
        ) : null}
      </div>
      {editing ? (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#6d7c74]">
          <span>{saveState || ""}</span>
          {changes ? (
            <button
              type="button"
              className="font-semibold text-[#9b2c2c] underline"
              onClick={() => {
                if (confirm("¿Quitar todos los ajustes y volver al contrato estándar?")) onEdits?.({});
              }}
            >
              Volver al contrato estándar
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  ) : null;

  return (
    <ContractEditingProvider
      value={{ edits, editing: review && editing, update: (next) => onEdits?.(next) }}
    >
    <DeliverableShell
      proposal={p}
      accent="official"
      tools={
        <>
          {reviewBar}
          {tools}
        </>
      }
      kicker="Documento contractual · Genera Solutions SAS"
      title={title}
      subtitle={`Elaborado a partir de la cotización ${p.quoteNumber || p.id.slice(0, 8).toUpperCase()} del ${p.createdAt}. Las partes lo revisan para decidir el cierre. No sustituye la firma manuscrita o electrónica de ambas partes.`}
    >
      <Clause k="intro" className="text-sm leading-7 text-[#4d5c55]">
        En {p.clientCity || GENERA_LEGAL.city}, a {todayLabel()}, se celebra el
        presente contrato entre:
      </Clause>

      <section className="rounded-2xl border border-[#eee8dc] bg-[#fbfaf6] p-4 text-sm leading-7">
        <Clause k="partes.proveedor" className="">
          <strong>EL PROVEEDOR:</strong> {GENERA_LEGAL.name}, persona jurídica
          identificada con NIT {GENERA_LEGAL.nit}, con domicilio en{" "}
          {GENERA_LEGAL.address}, correo {GENERA_LEGAL.email}, teléfono{" "}
          {GENERA_LEGAL.phone}. En adelante, «Genera Solutions SAS» o «el
          Proveedor».
        </Clause>
        <Clause k="partes.cliente" className="mt-3">
          <strong>EL CLIENTE:</strong> {p.clientName}, {idLabel}
          {p.clientAddress ? `, con dirección en ${p.clientAddress}` : ""}
          {p.clientCity ? `, ${p.clientCity}` : ""}
          {p.clientEmail ? `. Correo: ${p.clientEmail}` : ""}
          {p.clientPhone ? `. Teléfono: ${p.clientPhone}` : ""}. En adelante, «el
          Cliente».
        </Clause>
      </section>

      <Article k="art.objeto" title="Artículo 1. Objeto">
        {equipos ? (
          <Clause k="objeto.equipos" className={P}>
            Genera Solutions SAS se obliga a vender y entregar al Cliente los
            equipos descritos en la cotización anexa, en las cantidades y
            especificaciones allí indicadas. Este contrato{" "}
            <strong>no incluye</strong> instalación, ingeniería de detalle,
            visita técnica, obra civil, trámites RETIE, UPME ni conexión ante el
            operador de red, salvo que se pacte por escrito en un documento
            posterior.
          </Clause>
        ) : (
          <Clause k="objeto.planta" className={P}>
            El Cliente adquiere de Genera Solutions SAS el suministro,
            instalación y puesta en marcha de un sistema solar fotovoltaico de{" "}
            {num.format(p.systemKwp)} kWp, según la cotización anexa:{" "}
            {p.panelCount} módulos {p.panelLabel}; inversor {p.inverterLabel}
            {p.inverterSpec && !p.inverterKwAc
              ? ""
              : ` (${num.format(p.inverterKwAc)} kW AC)`}
            {p.includeBattery ? `; almacenamiento ${p.batteryLabel}` : ""}.
            Montaje: {p.mountLabel}. El alcance técnico es el de las categorías
            comerciales de esa oferta.
          </Clause>
        )}
      </Article>

      <Article k="art.anexo" title="Artículo 2. Anexo — la cotización">
        <Clause k="anexo.texto" className={P}>
          La cotización comercial identificada con el código{" "}
          <strong>{p.quoteNumber || p.id}</strong>, vigencia {p.validUntilDays} días, forma parte
          integral de este contrato. En caso de contradicción entre este texto y
          la cotización sobre precio, cantidades o equipos, prevalece la
          cotización publicada. En lo demás, prevalece este contrato.
        </Clause>
        <div className="mt-3 overflow-hidden rounded-xl border border-[#eee8dc]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f7f4ee] text-xs uppercase tracking-wide text-[#6d7c74]">
              <tr>
                <th className="px-3 py-2">Ítem</th>
                <th className="px-3 py-2 text-right">Cant.</th>
              </tr>
            </thead>
            <tbody>
              {p.commercialLines.map((line) => (
                <ContractLine
                  key={line.index}
                  k={`anexo.linea.${line.index}`}
                  title={line.title}
                  description={line.description}
                  qty={line.qty}
                  editing={review && editing}
                  edits={edits}
                  onEdits={onEdits}
                />
              ))}
              {(edits.added?.["anexo.lineas"] ?? []).map((row, i) =>
                review && editing ? (
                  <tr key={`add-${i}`} className="border-t border-[#eee8dc] print:hidden">
                    <td className="px-3 py-2" colSpan={2}>
                      <div className="flex items-start gap-2">
                        <textarea
                          className="w-full rounded-xl border border-[#d4b46a]/70 bg-[#fffdf7] px-3 py-2 text-sm"
                          rows={2}
                          value={row}
                          placeholder="Ítem adicional, por ejemplo: Trámite ante la copropiedad"
                          onChange={(e) =>
                            onEdits?.({
                              ...edits,
                              added: {
                                ...(edits.added ?? {}),
                                "anexo.lineas": (edits.added?.["anexo.lineas"] ?? []).map((r, j) =>
                                  j === i ? e.target.value : r
                                ),
                              },
                            })
                          }
                        />
                        <button
                          type="button"
                          className="mt-1 text-xs font-semibold text-[#9b2c2c]"
                          onClick={() =>
                            onEdits?.({
                              ...edits,
                              added: {
                                ...(edits.added ?? {}),
                                "anexo.lineas": (edits.added?.["anexo.lineas"] ?? []).filter((_, j) => j !== i),
                              },
                            })
                          }
                        >
                          Quitar
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : row.trim() ? (
                  <tr key={`add-${i}`} className="border-t border-[#eee8dc]">
                    <td className="px-3 py-2" colSpan={2}>
                      <p className="whitespace-pre-wrap font-medium">{row.trim()}</p>
                    </td>
                  </tr>
                ) : null
              )}
            </tbody>
          </table>
        </div>
        {review && editing ? (
          <button
            type="button"
            className="mt-2 rounded-lg border border-[#d8d2c4] bg-white px-2 py-1 text-[11px] font-semibold text-[#4d5c55] print:hidden"
            onClick={() =>
              onEdits?.({
                ...edits,
                added: {
                  ...(edits.added ?? {}),
                  "anexo.lineas": [...(edits.added?.["anexo.lineas"] ?? []), ""],
                },
              })
            }
          >
            + Agregar ítem a la tabla
          </button>
        ) : null}
      </Article>

      <Article k="art.precio" title="Artículo 3. Precio e impuestos">
        <Clause k="precio.texto" className={P}>
          El valor del contrato es <strong>{cop.format(p.totalCOP)}</strong>{" "}
          {p.ivaCOP > 0
            ? `(subtotal ${cop.format(p.subtotalCOP)} + IVA ${cop.format(p.ivaCOP)})`
            : "(sin IVA en el alcance cotizado, o IVA no aplicado a estos ítems)"}
          . Los precios están en pesos colombianos. Si el Cliente es agente
          retenedor, aplicará las retenciones de ley al momento de pagar la
          factura
          {p.withholdingsNote ? `: ${p.withholdingsNote}` : "."} Variaciones de
          TRM, aranceles o fletes posteriores a la vigencia de la cotización
          podrán ajustarse de común acuerdo si afectan equipos importados aún no
          despachados.
        </Clause>
      </Article>

      <Article k="art.pago" title="Artículo 4. Forma de pago y propiedad">
        <Clause k="pago.modalidad" className={P}>
          Modalidad: <strong>{p.payment.modality}</strong>. {p.payment.summary}.
        </Clause>
        <ItemList k="pago.cuotas" className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#4d5c55]">
          {p.payment.installments.map((row) => (
            <Item key={row.key} k={`pago.cuota.${row.key}`}>
              {row.label}
              {row.percent != null ? ` (${row.percent}%)` : ""}:{" "}
              {cop.format(row.amountCOP)} — {row.hint}
            </Item>
          ))}
        </ItemList>
        <Clause k="pago.condiciones" className="mt-3 text-sm leading-7 text-[#4d5c55]">
          El pago se hace contra factura de Genera Solutions SAS, en pesos
          colombianos, por transferencia o el medio que conste en la factura.
          Los equipos permanecen de propiedad de Genera Solutions SAS hasta el
          pago total. El retraso superior a diez (10) días calendario autoriza a
          Genera Solutions SAS a suspender despachos o la obra, ampliar plazos
          en igual medida y, si persiste la mora, retirar equipos o ejercer
          acciones legales, sin que ello constituya incumplimiento del
          Proveedor, y sin perjuicio de intereses de mora a la tasa máxima
          legal.
        </Clause>
      </Article>

      <Article
        k="art.plazo"
        title={equipos ? "Artículo 5. Entrega" : "Artículo 5. Plazo de ejecución"}
      >
        {equipos ? (
          <Clause k="plazo.equipos" className={P}>
            El plazo de despacho de referencia es de {p.executionDays} días
            hábiles tras el pago que habilite el pedido, sujeto a stock y a
            tiempos de importación informados. El riesgo de la cosa se
            transfiere al Cliente con la entrega en el sitio o transportador
            convenido. El Cliente verifica cantidades y estado aparente al
            recibir; reclamos por faltantes o daños de transporte se comunican
            por escrito dentro de las setenta y dos (72) horas siguientes.
          </Clause>
        ) : (
          <Clause k="plazo.planta" className={P}>
            El plazo de suministro e instalación es de {p.executionDays} días
            hábiles desde el anticipo y desde que el Cliente haya habilitado
            acceso, punto de conexión y condiciones de cubierta o predio. Ese
            plazo <strong>no cubre</strong> la legalización, interconexión ni
            los tiempos de la CREG, el operador de red o el comercializador,
            que están fuera del control de Genera Solutions SAS. Si el Cliente
            pide esos trámites, el Proveedor facilita requisitos y los gestiona
            en paralelo, sin que el retraso de autoridad desplace a
            incumplimiento. Retrasos imputables al Cliente, a autoridad o a
            fuerza mayor desplazan el cronograma en igual medida.
          </Clause>
        )}
      </Article>

      {!equipos ? (
        <Article k="art.etapas" title="Artículo 6. Etapas del proyecto">
          <ItemList
            k="etapas"
            as="ol"
            className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-[#4d5c55]"
          >
            <Item k="etapa.1">
              Verificación de sitio (visita o información que el Cliente
              suministre, si se omite la visita).
            </Item>
            <Item k="etapa.2">
              Dimensionamiento y propuesta técnica de ubicación de módulos y
              equipos, para aprobación del Cliente.
            </Item>
            <Item k="etapa.3">
              Instalación: estructura, módulos y demás componentes del alcance.
            </Item>
            <Item k="etapa.4">Encendido, configuración y puesta en marcha.</Item>
            <Item k="etapa.5">
              Interconexión según el alcance cotizado y, si aplica, acompañamiento
              ante el operador de red.
            </Item>
            <Item k="etapa.6">
              Monitoreo remoto: al Cliente se le crea un usuario visualizador en
              la app o plataforma. Genera Solutions SAS conserva el usuario
              administrativo para ajustes técnicos a distancia. No se entrega
              perfil administrativo al Cliente, para no comprometer garantías ni
              la configuración de fábrica.
            </Item>
          </ItemList>
        </Article>
      ) : null}

      <Article
        k="art.obligaciones"
        title={equipos ? "Artículo 6. Obligaciones de las partes" : "Artículo 7. Obligaciones de las partes"}
      >
        <p className="mt-2 text-sm font-semibold text-[#12241c]">
          Genera Solutions SAS se obliga a:
        </p>
        <ItemList k="obliga.proveedor" className="mt-1 list-disc space-y-1 pl-5 text-sm text-[#4d5c55]">
          {equipos ? (
            <>
              <Item k="obliga.prov.eq.1">Entregar los equipos cotizados, nuevos y de procedencia lícita.</Item>
              <Item k="obliga.prov.eq.2">Facturar conforme a la ley colombiana y al RUT del Cliente.</Item>
              <Item k="obliga.prov.eq.3">Trasladar las garantías de fábrica según el artículo de garantías.</Item>
            </>
          ) : (
            <>
              <Item k="obliga.prov.1">Ejecutar el alcance de la cotización con personal idóneo.</Item>
              <Item k="obliga.prov.2">
                Cumplir NTC 2050, RETIE y normas aplicables al montaje cotizado.
              </Item>
              <Item k="obliga.prov.3">
                Entregar cotización, propuesta de ubicación, fichas y garantías
                de equipos al finalizar, certificado según el momento pactado, y
                capacitación básica de encendido, apagado, monitoreo y parada de
                emergencia (manual de secuencia).
              </Item>
              <Item k="obliga.prov.4">
                Entregar reporte fotográfico del proceso de instalación.
              </Item>
              <Item k="obliga.prov.5">
                Responder frente al Cliente por el trabajo propio y por el
                subcontratado. Podrá subcontratar total o parcialmente. El
                personal de Genera Solutions SAS o de sus subcontratistas no
                tiene relación laboral con el Cliente.
              </Item>
            </>
          )}
        </ItemList>
        <p className="mt-3 text-sm font-semibold text-[#12241c]">
          El Cliente se obliga a:
        </p>
        <ItemList k="obliga.cliente" className="mt-1 list-disc space-y-1 pl-5 text-sm text-[#4d5c55]">
          <Item k="obliga.cli.1">Pagar en los plazos del artículo 4.</Item>
          <Item k="obliga.cli.2">
            Suministrar información veraz (incluido RUT) para facturación y
            retenciones.
          </Item>
          {equipos ? (
            <Item k="obliga.cli.eq.3">
              Recibir los equipos y disponer de sitio seguro. La instalación, si
              la requiere, es un contrato distinto.
            </Item>
          ) : (
            <>
              <Item k="obliga.cli.3">
                Facilitar acceso al predio, energía de obra, factura de energía
                si se requiere para el dimensionamiento, y condiciones de
                cubierta o estructura aptas. Planos y unifilares son opcionales.
              </Item>
              <Item k="obliga.cli.4">
                Declarar que el inmueble cumple condiciones estructurales,
                eléctricas y de seguridad. Daños o retrasos por deficiencias
                preexistentes no son a cargo de Genera Solutions SAS.
              </Item>
              <Item k="obliga.cli.5">
                Tramitar o colaborar en permisos de copropiedad, operador de
                red, UPME u otros que no estén expresamente incluidos en la
                cotización.
              </Item>
              <Item k="obliga.cli.6">
                Informar cambios de alcance que afecten costo o plazo, antes de
                ejecutarlos.
              </Item>
            </>
          )}
        </ItemList>
      </Article>

      {!equipos ? (
        <Article k="art.modificaciones" title="Artículo 8. Modificaciones al proyecto">
          <Clause k="modificaciones.texto" className={P}>
            Antes de instalar, el Cliente valida la propuesta técnica final de
            distribución de módulos, estructura y equipos. Cualquier cambio
            posterior se notifica por escrito o correo. Si incrementa costos o
            plazos, se cotiza como adicional y se firma un convenio
            modificatorio antes de continuar. Si disminuye costos, la diferencia
            se descuenta del saldo pendiente.
          </Clause>
        </Article>
      ) : null}

      <Article
        k="art.garantias"
        title={equipos ? "Artículo 7. Garantías" : "Artículo 9. Garantías"}
      >
        {warranties.length ? (
          <ItemList k="garantias" className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#4d5c55]">
            {warranties.map((item) => (
              <Item key={item.id} k={`garantia.${item.id}`}>
                {item.label}: {yearsLabel(item.years)}
                {item.detail.trim() ? ` · ${item.detail.trim()}` : ""}
              </Item>
            ))}
          </ItemList>
        ) : (
          <Clause k="garantias.fabrica" className={P}>
            Garantías de fábrica de los equipos listados, según el fabricante.
          </Clause>
        )}
        {p.warranties?.notes ? (
          <Clause k="garantias.notas" className={P}>
            {p.warranties.notes}
          </Clause>
        ) : null}
        <Clause k="garantias.condiciones" className="mt-3 text-sm leading-7 text-[#4d5c55]">
          El detalle de cada equipo está en las fichas técnicas que se
          entregan con el sistema o al liberar fichas. Las garantías de producto
          las cubre el fabricante. El Cliente las hace valer únicamente a través
          de Genera Solutions SAS, que gestiona el canal de reclamo durante el
          periodo indicado, siempre que el contrato esté pagado y no se hayan
          alterado, sobrecargado o instalado indebidamente los equipos. No hay
          garantías adicionales a las de las fichas y a las de este contrato.
        </Clause>
      </Article>

      <Article
        k="art.generacion"
        title={
          equipos
            ? "Artículo 8. Exclusión de garantías de resultado"
            : "Artículo 10. Generación, ahorros y exclusión de resultado"
        }
      >
        <Clause k="generacion.texto" className={P}>
          Genera Solutions SAS no garantiza operación ininterrumpida ni libre de
          errores. La producción estimada tiene un margen de variación de más o
          menos veinte por ciento (±20 %) según clima, suciedad, sombras,
          degradación y recortes de red.
          {!equipos
            ? ` Las cifras de la cotización (${num.format(p.annualGenerationKWh)} kWh/año de referencia) son estimaciones, no un resultado financiero asegurado.`
            : ""}{" "}
          No se garantiza un beneficio económico, ni que bajen los pagos a la
          electrificadora o al comercializador: cambian tarifas, contribución y
          hábitos de consumo. Quedan excluidos daños por uso contrario a
          fichas y manuales, intervención de terceros, humedad, descargas
          atmosféricas, vandalismo y uso distinto al previsto.
        </Clause>
      </Article>

      {!equipos ? (
        <Article k="art.exclusiones" title="Artículo 11. Exclusiones de obra civil y eléctrica">
          <Clause k="exclusiones.texto" className={P}>
            Salvo pacto escrito, quedan fuera del alcance: reforzamientos
            estructurales; adecuaciones civiles o remodelaciones; modificaciones
            internas de la red del inmueble; cambio de cubierta,
            impermeabilizaciones mayores o sustitución de techos; canalizaciones
            ocultas, cielos rasos, muros, zanjas o excavaciones; y adecuaciones
            para normas no informadas por el Cliente. Cualquier adicional se
            cotiza y contrata aparte.
          </Clause>
          <Clause k="exclusiones.retie" className="mt-3 text-sm leading-7 text-[#4d5c55]">
            Si se detectan condiciones que impidan cumplir RETIE, NTC u otras
            normas, Genera Solutions SAS puede suspender hasta que el Cliente
            las subsane, sin que ello sea incumplimiento del Proveedor.
          </Clause>
        </Article>
      ) : null}

      <Article
        k="art.responsabilidad"
        title={equipos ? "Artículo 9. Limitación de responsabilidad" : "Artículo 12. Limitación de responsabilidad"}
      >
        <Clause k="responsabilidad.texto" className={P}>
          La responsabilidad total de Genera Solutions SAS por este contrato,
          incluida culpa leve, se limita al valor efectivamente pagado por el
          Cliente. No hay lugar a lucro cesante, daño emergente indirecto,
          pérdida de ingresos o de producción, daño moral ni expectativas
          económicas no cumplidas. Esta limitación no aplica en dolo o culpa
          grave de Genera Solutions SAS, ni en lesiones a personas imputables a
          ella. El Cliente mantiene asegurada su edificación y bienes. Genera
          Solutions SAS no responde por la estructura existente del predio ni
          por redes internas ajenas al alcance cotizado, ni por daños a
          terceros originados por causas ajenas a su control, uso indebido,
          intervención de terceros, fallas de la red pública o fuerza mayor.
          Tras la puesta en marcha, el Cliente mantiene indemne a Genera
          Solutions SAS frente a reclamaciones de terceros por la operación del
          sistema.
        </Clause>
      </Article>

      <Article
        k="art.fuerza"
        title={equipos ? "Artículo 10. Fuerza mayor" : "Artículo 13. Fuerza mayor"}
      >
        <Clause k="fuerza.texto" className={P}>
          Guerra, pandemia, desastres naturales, lluvias extremas, granizo,
          tormentas, deslizamientos, incendios, actos de autoridad, bloqueos,
          paros, fallas de la red pública, retrasos de importación, escasez de
          materiales o de fletes, fallas de fabricante o transportista, y
          restricciones gubernamentales, suspenden plazos mientras dure el
          evento, sin penalidad ni indemnización. La parte afectada informa a
          la otra tan pronto le sea posible.
        </Clause>
      </Article>

      <Article
        k="art.terminacion"
        title={equipos ? "Artículo 11. Terminación" : "Artículo 14. Terminación"}
      >
        <Clause k="terminacion.texto" className={P}>
          El Cliente puede desistir sin costo antes de pagar el anticipo.
          Cualquiera puede terminar por incumplimiento grave no subsanado en
          diez (10) días hábiles desde el requerimiento escrito. Si el Cliente
          desiste sin causa después del anticipo o del pedido de equipos, y
          antes de la puesta en operación, Genera Solutions SAS retiene los
          costos ya comprometidos y hasta el cincuenta por ciento (50 %) del valor
          del contrato como cláusula penal, sin perjuicio de mayores daños
          demostrados. Si el sistema ya está en operación y el Cliente pide
          cancelar, liquida el 100 % del valor pactado. Lo pagado de más, si lo
          hay, se reembolsa en treinta (30) días. La terminación no extingue
          cláusulas de precio, garantías, limitación de responsabilidad ni
          confidencialidad.
        </Clause>
      </Article>

      {!equipos ? (
        <Article k="art.aceptacion" title="Artículo 15. Aceptación de la instalación">
          <Clause k="aceptacion.texto" className={P}>
            Se entiende aceptada la instalación y la puesta en marcha cuando el
            sistema entra en operación y el Cliente no presenta observaciones
            escritas dentro de los cinco (5) días hábiles siguientes.
          </Clause>
        </Article>
      ) : null}

      <Article
        k="art.datos"
        title={
          equipos
            ? "Artículo 12. Datos personales, confidencialidad y cesión"
            : "Artículo 16. Datos personales, confidencialidad y cesión"
        }
      >
        <Clause k="datos.texto" className={P}>
          Los datos del Cliente (incluido el RUT) se usan para cotizar, facturar
          y ejecutar este contrato, conforme a la Ley 1581 de 2012. El Cliente
          autoriza ese tratamiento y puede ejercer sus derechos por escrito a{" "}
          {GENERA_LEGAL.email}. Ninguna parte divulga precios, diseños ni
          información técnica, comercial o financiera de la otra, salvo
          obligación legal. El Cliente no cede este contrato sin consentimiento
          escrito de Genera Solutions SAS.
        </Clause>
      </Article>

      <Article
        k="art.ley"
        title={equipos ? "Artículo 13. Ley y controversias" : "Artículo 17. Ley y controversias"}
      >
        <Clause k="ley.texto" className={P}>
          Se rige por la ley colombiana. Las partes declaran celebrarlo de
          buena fe, sin vicios del consentimiento. Intentan arreglo directo en
          quince (15) días hábiles. De persistir, se someten a los jueces de la
          República de Colombia, en el domicilio del Cliente o, a elección de
          Genera Solutions SAS, en Bogotá. Este contrato y la cotización anexa
          son el acuerdo completo y sustituyen tratativas previas sobre el
          mismo objeto.
        </Clause>
      </Article>

      <Article
        k="art.notificaciones"
        title={equipos ? "Artículo 14. Notificaciones" : "Artículo 18. Notificaciones"}
      >
        <Clause k="notificaciones.cliente" className={P}>
          <strong>El Cliente:</strong> {p.clientName}
          {p.clientAddress ? ` · ${p.clientAddress}` : ""}
          {p.clientCity ? ` · ${p.clientCity}` : ""}
          {p.clientPhone ? ` · ${p.clientPhone}` : ""}
          {p.clientEmail ? ` · ${p.clientEmail}` : ""}.
        </Clause>
        <Clause k="notificaciones.proveedor" className={P}>
          <strong>Genera Solutions SAS:</strong> {GENERA_LEGAL.contactName},{" "}
          {GENERA_LEGAL.contactRole} · {GENERA_LEGAL.address} ·{" "}
          {GENERA_LEGAL.phone} · {GENERA_LEGAL.email}.
        </Clause>
        <Clause k="notificaciones.cierre" className={P}>
          Cada parte actualiza estos datos si cambian. La aceptación puede
          constar por firma manuscrita, firma electrónica o correo inequívoco
          desde {p.clientEmail || "la dirección registrada en la cotización"}.
        </Clause>
      </Article>

      {particularTerms.length ? (
        <Article k="art.particulares" title={`Artículo ${particularNo}. Condiciones particulares`}>
          <Clause k="particulares.intro" className={P}>
            Las condiciones de este artículo prevalecen sobre los artículos
            anteriores únicamente en lo que las contradigan. El precio, las
            cantidades y los equipos siguen siendo los de la cotización anexa.
          </Clause>
          <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-7 text-[#4d5c55]">
            {particularTerms.map((term) => (
              <li key={term.id}>
                {term.title ? <strong>{term.title}. </strong> : null}
                <span className="whitespace-pre-wrap">{term.body}</span>
              </li>
            ))}
          </ol>
        </Article>
      ) : null}

      <section className="grid gap-8 pt-4 sm:grid-cols-2">
        <SignBlock
          role="EL CLIENTE"
          name={p.clientName}
          extra={idDoc || p.clientCity}
        />
        <SignBlock
          role="EL PROVEEDOR"
          name={GENERA_LEGAL.name}
          extra={`NIT ${GENERA_LEGAL.nit}`}
        />
      </section>

      <p className="text-[11px] leading-5 text-[#6d7c74]">
        Plantilla generada por el Sistema Operativo Solar de Genera Solutions
        SAS a partir de la cotización. Es un documento comercial de trabajo. Un
        abogado colombiano puede revisarlo antes de usarlo en operaciones de
        alto valor o con cláusulas especiales (PPA, financiación, predios en
        copropiedad).
      </p>
    </DeliverableShell>
    </ContractEditingProvider>
  );
}

function ContractLine({
  k,
  title,
  description,
  qty,
  editing,
  edits,
  onEdits,
}: {
  k: string;
  title: string;
  description?: string;
  qty: number;
  editing: boolean;
  edits: ContractEdits;
  onEdits?: (next: ContractEdits) => void;
}) {
  const hidden = Boolean(edits.hidden?.includes(k));
  if (hidden && !editing) return null;
  if (hidden) {
    return (
      <tr className="border-t border-[#eee8dc] print:hidden">
        <td className="px-3 py-2 text-xs text-[#6d7c74]" colSpan={2}>
          Quitado de este contrato: {title}{" "}
          <button
            type="button"
            className="font-semibold text-[#1f6b45] underline"
            onClick={() =>
              onEdits?.({ ...edits, hidden: (edits.hidden ?? []).filter((row) => row !== k) })
            }
          >
            Restaurar
          </button>
        </td>
      </tr>
    );
  }
  return (
    <tr className="border-t border-[#eee8dc]">
      <td className="px-3 py-2">
        <p className="font-medium">{title}</p>
        {description ? <p className="text-xs text-[#6d7c74]">{description}</p> : null}
        {editing ? (
          <button
            type="button"
            className="mt-1 text-xs font-semibold text-[#9b2c2c] print:hidden"
            onClick={() =>
              onEdits?.({ ...edits, hidden: [...new Set([...(edits.hidden ?? []), k])] })
            }
          >
            Quitar ítem
          </button>
        ) : null}
      </td>
      <td className="px-3 py-2 text-right">{qty}</td>
    </tr>
  );
}

function SignBlock({
  role,
  name,
  extra,
}: {
  role: string;
  name: string;
  extra?: string;
}) {
  return (
    <div className="text-sm">
      <p className="text-[11px] font-semibold tracking-[0.16em] text-[#8a6b2a] uppercase">
        {role}
      </p>
      <div className="mt-12 border-t border-[#12241c] pt-2">
        <p className="font-medium">{name}</p>
        {extra ? <p className="text-xs text-[#6d7c74]">{extra}</p> : null}
        <p className="mt-1 text-xs text-[#6d7c74]">Nombre, firma y documento</p>
      </div>
    </div>
  );
}
