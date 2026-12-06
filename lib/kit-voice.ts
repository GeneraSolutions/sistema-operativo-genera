import type { InventoryItem } from "@/types/inventory";

/** Lo que el pedido por voz dejó listo para sumar al kit. */
export interface KitVoiceHit {
  itemId: string;
  qty: number;
  label: string;
  /** Sumar a la cantidad que ya está, en vez de reemplazarla. */
  add: boolean;
  role: string;
  said: string;
}

export interface KitVoiceMiss {
  said: string;
  options: string[];
}

export interface KitVoiceResult {
  hits: KitVoiceHit[];
  commercial: { label: string; applyIva: boolean }[];
  missed: KitVoiceMiss[];
  basics: boolean;
  /** El pedido nombró un tamaño, o pidió básicos en un kit que aún no lo tenía. */
  setSize: boolean;
  kwp: number;
  sizeLabel: string;
  lines: string[];
}

const PREFERRED = new Set([
  "pane-znshine-solar-650w",
  "inve-deye-5kw-bifasico-220v-hibrido",
  "inve-deye-8kw-bifasico-220v-hibrido",
  "batt-pytes-ebox-5kw-lv",
  "cabl-kibor-4mm",
  "stru-improinde-ps-riel-4-80",
  "stru-improinde-ps-clamp-universal",
  "stru-improinde-ps-lug-de-tierra",
  "dps-clamper-600v-40ka-dc",
  "prot-clamper-25a-600v-2p",
  "prot-voltio-50a-2p",
  "prot-suntree-8-circuitos",
  "lszh-centro-coraza-metalica-3-4-gris",
  "lszh-centro-coraza-plastica",
  "mc4-yro-mc4",
  "ac_c-centelsa-cable-8",
]);

const WORD_QTY: Record<string, number> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiuno: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
};

const TENS = new Set(["veinte", "treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"]);

const STOP = new Set([
  "de",
  "del",
  "la",
  "las",
  "los",
  "el",
  "un",
  "una",
  "y",
  "con",
  "para",
  "por",
  "en",
  "al",
  "que",
  "necesito",
  "quiero",
  "metro",
  "metros",
  "mts",
  "unidad",
  "unidades",
]);

