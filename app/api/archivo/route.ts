import { NextRequest, NextResponse } from "next/server";
import {
  loadArchivoDeletedQuotes,
  loadArchivoGastos,
  loadArchivoQuote,
  patchArchivoQuoteTerms,
  writeArchivoQuote,
  loadArchivoLeads,
  loadArchivoObras,
  loadArchivoPlants,
  loadArchivoQuotes,
  loadArchivoReports,
  loadArchivoSizingDoctrine,
  loadArchivoSolarwin,
  loadArchivoVisits,
  removeArchivoLead,
  removeArchivoObra,
  removeArchivoPlant,
  removeArchivoQuote,
  removeArchivoReport,
  removeArchivoVisit,
  upsertArchivoGastos,
  upsertArchivoLeads,
  upsertArchivoObras,
  upsertArchivoPlants,
  upsertArchivoQuotes,
  upsertArchivoReport,
  upsertArchivoReports,
  upsertArchivoSizingDoctrine,
  upsertArchivoSolarwin,
  upsertArchivoVisit,
  upsertArchivoVisits,
} from "@/lib/archivo-server";
import { getSessionFromCookies } from "@/lib/auth/request";
import { canAccessModule, isAliadoRole } from "@/lib/auth/roles";
import { listCustomRoles } from "@/lib/auth/custom-roles";
import type { ObraJob } from "@/lib/obra";
import type { CommercialLead } from "@/lib/pipeline";
import type { SavedQuote } from "@/lib/saved-quotes";
import type { SavedVisit } from "@/lib/saved-visits";
import type { PlantProfile, SavedReport } from "@/lib/technical-reports";
import type { SizingDoctrine } from "@/lib/sizing-doctrine";
import type { GastoBundle } from "@/lib/gastos";
import type { SolarwinBundle } from "@/lib/solarwin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

async function requireArchivo() {
  const session = await getSessionFromCookies();
  if (!session) return { error: NextResponse.json({ error: "No autenticado." }, { status: 401 }) };
  const custom = await listCustomRoles();
  if (isAliadoRole(session.role)) return { session, aliado: true as const };
  if (!canAccessModule(session.role, "archivo", custom)) {
    return { error: NextResponse.json({ error: "Sin permiso." }, { status: 403 }) };
  }
  return { session, aliado: false as const };
}

function ownAliadoQuotes(
  quotes: SavedQuote[],
  session: { id: string; username: string }
) {
  return quotes.filter(
    (q) =>
      q.channel === "aliado" &&
      (q.savedBy === session.username || q.savedBy === session.id)
  );
}

async function quotesPayload(session: { id: string; username: string }, aliado: boolean) {
  const [quotes, deletedQuotes] = await Promise.all([
    loadArchivoQuotes(),
    loadArchivoDeletedQuotes(),
  ]);
  return {
    quotes: aliado ? ownAliadoQuotes(quotes, session) : quotes,
    deletedQuotes,
  };
}

async function payload(session: { id: string; username: string }, aliado: boolean) {
  if (aliado) {
    return {
      ...(await quotesPayload(session, true)),
      visits: [],
      reports: [],
      plants: [],
      obras: [],
      leads: [],
      sizingDoctrine: null,
      gastos: null,
      solarwin: null,
    };
  }
  const [quotes, visits, reports, plants, obras, leads, sizingDoctrine, gastos, solarwin] =
    await Promise.all([
      quotesPayload(session, false),
      loadArchivoVisits(),
      loadArchivoReports(),
      loadArchivoPlants(),
      loadArchivoObras(),
      loadArchivoLeads(),
      loadArchivoSizingDoctrine(),
      loadArchivoGastos(),
      loadArchivoSolarwin(),
    ]);
  return { ...quotes, visits, reports, plants, obras, leads, sizingDoctrine, gastos, solarwin };
}

function unavailable(error: unknown) {
  console.error("[archivo]", error);
  return NextResponse.json(
    { error: "El archivo no respondió. Intente de nuevo." },
    { status: 503, headers: NO_STORE }
  );
}

