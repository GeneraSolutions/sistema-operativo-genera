import { NextRequest, NextResponse } from "next/server";
import { requireVisitaAccess } from "@/lib/intake-auth";
import {
  createIntakeLink,
  listIntakeLinks,
  listIntakes,
} from "@/lib/intake-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/** Bandeja: solicitudes recibidas + enlaces creados. */
export async function GET(req: NextRequest) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  try {
    const [intakes, links] = await Promise.all([listIntakes(), listIntakeLinks()]);
    return NextResponse.json({ intakes, links }, { headers: NO_STORE });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: detail }, { status: 500, headers: NO_STORE });
  }
}

/** Crea un enlace para compartir. */
export async function POST(req: NextRequest) {
  const auth = requireVisitaAccess(req);
  if ("error" in auth) return auth.error;
  try {
    const body = (await req.json()) as {
      mode?: "cliente" | "tecnico";
      label?: string;
      clientName?: string;
    };
    const link = await createIntakeLink({
      mode: body.mode === "tecnico" ? "tecnico" : "cliente",
      label: String(body.label || "").trim() || "Enlace general",
      clientName: body.clientName,
      createdBy: auth.session.name,
    });
    return NextResponse.json({ link }, { headers: NO_STORE });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: detail }, { status: 500, headers: NO_STORE });
  }
}
