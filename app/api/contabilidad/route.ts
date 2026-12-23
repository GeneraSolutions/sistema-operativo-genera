import { NextRequest, NextResponse } from "next/server";
import { getSessionFromCookies } from "@/lib/auth/request";
import { listCustomRoles } from "@/lib/auth/custom-roles";
import { canAccessModule } from "@/lib/auth/roles";
import {
  emptyContabilidad,
  mergeContabilidad,
  type ContabilidadBundle,
} from "@/lib/contabilidad";
import { persistGet, persistSet } from "@/lib/persist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const KEY = "genera:contabilidad";
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

async function requireContabilidad() {
  const session = await getSessionFromCookies();
  if (!session) {
    return { error: NextResponse.json({ error: "No autenticado." }, { status: 401 }) };
  }
  const custom = await listCustomRoles();
  if (!canAccessModule(session.role, "contabilidad", custom)) {
    return { error: NextResponse.json({ error: "Sin permiso." }, { status: 403 }) };
  }
  return { session };
}

function asBundle(raw: unknown): ContabilidadBundle {
  const base = emptyContabilidad();
  if (!raw || typeof raw !== "object") return base;
  return mergeContabilidad(base, raw as Partial<ContabilidadBundle>);
}

export async function GET() {
  const gate = await requireContabilidad();
  if (gate.error) return gate.error;
  const stored = await persistGet<ContabilidadBundle>(KEY);
  return NextResponse.json(asBundle(stored), { headers: NO_STORE });
}

export async function POST(req: NextRequest) {
  const gate = await requireContabilidad();
  if (gate.error) return gate.error;
  let body: unknown = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const current = asBundle(await persistGet<ContabilidadBundle>(KEY));
  const merged = mergeContabilidad(asBundle(body), current);
  await persistSet(KEY, merged);
  return NextResponse.json(merged, { headers: NO_STORE });
}
