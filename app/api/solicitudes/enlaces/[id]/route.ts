import { NextRequest, NextResponse } from "next/server";
import { requireVisitaAccess } from "@/lib/intake-auth";
import { deleteIntakeLink, updateIntakeLink } from "@/lib/intake-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };
type Ctx = { params: Promise<{ id: string }> };

/** Activa o pausa un enlace. */
export async function PATCH(req: NextRequest, ctx: Ctx) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  const body = (await req.json()) as { active?: boolean };
  const link = await updateIntakeLink(id, { active: body.active !== false });
  if (!link) {
    return NextResponse.json({ error: "No encontrado." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ link }, { headers: NO_STORE });
}

export async function DELETE(req: NextRequest, ctx: Ctx) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  const { id } = await ctx.params;
  await deleteIntakeLink(id);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}