function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/#/g, " ")
    .replace(/[^a-z0-9.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function itemLabel(item: InventoryItem): string {
  return `${item.brand} ${item.model || item.name}`.replace(/\s+/g, " ").trim();
}

function itemNumbers(item: InventoryItem): number[] {
  const found: number[] = [];
  const text = `${item.model} ${item.name} ${item.capacity ?? ""}`;
  for (const match of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const value = Number(match[0].replace(",", "."));
    if (Number.isFinite(value)) found.push(value);
  }
  if (item.capacity != null && Number.isFinite(item.capacity)) found.push(item.capacity);
  return found;
}

function specHits(spec: number, item: InventoryItem): boolean {
  return itemNumbers(item).some((value) => Math.abs(value - spec) < 0.051);
}

function readLeadingQty(text: string): { qty: number; rest: string; pairs: boolean; add: boolean } {
  let rest = text.trim();
  let add = false;
  const more = rest.match(/^(otros|otras|mas|adicionales)\s+/);
  if (more) {
    add = true;
    rest = rest.slice(more[0].length);
  }
  if (/\bmas\b/.test(rest)) add = true;

  let qty = 1;
  const digit = rest.match(/^(\d+(?:[.,]\d+)?)(?=\s|$)/);
  if (digit) {
    qty = Number(digit[1].replace(",", "."));
    rest = rest.slice(digit[0].length).trim();
  } else if (/^dos y medio\b/.test(rest)) {
    qty = 2.5;
    rest = rest.slice("dos y medio".length).trim();
  } else {
    const words = rest.split(" ");
    const first = words[0];
    if (first && TENS.has(first) && words[1] === "y" && words[2] && WORD_QTY[words[2]] && WORD_QTY[words[2]] < 10) {
      qty = WORD_QTY[first] + WORD_QTY[words[2]];
      rest = words.slice(3).join(" ");
    } else if (first && WORD_QTY[first] != null) {
      qty = WORD_QTY[first];
      rest = words.slice(1).join(" ");
    }
  }

  let pairs = false;
  const unit = rest.match(/^(pares?|metros?|mts|unidades?|cajas?|protecciones?)\s+/);
  if (unit) {
    pairs = unit[1].startsWith("par");
    const word = unit[1];
    if (word.startsWith("caja") || word.startsWith("proteccion")) rest = `${word} ${rest.slice(unit[0].length)}`;
    else rest = rest.slice(unit[0].length).trim();
  }
  rest = rest.replace(/^(?:de|del)\s+/, "");
  return { qty: qty > 0 ? qty : 1, rest: rest.trim(), pairs, add };
}

function specsOf(text: string): { specs: number[]; poles: string } {
  let source = text.replace(/\b(\d+|dos|tres)\s+polos?\b/g, (_, raw: string) => {
    const n = WORD_QTY[raw] || Number(raw);
    return n === 2 ? " 2p " : n === 3 ? " 3p " : " ";
  });
  const specs: number[] = [];
  source = source.replace(/(\d+(?:[.,]\d+)?)\s*(w|kw|kilovatios|v|voltios|a|amperios|mm|milimetros|circuitos)?/gi, (full, raw: string) => {
    const value = Number(raw.replace(",", "."));
    if (Number.isFinite(value)) specs.push(value);
    return " ";
  });
  const poles = /\b2p\b/.test(fold(source)) ? "2p" : /\b3p\b/.test(fold(source)) ? "3p" : "";
  return { specs, poles };
}

function categoryPool(clause: string, inventory: InventoryItem[]): { items: InventoryItem[]; hinted: boolean } {
  const rules: Array<{ re: RegExp; categories: string[] }> = [
    { re: /\bpaneles?\b|\bmodulos?\b/, categories: ["panel"] },
    { re: /\binversores?\b/, categories: ["inverter", "microinverter"] },
    { re: /\bbaterias?\b/, categories: ["battery"] },
    { re: /\brieles?\b|\brail\b/, categories: ["structure"] },
    { re: /\bclamps?\b|\bgrampas?\b/, categories: ["structure"] },
    { re: /\blugs?\b|de tierra\b/, categories: ["structure"] },
    { re: /\bdps\b/, categories: ["dps"] },
    { re: /\bcajas?\b|\bcircuitos?\b/, categories: ["protection_box"] },
    { re: /\bmc4\b/, categories: ["mc4"] },
    { re: /\bcorazas?\b/, categories: ["lszh_sheath"] },
    { re: /\bcable\b.*\bac\b|\bac\b.*\bcable\b|\bnumero\s*8\b|\bno\s*8\b/, categories: ["ac_cable"] },
    { re: /\bcable\b/, categories: ["cabling"] },
    { re: /\bproteccion/, categories: ["protection_dc", "protection_ac"] },
  ];
  for (const rule of rules) {
    if (!rule.re.test(clause)) continue;
    const items = inventory.filter((item) => item.active !== false && rule.categories.includes(item.category));
    if (items.length) return { items, hinted: true };
  }
  return { items: inventory.filter((item) => item.active !== false), hinted: false };
}

function roleFor(item: InventoryItem, clause: string): string {
  const text = fold(`${item.model} ${item.name} ${clause}`);
  if (item.category === "panel") return "panel";
  if (item.category === "inverter" || item.category === "microinverter") return "inverter";
  if (item.category === "battery") return "battery";
  if (item.category === "dps") return "dps";
  if (item.category === "protection_box") return "box";
  if (item.category === "mc4") return "mc4";
  if (item.category === "cabling") return "cable-dc";
  if (item.category === "ac_cable") return "cable-ac";
  if (item.category === "lszh_sheath") return /plastic|halogen/.test(text) ? "sheath-plastic" : "sheath-metal";
  if (item.category === "structure") {
    if (/clamp|grampa/.test(text)) return "clamp";
    if (/lug|tierra/.test(text)) return "lug";
    if (/riel|rail/.test(text)) return "rail";
    return "structure";
  }
  if (item.category === "protection_dc" || item.category === "protection_ac") {
    if (/\b25\b/.test(text)) return "protection-25";
    if (/\b50\b/.test(text)) return "protection-50";
    return "protection";
  }
  return item.category;
}

function chooseItem(
  clause: string,
  inventory: InventoryItem[]
): { item: InventoryItem; options: string[] } | null {
  const { items, hinted } = categoryPool(clause, inventory);
  const { specs, poles } = specsOf(clause);
  const tokens = fold(clause)
    .split(" ")
    .filter((token) => token.length > 2 && !STOP.has(token) && !/^\d/.test(token))
    .map((token) => (token.length > 4 && token.endsWith("es") ? token.slice(0, -2) : token.length > 3 && token.endsWith("s") ? token.slice(0, -1) : token));
  if (poles) tokens.push(poles);

  const ranked = items
    .map((item) => {
      const hay = fold(`${item.brand} ${item.model} ${item.name} ${item.notes || ""} ${item.id}`);
      let score = hinted ? 6 : 0;
      for (const token of tokens) {
        if (hay.includes(token)) score += 4 + Math.min(token.length, 8);
      }
      for (const spec of specs) {
        score += specHits(spec, item) ? 14 : -30;
      }
      if (poles && hay.includes(poles)) score += 8;
      if (item.isDefault) score += 1;
      return { item, score };
    })
    .filter((row) => row.score >= 6)
    .sort((a, b) => b.score - a.score || Number(PREFERRED.has(b.item.id)) - Number(PREFERRED.has(a.item.id)));

  if (!ranked.length) return null;
  const best = ranked[0];
  const close = ranked.filter((row) => best.score - row.score < 4).slice(0, 3);
  if (close.length > 1) {
    const preferred = close.filter((row) => PREFERRED.has(row.item.id));
    if (preferred.length === 1) return { item: preferred[0].item, options: [] };
    if (preferred.length > 1) {
      return { item: preferred[0].item, options: preferred.map((row) => itemLabel(row.item)) };
    }
    const defaults = close.filter((row) => row.item.isDefault);
    if (defaults.length === 1) return { item: defaults[0].item, options: [] };
    return { item: best.item, options: close.map((row) => itemLabel(row.item)) };
  }
  return { item: best.item, options: [] };
}

function readKitSize(text: string): { kwp: number; label: string } | null {
  const sized = text
    .replace(/\bdos y medio\b/g, "2.5")
    .replace(/\b(dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(?=kw\b|kilovat)/g, (_, word: string) => `${WORD_QTY[word]} `);
  const patterns = [
    /(?:kit|basicos|sistema|planta)(?:\s+de)?\s+(\d+(?:[.,]\d+)?)(?!\s*(?:paneles|modulos|rieles|metros|clamps|cajas|protecciones))(?:\s*(?:kw|kilovatios))?/,
    /(\d+(?:[.,]\d+)?)\s*(?:kw|kilovatios)\D{0,40}(?:kit|basicos|equipos basicos)/,
  ];
  for (const pattern of patterns) {
    const match = sized.match(pattern);
    if (!match) continue;
    const kwp = Number(match[1].replace(",", "."));
    if (!kwp || kwp > 5000) continue;
    const label = Number.isInteger(kwp) ? `${kwp} kW` : `${String(kwp).replace(".", ",")} kW`;
    return { kwp, label };
  }
  return null;
}

function labelForPanels(count: number): { kwp: number; label: string } {
  if (count <= 4) return { kwp: 2.5, label: "2,5 kW" };
  if (count <= 5) return { kwp: 3, label: "3 kW" };
  if (count <= 8) return { kwp: 5, label: "5 kW" };
  return { kwp: 8, label: "8 kW" };
}

function panelsForKw(kwp: number, watts: number): number {
  if (kwp <= 0 || watts <= 0) return 0;
  return Math.max(1, Math.ceil((kwp * 1000) / watts));
}

function byId(inventory: InventoryItem[], id: string): InventoryItem | undefined {
  return inventory.find((item) => item.id === id && item.active !== false);
}

function pushBasic(
  out: KitVoiceHit[],
  item: InventoryItem | undefined,
  qty: number,
  role: string
) {
  if (!item || qty <= 0) return;
  out.push({
    itemId: item.id,
    qty,
    label: itemLabel(item),
    add: false,
    role,
    said: "equipos básicos",
  });
}

/** Equipos del ejemplo de Genera, a escala del tamaño dicho. */
export function basicKitHits(kwp: number, panelCount: number, inventory: InventoryItem[]): KitVoiceHit[] {
  const panels = Math.max(0, Math.trunc(panelCount));
  if (panels <= 0) return [];
  const rails = Math.max(2, Math.ceil(panels / 4) * 2);
  const clamps = 2 + 2 * panels;
  const inverterId =
    kwp <= 5
      ? "inve-deye-5kw-bifasico-220v-hibrido"
      : kwp <= 8
        ? "inve-deye-8kw-bifasico-220v-hibrido"
        : kwp <= 10
          ? "inve-deye-10kw-bifasico-220v-hibrido"
          : "inve-deye-12kw-bifasico-220v-hibrido";
  const out: KitVoiceHit[] = [];
  pushBasic(out, byId(inventory, "pane-znshine-solar-650w"), panels, "panel");
  pushBasic(out, byId(inventory, inverterId), 1, "inverter");
  pushBasic(out, byId(inventory, "batt-pytes-ebox-5kw-lv"), 1, "battery");
  pushBasic(out, byId(inventory, "stru-improinde-ps-riel-4-80"), rails, "rail");
  pushBasic(out, byId(inventory, "stru-improinde-ps-clamp-universal"), clamps, "clamp");
  pushBasic(out, byId(inventory, "stru-improinde-ps-lug-de-tierra"), rails, "lug");
  pushBasic(out, byId(inventory, "dps-clamper-600v-40ka-dc"), 1, "dps");
  pushBasic(out, byId(inventory, "prot-clamper-25a-600v-2p"), 1, "protection-25");
  pushBasic(out, byId(inventory, "prot-voltio-50a-2p"), 2, "protection-50");
  pushBasic(out, byId(inventory, "prot-suntree-8-circuitos"), 2, "box");
  pushBasic(out, byId(inventory, "cabl-kibor-4mm"), Math.round((30 * panels) / 5), "cable-dc");
  pushBasic(out, byId(inventory, "lszh-centro-coraza-metalica-3-4-gris"), 15, "sheath-metal");
  pushBasic(out, byId(inventory, "lszh-centro-coraza-plastica"), 10, "sheath-plastic");
  pushBasic(out, byId(inventory, "mc4-yro-mc4"), panels <= 5 ? 12 : Math.max(12, panels * 2), "mc4");
  pushBasic(out, byId(inventory, "ac_c-centelsa-cable-8"), 20, "cable-ac");
  return out;
}

function commercialOf(clause: string): { label: string; applyIva: boolean } | null {
  if (/mano de obra/.test(clause)) return { label: "Mano de obra", applyIva: true };
  if (/logistica/.test(clause)) return { label: "Logística", applyIva: true };
  if (/viaticos?/.test(clause)) return { label: "Viáticos", applyIva: false };
  return null;
}

function splitClauses(text: string): string[] {
  const qtyWord = "\\d+(?:[.,]\\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|veinte|treinta|cuarenta|cincuenta";
  const marked = text
    .replace(/\s*[,;]\s*/g, " | ")
    .replace(new RegExp(`\\s+y\\s+(?=(?:${qtyWord})\\b)`, "g"), " | ")
    .replace(/\s+tambien\s+/g, " | ")
    .replace(/\s+ademas\s+/g, " | ")
    .replace(/\s+luego\s+/g, " | ");
  return marked
    .split("|")
    .map((part) =>
      part
        .replace(/^(?:necesito|quiero|por favor|agrega(?:r)?|pon(?:me|ga)?|incluye|sumale|deme|dame)\s+/, "")
        .trim()
    )
    .filter((part) => part.length > 1);
}

/**
 * Lee un pedido hablado o escrito y lo parte en equipos del inventario.
 * Si pide los básicos, suma el kit de ese tamaño y deja encima lo que nombró.
 */
export function parseKitVoice(
  text: string,
  inventory: InventoryItem[],
  current?: { kwp?: number; sizeLabel?: string }
): KitVoiceResult {
  const folded = fold(text);
  const sized = readKitSize(folded);
  const basics = /equipos?\s+basicos|\blo basico\b|\bkit basico\b|\blos basicos\b/.test(folded);
  const stripped = folded
    .replace(/agrega(?:r)?\s+(?:tambien\s+)?(?:los\s+)?equipos?\s+basicos(?:\s+de\s+\d+(?:[.,]\d+)?(?:\s*(?:kw|kilovatios))?)?/g, " ")
    .replace(/con\s+los\s+(?:equipos?\s+)?basicos(?:\s+de\s+\d+(?:[.,]\d+)?(?:\s*(?:kw|kilovatios))?)?/g, " ")
    .replace(/\bequipos?\s+basicos(?:\s+de\s+\d+(?:[.,]\d+)?(?:\s*(?:kw|kilovatios))?)?/g, " ")
    .replace(/\bkit\s+basico(?:\s+de\s+\d+(?:[.,]\d+)?(?:\s*(?:kw|kilovatios))?)?/g, " ")
    .replace(/\blos\s+basicos\b/g, " ")
    .replace(/\blo\s+basico\b/g, " ");

  const spoken: KitVoiceHit[] = [];
  const commercial: { label: string; applyIva: boolean }[] = [];
  const missed: KitVoiceMiss[] = [];

  for (const clause of splitClauses(stripped)) {
    if (/^(?:de\s+)?\d+(?:[.,]\d+)?\s*(?:kw|kilovatios)$/.test(clause)) continue;
    const service = commercialOf(clause);
    if (service) {
      commercial.push(service);
      continue;
    }
    const leading = readLeadingQty(clause);
    const said = leading.rest || clause;
    if (!said || /^(?:de\s+)?(?:kw|kilovatios|kit)$/.test(said)) continue;
    const chosen = chooseItem(said, inventory);
    if (!chosen || chosen.options.length > 1) {
      missed.push({
        said: clause,
        options: chosen?.options ?? [],
      });
      continue;
    }
    let qty = leading.qty;
    if (leading.pairs && chosen.item.category === "mc4") qty *= 2;
    spoken.push({
      itemId: chosen.item.id,
      qty,
      label: itemLabel(chosen.item),
      add: leading.add,
      role: roleFor(chosen.item, said),
      said: clause,
    });
  }

  const spokenPanel = spoken.find((hit) => hit.role === "panel");
  const fromPanels =
    !sized && basics && !current?.kwp && spokenPanel ? labelForPanels(Math.round(spokenPanel.qty)) : null;
  let kwp = sized?.kwp || fromPanels?.kwp || current?.kwp || 0;
  let sizeLabel = sized?.label || fromPanels?.label || current?.sizeLabel || "";
  if (basics && !kwp) {
    kwp = 3;
    sizeLabel = sizeLabel || "3 kW";
  }
  const panelWatts = byId(inventory, "pane-znshine-solar-650w")?.capacity || 650;
  const panelCount = spokenPanel ? Math.round(spokenPanel.qty) : panelsForKw(kwp, panelWatts);
  const roles = new Set(spoken.map((hit) => hit.role));
  const hits: KitVoiceHit[] = [];
  if (basics) {
    for (const hit of basicKitHits(kwp, panelCount, inventory)) {
      if (roles.has(hit.role)) continue;
      hits.push(hit);
    }
  }
  for (const hit of spoken) {
    const previous = hits.find((row) => row.itemId === hit.itemId);
    if (previous && hit.add) previous.qty += hit.qty;
    else if (previous) previous.qty = hit.qty;
    else hits.push(hit);
  }

  const setSize = Boolean(sized || fromPanels || (basics && !current?.sizeLabel));
  const lines = [
    setSize && sizeLabel ? `Tamaño ${sizeLabel}.` : "",
    ...hits.map((hit) => `${hit.qty.toLocaleString("es-CO")} × ${hit.label}`),
    ...commercial.map((row) => row.label),
    ...missed.map((row) =>
      row.options.length
        ? `No lo agregué: «${row.said}». Puede ser ${row.options.join(" o ")}.`
        : `No lo encontré en el inventario: «${row.said}».`
    ),
  ].filter(Boolean);

  return { hits, commercial, missed, basics, setSize, kwp, sizeLabel, lines };
}
