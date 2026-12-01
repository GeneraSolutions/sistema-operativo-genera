import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth/request";
import { appendIntelligenceLog } from "@/lib/intelligence-log";
import { MAX_BILL_PHOTOS, type EnergyBillPhoto } from "@/lib/energy-bill";
import { readEnergyBillFromPhotos } from "@/lib/read-energy-bill";

export const runtime = "nodejs";
export const maxDuration = 90;

interface Body {
  photos?: EnergyBillPhoto[];
  pdfText?: string;
}

export async function POST(req: NextRequest) {
  try {
    const session = getSessionFromRequest(req);
    if (!session) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }
    const body = (await req.json()) as Body;
    const photos = (body.photos ?? [])
      .filter((p) => p.dataUrl?.startsWith("data:image"))
      .slice(0, MAX_BILL_PHOTOS);
    const pdfText = body.pdfText?.trim() || "";
    if (!photos.length && !pdfText) {
      return NextResponse.json(
        { error: "Suba al menos una foto o un PDF del recibo." },
        { status: 400 }
      );
    }

    const read = await readEnergyBillFromPhotos(photos, pdfText);
    if (!read.offline) {
      await appendIntelligenceLog(session, {
        mode: "specialist",
        specialistLabel: "Lectura de recibo de energía",
        question: `Recibo ${photos.length} foto(s)`,
        answer: `${read.bill.utility || "Empresa"} · ${read.bill.consumptionKWh} kWh · ${read.bill.effectiveTariffCOPPerKWh} $/kWh`,
      });
    }
    return NextResponse.json({ bill: read.bill, offline: read.offline });
  } catch (err) {
    const detail = err instanceof Error ? err.message : "Error desconocido";
    return NextResponse.json(
      { error: `No se pudo leer el recibo: ${detail}` },
      { status: 500 }
    );
  }
}
