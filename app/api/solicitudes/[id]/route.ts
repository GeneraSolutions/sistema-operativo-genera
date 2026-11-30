import { NextRequest, NextResponse } from "next/server";
import { requireVisitaAccess } from "@/lib/intake-auth";
import {
  deleteIntake,
  getIntake,
  setIntakeStatus,
} from "@/lib/intake-server";
import type { IntakeStatus } from "@/lib/intake";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
type Ctx = { params: Promise<{ id: string }> };

/** Solicitud completa (con fotos). */
export async function GET(req: NextRequest, ctx: Ctx) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const intake = await getIntake(id);
  if (!intake) {
    return NextResponse.json({ error: "No encontrada." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ intake }, { headers: NO_STORE });
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const body = (await req.json()) as { status?: IntakeStatus };
  if (!body.status || !["nuevo", "atendido", "archivado"].includes(body.status)) {
    return NextResponse.json({ error: "Estado inválido." }, { status: 400, headers: NO_STORE });
  }
  const intake = await setIntakeStatus(id, body.status);
  if (!intake) {
    return NextResponse.json({ error: "No encontrada." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

/** ?registros=1 también borra el lead y la visita preliminar. */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const withRecords = req.nextUrl.searchParams.get("registros") === "1";
  const ok = await deleteIntake(id, { withRecords });
  if (!ok) {
    return NextResponse.json({ error: "No encontrada." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
