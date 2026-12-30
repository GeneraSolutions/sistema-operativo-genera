import type { SavedQuote } from "@/lib/saved-quotes";

/** Quita las fotos del recibo. Conserva su id para poder recuperarlas. */
export function withoutBillPhotos(quote: SavedQuote): SavedQuote {
  const photos = quote.energyBill?.photos;
  if (!quote.energyBill || !Array.isArray(photos) || !photos.some((p) => p?.dataUrl)) {
    return quote;
  }
  return {
    ...quote,
    energyBill: {
      ...quote.energyBill,
      photos: photos.map((p) => ({ ...p, dataUrl: "" })),
    },
  };
}

export function hasMissingBillPhotos(quote: SavedQuote | null | undefined): boolean {
  const photos = quote?.energyBill?.photos;
  return Array.isArray(photos) && photos.some((p) => p?.id && !p.dataUrl);
}

/** Rellena fotos vacías con la misma foto (mismo id) de otra copia. */
export function fillBillPhotos(
  quote: SavedQuote,
  lookup: (photoId: string) => string | undefined
): SavedQuote {
  if (!hasMissingBillPhotos(quote) || !quote.energyBill) return quote;
  let changed = false;
  const photos = quote.energyBill.photos.map((p) => {
    if (!p?.id || p.dataUrl) return p;
    const dataUrl = lookup(p.id);
    if (!dataUrl) return p;
    changed = true;
    return { ...p, dataUrl };
  });
  return changed ? { ...quote, energyBill: { ...quote.energyBill, photos } } : quote;
}

export function fillBillPhotosFrom(quote: SavedQuote, source?: SavedQuote | null): SavedQuote {
  const photos = source?.energyBill?.photos;
  if (!Array.isArray(photos) || !photos.length) return quote;
  return fillBillPhotos(quote, (id) => photos.find((p) => p?.id === id)?.dataUrl || undefined);
}
