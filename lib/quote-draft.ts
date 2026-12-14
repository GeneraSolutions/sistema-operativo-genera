import type { SavedQuote } from "@/lib/saved-quotes";

/**
 * Borrador automático del cotizador: se guarda solo mientras se trabaja y se
 * recupera si la pantalla se recarga o falla. No reemplaza "Guardar cotización".
 */
const KEY = "genera.cotizador.draft.v1";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export type QuoteDraftDesk = "epc" | "servicios" | "equipos";

function draftKey(desk: QuoteDraftDesk = "epc") {
  if (desk === "servicios") return "genera.cotizador.servicios.draft.v1";
  if (desk === "equipos") return "genera.cotizador.equipos.draft.v1";
  return KEY;
}

export interface QuoteDraft {
  savedAt: string;
  step: number | null;
  quote: SavedQuote;
}

function slim(quote: SavedQuote): SavedQuote {
  return {
    ...quote,
    // Las imágenes pesadas no caben bien en localStorage; el resto sí.
    siteImageDataUrl:
      (quote.siteImageDataUrl || "").length > 60_000 ? undefined : quote.siteImageDataUrl,
    partnerLogoDataUrl:
      (quote.partnerLogoDataUrl || "").length > 60_000 ? undefined : quote.partnerLogoDataUrl,
    energyBill: quote.energyBill
      ? {
          ...quote.energyBill,
          photos: quote.energyBill.photos.map((p) => ({ ...p, dataUrl: "" })),
          pdfText: (quote.energyBill.pdfText || "").slice(0, 3000),
        }
      : quote.energyBill,
  };
}

export function saveQuoteDraft(
  quote: SavedQuote,
  step: number | null,
  desk: QuoteDraftDesk = "epc"
): void {
  if (typeof window === "undefined") return;
  const key = draftKey(desk);
  const draft: QuoteDraft = { savedAt: new Date().toISOString(), step, quote: slim(quote) };
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    try {
      // Sin cupo: se intenta de nuevo sin imágenes.
      localStorage.setItem(
        key,
        JSON.stringify({
          ...draft,
          quote: { ...draft.quote, siteImageDataUrl: undefined, partnerLogoDataUrl: undefined },
        })
      );
    } catch {
      /* sin espacio: se pierde solo el borrador */
    }
  }
}

export function loadQuoteDraft(desk: QuoteDraftDesk = "epc"): QuoteDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(draftKey(desk));
    if (!raw) return null;
    const draft = JSON.parse(raw) as QuoteDraft;
    if (!draft?.quote?.id) return null;
    if (Date.now() - Date.parse(draft.savedAt) > MAX_AGE_MS) return null;
    return draft;
  } catch {
    return null;
  }
}

export function clearQuoteDraft(desk: QuoteDraftDesk = "epc"): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(draftKey(desk));
  } catch {
    /* nada */
  }
}
