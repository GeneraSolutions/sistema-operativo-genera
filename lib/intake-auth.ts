import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/request";
import { sessionAllowsModule } from "@/lib/auth/roles";
import type { SessionUser } from "@/lib/auth/session";

/** Solo quien puede ver Visitas técnicas administra las solicitudes. */
export function requireVisitaAccess(
  req: NextRequest
): { session: SessionUser } | { error: NextResponse } {
  const session = getSessionFromRequest(req);
  if (!session) {
    return { error: NextResponse.json({ error: "No autenticado." }, { status: 401 }) };
  }
  if (!sessionAllowsModule("visita", session.role, session.modules)) {
    return { error: NextResponse.json({ error: "Sin permiso." }, { status: 403 }) };
  }
  return { session };
}
