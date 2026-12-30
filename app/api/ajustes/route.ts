import { NextRequest, NextResponse } from "next/server";
import { listCustomRoles } from "@/lib/auth/custom-roles";
import { getSessionFromCookies } from "@/lib/auth/request";
import { canAccessModule, isAliadoRole } from "@/lib/auth/roles";
import { persistGetStrict, persistSet } from "@/lib/persist";
import {
  emptySharedSettings,
  isEmptyPatch,
  mergeSharedSettings,
  type SharedSettings,
  type SharedSettingsPatch,
} from "@/lib/shared-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const KEY = "genera:ajustes-compartidos";
const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

async function gate() {
  const session = await getSessionFromCookies();
  if (!session) return { error: NextResponse.json({ error: "No autenticado." }, { status: 401 }) };
  if (isAliadoRole(session.role)) {
    return { error: NextResponse.json({ error: "Sin permiso." }, { status: 403 }) };
  }
  const custom = await listCustomRoles();
  const can = (m: Parameters<typeof canAccessModule>[1]) => canAccessModule(session.role, m, custom);
  const catalog = can("inventario") || can("gastos");
  const quoting = can("cotizador");
  if (!catalog && !quoting && !can("contabilidad") && !can("obra")) {
    return { error: NextResponse.json({ error: "Sin permiso." }, { status: 403 }) };
  }
  return { catalog, quoting };
}

async function load(): Promise<SharedSettings> {
  return mergeSharedSettings(emptySharedSettings(), (await persistGetStrict<SharedSettings>(KEY)) ?? {});
}

function unavailable(error: unknown) {
  console.error("[ajustes]", error);
  return NextResponse.json({ error: "Ajustes no disponibles." }, { status: 503, headers: NO_STORE });
}

export async function GET() {
  const access = await gate();
  if ("error" in access) return access.error;
  try {
    return NextResponse.json(await load(), { headers: NO_STORE });
  } catch (error) {
    return unavailable(error);
  }
}

export async function POST(req: NextRequest) {
  const access = await gate();
  if ("error" in access) return access.error;
  const body = (await req.json().catch(() => null)) as SharedSettingsPatch | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Datos inválidos." }, { status: 400 });
  }
  const patch: SharedSettingsPatch = {};
  if (access.catalog) {
    patch.inventory = body.inventory;
    patch.categories = body.categories;
    patch.trm = body.trm;
  }
  if (access.quoting) {
    patch.kits = body.kits;
    patch.tax = body.tax;
    patch.warranties = body.warranties;
  }
  try {
    const current = await load();
    if (isEmptyPatch(patch)) return NextResponse.json(current, { headers: NO_STORE });
    const next = mergeSharedSettings(current, patch);
    await persistSet(KEY, next);
    return NextResponse.json(next, { headers: NO_STORE });
  } catch (error) {
    return unavailable(error);
  }
}
