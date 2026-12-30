import type { EpcProposal } from "@/types/proposal";
import { DEMO_EPC_PROPOSAL } from "@/lib/demo-epc-proposal";

import { safeGetJson, safeRemove, safeSet } from "@/lib/safe-storage";

const KEY = "genera-os-epc-proposals";
/** Solo las últimas: el original de cada enlace vive en el servidor. */
const MAX_CACHED = 4;

function readMap(): Record<string, EpcProposal> {
  if (typeof window === "undefined") return {};
  const parsed = safeGetJson<Record<string, EpcProposal>>(KEY, {});
  return parsed && typeof parsed === "object" ? parsed : {};
}

/** Copia local de apoyo. Nunca lanza error si el navegador no tiene cupo. */
export function saveProposal(proposal: EpcProposal): void {
  if (typeof window === "undefined" || !proposal?.id) return;
  try {
    const map = readMap();
    const preview = proposal.id === "preview" ? proposal : map.preview;
    const others = Object.keys(map).filter(
      (id) => id !== proposal.id && id !== "preview" && id !== DEMO_EPC_PROPOSAL.id
    );
    const next: Record<string, EpcProposal> = {};
    if (preview) next.preview = preview;
    for (const id of others.slice(-(MAX_CACHED - 1))) next[id] = map[id];
    next[proposal.id] = proposal;
    if (safeSet(KEY, JSON.stringify(next), { reclaim: false })) return;
    safeRemove(KEY);
    safeSet(KEY, JSON.stringify({ [proposal.id]: proposal }), { reclaim: false });
  } catch {
    /* la copia local es opcional */
  }
}

export function getProposal(id: string): EpcProposal | null {
  if (id === DEMO_EPC_PROPOSAL.id) return DEMO_EPC_PROPOSAL;
  return readMap()[id] ?? null;
}

export function listProposals(): EpcProposal[] {
  return Object.values(readMap()).sort((a, b) =>
    String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
  );
}

export async function loadProposalRemote(id: string): Promise<EpcProposal | null> {
  if (id === "preview") return getProposal(id);
  try {
    const res = await fetch(`/api/propuestas/${id}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { proposal?: EpcProposal };
      if (data.proposal) {
        try {
          saveProposal(data.proposal);
        } catch {
          /* quota */
        }
        return data.proposal;
      }
    }
  } catch {
    /* red */
  }
  return getProposal(id);
}
