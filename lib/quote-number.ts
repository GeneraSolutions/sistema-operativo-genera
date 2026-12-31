/** Numeración de cotizaciones: 2026-001, y cada año vuelve a 001. */

export type QuoteNumberParts = { year: number; seq: number };

export type QuoteSeq = Record<string, number>;

type NumberedQuote = {
  id: string;
  quoteNumber?: string;
  issuedAt?: string;
  savedAt?: string;
};

const NUMBER_RE = /^(\d{4})-(\d+)$/;

export function parseQuoteNumber(value?: string | null): QuoteNumberParts | null {
  const match = String(value || "")
    .trim()
    .match(NUMBER_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const seq = Number(match[2]);
  if (year < 2020 || year > 2100 || !Number.isInteger(seq) || seq < 1) return null;
  return { year, seq };
}

export function formatQuoteNumber(year: number, seq: number): string {
  return `${year}-${String(seq).padStart(3, "0")}`;
}

export function quoteYear(quote: { issuedAt?: string; savedAt?: string }): number {
  for (const raw of [quote.issuedAt, quote.savedAt]) {
    const year = Number(String(raw || "").slice(0, 4));
    if (year >= 2020 && year <= 2100) return year;
  }
  return new Date().getFullYear();
}

function issuedDay(quote: { issuedAt?: string; savedAt?: string }): number {
  const issued = String(quote.issuedAt || "").slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(issued)) {
    const t = Date.parse(`${issued}T00:00:00.000Z`);
    if (Number.isFinite(t)) return t;
  }
  const saved = Date.parse(quote.savedAt || "");
  return Number.isFinite(saved) ? saved : 0;
}

function savedTime(quote: { savedAt?: string }): number {
  const saved = Date.parse(quote.savedAt || "");
  return Number.isFinite(saved) ? saved : 0;
}

export function quoteNumberLabel(value?: string | null): string {
  return parseQuoteNumber(value) ? String(value).trim() : "";
}

export function quoteListTitle(quote: {
  quoteNumber?: string;
  name?: string;
  clientName?: string;
}): string {
  const number = quoteNumberLabel(quote.quoteNumber);
  const name = (quote.clientName || quote.name || "Sin cliente").trim();
  return number ? `${number} · ${name}` : name;
}

export function quoteRecentLabel(quote: { quoteNumber?: string; name?: string }): string {
  const number = quoteNumberLabel(quote.quoteNumber);
  const name = (quote.name || "Cotización").trim();
  return number ? `${number} · ${name}` : name;
}

/**
 * Completa las cotizaciones sin número, en orden de fecha, sin reutilizar
 * consecutivos ya usados ni los que el contador ya reservó.
 */
export function assignMissingQuoteNumbers<T extends NumberedQuote>(
  quotes: T[],
  seq: QuoteSeq = {}
): { quotes: T[]; seq: QuoteSeq; changed: T[] } {
  const nextSeq: QuoteSeq = { ...seq };
  const used = new Set<string>();

  for (const quote of quotes) {
    const parsed = parseQuoteNumber(quote.quoteNumber);
    if (!parsed) continue;
    const label = formatQuoteNumber(parsed.year, parsed.seq);
    used.add(label);
    const key = String(parsed.year);
    nextSeq[key] = Math.max(nextSeq[key] || 0, parsed.seq);
  }

  const missing = quotes
    .filter((quote) => !parseQuoteNumber(quote.quoteNumber))
    .sort((a, b) => {
      const yearA = quoteYear(a);
      const yearB = quoteYear(b);
      if (yearA !== yearB) return yearA - yearB;
      const dayA = issuedDay(a);
      const dayB = issuedDay(b);
      if (dayA !== dayB) return dayA - dayB;
      const timeA = savedTime(a);
      const timeB = savedTime(b);
      if (timeA !== timeB) return timeA - timeB;
      return a.id.localeCompare(b.id);
    });

  const assigned = new Map<string, string>();
  for (const quote of missing) {
    const year = quoteYear(quote);
    const key = String(year);
    let n = (nextSeq[key] || 0) + 1;
    let label = formatQuoteNumber(year, n);
    while (used.has(label)) {
      n += 1;
      label = formatQuoteNumber(year, n);
    }
    nextSeq[key] = n;
    used.add(label);
    assigned.set(quote.id, label);
  }

  const changed: T[] = [];
  const next = quotes.map((quote) => {
    const label = assigned.get(quote.id);
    if (!label) {
      const parsed = parseQuoteNumber(quote.quoteNumber);
      if (parsed && quote.quoteNumber !== formatQuoteNumber(parsed.year, parsed.seq)) {
        const normalized = { ...quote, quoteNumber: formatQuoteNumber(parsed.year, parsed.seq) };
        changed.push(normalized);
        return normalized;
      }
      return quote;
    }
    const row = { ...quote, quoteNumber: label };
    changed.push(row);
    return row;
  });

  return { quotes: next, seq: nextSeq, changed };
}

/** Solo para mostrar el orden mientras el servidor aún no guarda el número. */
export function quotesWithDisplayNumbers<T extends NumberedQuote>(quotes: T[]): T[] {
  return assignMissingQuoteNumbers(quotes).quotes;
}