export async function GET(req: NextRequest) {
  const gate = await requireArchivo();
  if ("error" in gate && gate.error) return gate.error;
  const aliado = Boolean(gate.aliado);
  const { searchParams } = new URL(req.url);
  try {
    const quoteId = searchParams.get("quote");
    if (quoteId) {
      const found = await loadArchivoQuote(quoteId);
      const quote =
        found && (!aliado || ownAliadoQuotes([found], gate.session).length) ? found : null;
      return NextResponse.json({ quote }, { headers: NO_STORE });
    }
    if (searchParams.get("only") === "quotes") {
      return NextResponse.json(await quotesPayload(gate.session, aliado), { headers: NO_STORE });
    }
    return NextResponse.json(await payload(gate.session, aliado), { headers: NO_STORE });
  } catch (error) {
    return unavailable(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    return await handlePost(req);
  } catch (error) {
    return unavailable(error);
  }
}

async function handlePost(req: NextRequest) {
  const gate = await requireArchivo();
  if ("error" in gate && gate.error) return gate.error;
  const body = (await req.json()) as {
    quote?: SavedQuote;
    /** Guardado con control de versión. */
    sync?: { base: string | null; force?: boolean };
    quoteTerms?: {
      id: string;
      particularTerms?: SavedQuote["particularTerms"];
      contractEdits?: SavedQuote["contractEdits"];
    };
    quotes?: SavedQuote[];
    visit?: SavedVisit;
    visits?: SavedVisit[];
    report?: SavedReport;
    reports?: SavedReport[];
    plants?: PlantProfile[];
    obras?: ObraJob[];
    leads?: CommercialLead[];
    sizingDoctrine?: SizingDoctrine;
    gastos?: GastoBundle;
    solarwin?: SolarwinBundle;
  };
  const stampQuote = (q: SavedQuote): SavedQuote => ({
    ...q,
    channel: gate.aliado ? "aliado" : q.channel,
    savedBy: q.savedBy || gate.session.username,
    savedByName: q.savedByName || gate.session.name,
  });
  if (gate.aliado) {
    if (
      body.visit ||
      body.visits ||
      body.report ||
      body.reports ||
      body.plants ||
      body.obras ||
      body.leads ||
      body.sizingDoctrine ||
      body.gastos ||
      body.solarwin
    ) {
      return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
    }
  }
  const canWrite = (current: SavedQuote) =>
    !gate.aliado || ownAliadoQuotes([current], gate.session).length > 0;
  if (body.quoteTerms?.id) {
    const quote = await patchArchivoQuoteTerms(
      body.quoteTerms.id,
      Array.isArray(body.quoteTerms.particularTerms) ? body.quoteTerms.particularTerms : undefined,
      canWrite,
      body.quoteTerms.contractEdits
    );
    return NextResponse.json({ quote }, { status: quote ? 200 : 404, headers: NO_STORE });
  }
  if (body.quote?.id && body.sync) {
    const result = await writeArchivoQuote(stampQuote(body.quote), {
      base: body.sync.base ?? null,
      force: Boolean(body.sync.force),
      canWrite,
    });
    const status =
      result.status === "saved" ? 200 : result.status === "conflict" ? 409 : result.status === "deleted" ? 410 : 403;
    return NextResponse.json(result, { status, headers: NO_STORE });
  }
  if (body.quote?.id) await writeArchivoQuote(stampQuote(body.quote), { canWrite });
  if (body.quotes?.length) {
    await upsertArchivoQuotes(body.quotes.map(stampQuote), canWrite);
    if (!body.visits && !body.reports && new URL(req.url).searchParams.get("only") === "quotes") {
      return NextResponse.json(await quotesPayload(gate.session, Boolean(gate.aliado)), {
        headers: NO_STORE,
      });
    }
  }
  if (body.sizingDoctrine && !gate.aliado) {
    await upsertArchivoSizingDoctrine(body.sizingDoctrine);
  }
  if (body.gastos && !gate.aliado) {
    await upsertArchivoGastos(body.gastos);
  }
  if (body.solarwin && !gate.aliado) {
    await upsertArchivoSolarwin(body.solarwin);
  }
  if (body.visit?.id) await upsertArchivoVisit(body.visit);
  if (body.visits?.length) await upsertArchivoVisits(body.visits);
  const stampReport = (r: SavedReport): SavedReport => ({
    ...r,
    report: {
      ...r.report,
      savedBy: r.report.savedBy || gate.session.username,
      savedByName: r.report.savedByName || gate.session.name,
    },
  });
  if (body.report?.id) await upsertArchivoReport(stampReport(body.report));
  if (body.reports?.length) {
    await upsertArchivoReports(body.reports.map(stampReport));
  }
  if (body.plants?.length) await upsertArchivoPlants(body.plants);
  if (body.obras?.length) await upsertArchivoObras(body.obras);
  if (body.leads?.length) await upsertArchivoLeads(body.leads);
  return NextResponse.json(await payload(gate.session, Boolean(gate.aliado)), {
    headers: NO_STORE,
  });
}

export async function DELETE(req: NextRequest) {
  const gate = await requireArchivo();
  if ("error" in gate && gate.error) return gate.error;
  const { searchParams } = new URL(req.url);
  const quoteId = searchParams.get("quote");
  const visitId = searchParams.get("visit");
  const reportId = searchParams.get("report");
  const plantId = searchParams.get("plant");
  const obraId = searchParams.get("obra");
  const leadId = searchParams.get("lead");
  if (quoteId) {
    if (gate.aliado) {
      const current = await loadArchivoQuotes();
      const mine = ownAliadoQuotes(current, gate.session).some((q) => q.id === quoteId);
      if (!mine) {
        return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
      }
    }
    await removeArchivoQuote(quoteId);
  }
  if (gate.aliado && (visitId || reportId || plantId || obraId || leadId)) {
    return NextResponse.json({ error: "Sin permiso." }, { status: 403 });
  }
  if (visitId) await removeArchivoVisit(visitId);
  if (reportId) await removeArchivoReport(reportId);
  if (plantId) await removeArchivoPlant(plantId);
  if (obraId) await removeArchivoObra(obraId);
  if (leadId) await removeArchivoLead(leadId);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
