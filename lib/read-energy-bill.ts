import OpenAI from "openai";
import {
  ENERGY_BILL_SYSTEM,
  MAX_BILL_PHOTOS,
  normalizeEnergyBill,
  type EnergyBill,
  type EnergyBillPhoto,
} from "@/lib/energy-bill";
export interface BillReading {
  bill: EnergyBill;
  offline: boolean;
  /** Solo si el recibo lo muestra y se entiende. */
  service: "monofasico" | "bifasico" | "trifasico" | null;
}

function asService(value: unknown): BillReading["service"] {
  const s = String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (!s || s === "nose" || s === "no se") return null;
  if (s.includes("tri")) return "trifasico";
  if (s.includes("bi")) return "bifasico";
  if (s.includes("mono")) return "monofasico";
  return null;
}

/** Lee fotos de un recibo colombiano. Sin clave de visión devuelve el recibo vacío. */
export async function readEnergyBillFromPhotos(
  photos: EnergyBillPhoto[],
  pdfText = ""
): Promise<BillReading> {
  const images = photos
    .filter((p) => p.dataUrl?.startsWith("data:image"))
    .slice(0, MAX_BILL_PHOTOS);
  const text = pdfText.trim();
  const empty = normalizeEnergyBill({}, images);
  if (!images.length && !text) {
    return { bill: empty, offline: true, service: null };
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      bill: normalizeEnergyBill(
        {
          extras:
            "Sin clave de visión: el recibo quedó adjunto y los números hay que completarlos a mano.",
        },
        images
      ),
      offline: true,
      service: null,
    };
  }

  const client = new OpenAI({ apiKey, timeout: 55_000 });
  const imageParts = images.flatMap((p, i) => [
    { type: "text" as const, text: `— Recibo foto ${i + 1} —` },
    {
      type: "image_url" as const,
      image_url: { url: p.dataUrl, detail: "high" as const },
    },
  ]);

  const completion = await client.chat.completions.create({
    model: process.env.OPENAI_VISION_MODEL || process.env.OPENAI_MODEL || "gpt-4o",
    temperature: 0.1,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: `${ENERGY_BILL_SYSTEM}
Además, si el recibo muestra el tipo de servicio, incluye "service": "monofasico", "bifasico" o "trifasico". Si no se ve, "service": "".`,
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: [
              "Lea un recibo de energía colombiano y extraiga los campos. Sea literal con transformador, circuito, kWh y $/kWh.",
              text
                ? `Texto extraído del PDF (prioridad para cifras):\n${text.slice(0, 12000)}`
                : "",
            ]
              .filter(Boolean)
              .join("\n\n"),
          },
          ...imageParts,
        ],
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content?.trim() || "{}";
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    parsed = { extras: raw };
  }
  return {
    bill: normalizeEnergyBill(parsed, images),
    offline: false,
    service: asService(parsed.service),
  };
}
