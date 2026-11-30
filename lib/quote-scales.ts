import type { SavedQuote } from "@/lib/saved-quotes";

/** Rangos de sistema para arrancar una cotización y buscar parecidas. */
export interface QuoteScale {
  id: string;
  name: string;
  hint: string;
  minKwp: number;
  maxKwp: number;
  /** Potencia con la que se arma el sistema si no hay una parecida. */
  startKwp: number;
}

export const QUOTE_SCALES: QuoteScale[] = [
  {
    id: "residencial",
    name: "Residencial",
    hint: "Casa · 1 a 12 kWp",
    minKwp: 1,
    maxKwp: 12,
    startKwp: 5,
  },
  {
    id: "comercial",
    name: "Comercial",
    hint: "Local o negocio · 15 a 30 kWp",
    minKwp: 15,
    maxKwp: 30,
    startKwp: 20,
  },
  {
    id: "industrial",
    name: "Industrial",
    hint: "Planta · 50 a 150 kWp",
    minKwp: 50,
    maxKwp: 150,
    startKwp: 50,
  },
  {
    id: "minigranja",
    name: "Mini granja",
    hint: "100 a 999 kWp",
    minKwp: 100,
    maxKwp: 999,
    startKwp: 100,
  },
  {
    id: "granja",
    name: "Granja solar",
    hint: "1 a 5 MWp",
    minKwp: 1000,
    maxKwp: 5000,
    startKwp: 1000,
  },
];

export function quotesInScale(quotes: SavedQuote[], scale: QuoteScale): SavedQuote[] {
  return quotes.filter((q) => {
    const kwp = Number(q.systemKwp);
    return Number.isFinite(kwp) && kwp >= scale.minKwp && kwp <= scale.maxKwp;
  });
}

/**
 * Las más cercanas al consumo mensual que se está cotizando.
 * Sin consumo, quedan las más recientes del rango.
 */
export function rankQuotesByConsumption(
  quotes: SavedQuote[],
  monthlyKwh: number,
  limit = 4
): SavedQuote[] {
  const target = monthlyKwh > 0 ? monthlyKwh : 0;
  return [...quotes]
    .sort((a, b) => {
      if (target > 0) {
        const da = a.monthlyConsumption > 0 ? Math.abs(a.monthlyConsumption - target) : 1e12;
        const db = b.monthlyConsumption > 0 ? Math.abs(b.monthlyConsumption - target) : 1e12;
        if (da !== db) return da - db;
      }
      return Date.parse(b.savedAt) - Date.parse(a.savedAt);
    })
    .slice(0, limit);
}

/** Texto corto de qué tan cerca está del consumo actual. */
export function consumptionCloseness(quoteKwh: number, targetKwh: number): string {
  if (targetKwh <= 0 || quoteKwh <= 0) return "";
  const pct = Math.round((Math.abs(quoteKwh - targetKwh) / targetKwh) * 100);
  if (pct <= 5) return "muy parecida";
  if (pct <= 15) return "parecida";
  return `${pct}% de diferencia`;
}
