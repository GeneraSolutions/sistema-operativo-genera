/**
 * Ajustes del contrato de una cotización: texto reescrito, párrafos o ítems
 * agregados y partes quitadas. Sin ajuste, el contrato sale con el texto estándar.
 */
export interface ContractEdits {
  /** Texto que reemplaza el de una parte. */
  text?: Record<string, string>;
  /** Párrafos o ítems agregados después de una parte. */
  added?: Record<string, string[]>;
  /** Partes quitadas de este contrato. */
  hidden?: string[];
}

const cleanList = (list: unknown) =>
  Array.isArray(list) ? list.map((row) => String(row ?? "")) : [];

export function cleanContractEdits(input?: ContractEdits | null): ContractEdits | undefined {
  if (!input || typeof input !== "object") return undefined;
  const out: ContractEdits = {};
  if (input.text && typeof input.text === "object") {
    const text: Record<string, string> = {};
    for (const [key, value] of Object.entries(input.text)) {
      if (typeof value === "string") text[key] = value;
    }
    if (Object.keys(text).length) out.text = text;
  }
  if (input.added && typeof input.added === "object") {
    const added: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(input.added)) {
      const rows = cleanList(value);
      if (rows.length) added[key] = rows;
    }
    if (Object.keys(added).length) out.added = added;
  }
  const hidden = [...new Set(cleanList(input.hidden).filter(Boolean))];
  if (hidden.length) out.hidden = hidden;
  return Object.keys(out).length ? out : undefined;
}

export function contractEditCount(edits?: ContractEdits | null): number {
  const clean = cleanContractEdits(edits);
  if (!clean) return 0;
  return (
    Object.keys(clean.text ?? {}).length +
    Object.values(clean.added ?? {}).reduce((n, rows) => n + rows.filter((r) => r.trim()).length, 0) +
    (clean.hidden?.length ?? 0)
  );
}

export const isHidden = (edits: ContractEdits | null | undefined, key: string) =>
  Boolean(edits?.hidden?.includes(key));

export function hideKey(edits: ContractEdits | null | undefined, key: string): ContractEdits {
  return { ...edits, hidden: [...new Set([...(edits?.hidden ?? []), key])] };
}

export function showKey(edits: ContractEdits | null | undefined, key: string): ContractEdits {
  return { ...edits, hidden: (edits?.hidden ?? []).filter((row) => row !== key) };
}

export function setText(edits: ContractEdits | null | undefined, key: string, value: string): ContractEdits {
  return { ...edits, text: { ...(edits?.text ?? {}), [key]: value } };
}

export function resetText(edits: ContractEdits | null | undefined, key: string): ContractEdits {
  const text = { ...(edits?.text ?? {}) };
  delete text[key];
  return { ...edits, text };
}

export function addRow(edits: ContractEdits | null | undefined, key: string): ContractEdits {
  return { ...edits, added: { ...(edits?.added ?? {}), [key]: [...(edits?.added?.[key] ?? []), ""] } };
}

export function setRow(
  edits: ContractEdits | null | undefined,
  key: string,
  index: number,
  value: string
): ContractEdits {
  const rows = [...(edits?.added?.[key] ?? [])];
  rows[index] = value;
  return { ...edits, added: { ...(edits?.added ?? {}), [key]: rows } };
}

export function removeRow(edits: ContractEdits | null | undefined, key: string, index: number): ContractEdits {
  const rows = (edits?.added?.[key] ?? []).filter((_, i) => i !== index);
  return { ...edits, added: { ...(edits?.added ?? {}), [key]: rows } };
}

/** Texto visible de una parte: el reescrito o, si no hay, el estándar. */
export function textOf(edits: ContractEdits | null | undefined, key: string, fallback: string): string {
  const custom = edits?.text?.[key];
  return typeof custom === "string" ? custom : fallback;
}

export const CONTRACT_EDITS_KEY = "genera-os-contract-edits";
export const CONTRACT_EDITS_EVENT = "genera-contract-edits";
export const CONTRACT_QUOTE_KEY = "genera-os-contract-quote";

type StoredContractEdits = { at: number; quoteId?: string; edits?: ContractEdits };

function readStoredContractEdits(): StoredContractEdits | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONTRACT_EDITS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredContractEdits;
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** Recuerda de qué cotización es el contrato que se está revisando. */
export function rememberContractQuote(quoteId?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (quoteId) window.localStorage.setItem(CONTRACT_QUOTE_KEY, quoteId);
    else window.localStorage.removeItem(CONTRACT_QUOTE_KEY);
  } catch {
    /* la copia local es opcional */
  }
}

export function loadContractQuoteId(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(CONTRACT_QUOTE_KEY) || readStoredContractEdits()?.quoteId || "";
  } catch {
    return "";
  }
}

/** Guarda los ajustes de la vista previa local, sin tocar el servidor. */
export function saveLocalContractEdits(edits?: ContractEdits | null, quoteId?: string): void {
  if (typeof window === "undefined") return;
  try {
    const clean = cleanContractEdits(edits) ?? {};
    const id = quoteId !== undefined ? quoteId || undefined : loadContractQuoteId() || undefined;
    if (quoteId !== undefined) rememberContractQuote(id);
    window.localStorage.setItem(
      CONTRACT_EDITS_KEY,
      JSON.stringify({ at: Date.now(), quoteId: id, edits: clean })
    );
    window.dispatchEvent(new Event(CONTRACT_EDITS_EVENT));
  } catch {
    /* la copia local es opcional */
  }
}

export function loadLocalContractEdits(quoteId?: string): ContractEdits {
  const stored = readStoredContractEdits();
  if (!stored) return {};
  if (quoteId && stored.quoteId && stored.quoteId !== quoteId) return {};
  return cleanContractEdits(stored.edits) ?? {};
}

export function clearLocalContractEdits(): void {
  saveLocalContractEdits({});
}

/** Texto plano de un nodo de React, para poder editarlo. */
export function plainText(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (typeof node === "object" && "props" in node) {
    return plainText((node as { props?: { children?: unknown } }).props?.children);
  }
  return "";
}
