import { NextRequest, NextResponse } from "next/server";
import {
  getIntakeLink,
  sanitizeAnswers,
  sanitizePhotos,
  saveIntake,
  tooManySubmissions,
} from "@/lib/intake-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

/** Público: el enlace (token) es la llave. Crea solicitud + lead + visita preliminar. */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      token?: string;
      answers?: unknown;
      photos?: unknown;
      website?: string;
    };
    // Campo trampa: los bots lo llenan, las personas no lo ven.
    if (body.website) return NextResponse.json({ ok: true }, { headers: NO_STORE });

    const link = await getIntakeLink(String(body.token || ""));
    if (!link || !link.active) {
      return NextResponse.json(
        { error: "Este enlace ya no está activo. Pide uno nuevo a Genera Solutions." },
        { status: 404, headers: NO_STORE }
      );
    }
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "local";
    if (tooManySubmissions(`${link.id}:${ip}`)) {
      return NextResponse.json(
        { error: "Ya enviaste varias solicitudes. Intenta de nuevo más tarde." },
        { status: 429, headers: NO_STORE }
      );
    }

    const result = await saveIntake({
      link,
      answers: sanitizeAnswers(body.answers),
      photos: sanitizePhotos(body.photos),
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: `Falta: ${result.errors.join(" · ")}`, errors: result.errors },
        { status: 400, headers: NO_STORE }
      );
    }
    return NextResponse.json({ ok: true, id: result.intake.id }, { headers: NO_STORE });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Error";
    return NextResponse.json({ error: detail }, { status: 500, headers: NO_STORE });
  }
}
