"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CommercialContract } from "@/components/deliverables/CommercialContract";
import { ParticularTermsEditor } from "@/components/deliverables/ParticularTermsEditor";
import { CommissioningCert } from "@/components/deliverables/CommissioningCert";
import { FirstBillGuide } from "@/components/deliverables/FirstBillGuide";
import { QuoteExplainer } from "@/components/deliverables/QuoteExplainer";
import { UserManual } from "@/components/deliverables/UserManual";
import { useProposalDoc } from "@/components/deliverables/useProposalDoc";
import { MissingProposal } from "@/components/proposal/MissingProposal";
import {
  cleanContractEdits,
  contractEditCount,
  loadContractQuoteId,
  loadLocalContractEdits,
  rememberContractQuote,
  saveLocalContractEdits,
  type ContractEdits,
} from "@/lib/contract-edits";
import { cleanParticularTerms } from "@/lib/particular-terms";
import { contractReleased } from "@/lib/proposal-bonuses";
import { saveProposal } from "@/lib/proposal-store";
import {
  absorbRemoteQuotes,
  getSavedQuote,
  loadSavedQuotes,
  type SavedQuote,
} from "@/lib/saved-quotes";
import type { EpcProposal, ParticularTerm } from "@/types/proposal";

const DOCS = {
  explicacion: QuoteExplainer,
  manual: UserManual,
  "primera-factura": FirstBillGuide,
  certificado: CommissioningCert,
  contrato: CommercialContract,
} as const;

type DocKey = keyof typeof DOCS;

export default function ProposalDocumentPage() {
  const params = useParams<{ id: string; doc: string }>();
  const proposal = useProposalDoc(params.id);
  const doc = params.doc as DocKey;
  const View = DOCS[doc];
  const preview = params.id === "preview";

  if (!View) return <MissingProposal />;
  if (proposal === undefined) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4efe4] text-sm text-[#6d7c74]">
        Preparando documento Genera Solutions SAS…
      </div>
    );
  }
  if (!proposal) return <MissingProposal />;
  if (doc === "contrato" && !preview && !contractReleased(proposal.toggles)) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4efe4] px-6 text-center text-sm text-[#4d5c55]">
        El contrato de esta cotización aún no está liberado. En el cotizador,
        pulse Liberar contrato para que el cliente lo vea.
      </div>
    );
  }
  if (doc === "contrato") {
    return <ContractWithTerms initial={proposal} preview={preview} />;
  }
  return <View proposal={proposal} />;
}

function ContractWithTerms({
  initial,
  preview,
}: {
  initial: EpcProposal;
  preview: boolean;
}) {
  const [proposal, setProposal] = useState(initial);
  const [terms, setTerms] = useState<ParticularTerm[]>(
    initial.particularTerms ?? []
  );
  const [edits, setEdits] = useState<ContractEdits>(
    () =>
      cleanContractEdits(initial.contractEdits) ??
      (preview ? loadLocalContractEdits(initial.quoteId || loadContractQuoteId()) : {})
  );
  const [operator, setOperator] = useState(false);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [saving, setSaving] = useState(false);
  const dirty = useRef(false);
  const latest = useRef({ proposal: initial, terms: initial.particularTerms ?? [], edits });
  latest.current = { proposal, terms, edits };

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => setOperator(res.ok))
      .catch(() => setOperator(false))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!operator) return;
    let cancelled = false;
    void findQuoteForContract(initial, preview).then((quote) => {
      if (cancelled || !quote) return;
      rememberContractQuote(quote.id);
      if (dirty.current) return;
      const nextEdits =
        cleanContractEdits(quote.contractEdits) ??
        cleanContractEdits(initial.contractEdits) ??
        loadLocalContractEdits(quote.id);
      const nextTerms = quote.particularTerms ?? initial.particularTerms ?? [];
      setEdits(nextEdits);
      setTerms(nextTerms);
      setProposal((current) => ({
        ...current,
        quoteId: quote.id,
        particularTerms: cleanParticularTerms(nextTerms),
        contractEdits: cleanContractEdits(nextEdits),
      }));
      saveLocalContractEdits(nextEdits, quote.id);
    });
    return () => {
      cancelled = true;
    };
  }, [operator, preview, initial]);

  function markLocal(nextProposal: EpcProposal) {
    dirty.current = true;
    setSaveState("Cambios sin guardar");
    saveLocalContractEdits(nextProposal.contractEdits, nextProposal.quoteId || loadContractQuoteId());
    if (preview) saveProposal({ ...nextProposal, id: "preview" });
  }

  function onTerms(next: ParticularTerm[]) {
    setTerms(next);
    setProposal((current) => {
      const updated = {
        ...current,
        particularTerms: cleanParticularTerms(next),
        contractEdits: cleanContractEdits(edits),
      };
      markLocal(updated);
      return updated;
    });
  }

  function onEdits(next: ContractEdits) {
    setEdits(next);
    setProposal((current) => {
      const updated = {
        ...current,
        particularTerms: cleanParticularTerms(terms),
        contractEdits: cleanContractEdits(next),
      };
      markLocal(updated);
      return updated;
    });
  }

  async function saveContract() {
    const current = latest.current;
    const nextProposal: EpcProposal = {
      ...current.proposal,
      particularTerms: cleanParticularTerms(current.terms),
      contractEdits: cleanContractEdits(current.edits),
    };
    setSaving(true);
    setSaveState("Guardando…");
    saveLocalContractEdits(nextProposal.contractEdits, nextProposal.quoteId || loadContractQuoteId());
    if (preview) saveProposal({ ...nextProposal, id: "preview" });
    const saved = await persistQuoteContract(nextProposal, preview);
    setSaving(false);
    if (!saved) {
      setSaveState("No se pudo guardar. Revise la conexión e inténtelo de nuevo.");
      return;
    }
    dirty.current = false;
    rememberContractQuote(saved.id);
    setProposal((row) => ({ ...row, quoteId: saved.id }));
    setSaveState("Contrato guardado en esta cotización.");
  }

  if (preview && !ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4efe4] text-sm text-[#6d7c74]">
        Preparando contrato…
      </div>
    );
  }
  if (preview && !operator) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#f4efe4] px-6 text-center text-sm text-[#4d5c55]">
        Esta revisión del contrato es solo para el equipo. Entre al sistema y
        ábrala desde el cotizador.
      </div>
    );
  }

  const count = contractEditCount(edits);

  return (
    <CommercialContract
      proposal={{ ...proposal, particularTerms: cleanParticularTerms(terms), contractEdits: cleanContractEdits(edits) }}
      editing={operator ? editing : false}
      edits={edits}
      onEdits={operator ? onEdits : undefined}
      tools={
        operator ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[#d4b46a]/60 bg-[#fff8e8] px-4 py-3 text-sm leading-6 text-[#4d5c55]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#12241c]">Revisión del contrato</p>
                  <p className="mt-1">
                    Puede reescribir un párrafo, quitar un ítem o agregar texto en
                    cada artículo. Lo que quite o agregue queda en esta cotización y
                    entra en el próximo enlace. El enlace que ya envió no cambia.
                  </p>
                  <p className="mt-1 text-xs text-[#6d7c74]">
                    {count
                      ? `${count} ajuste${count === 1 ? "" : "s"} en este contrato.`
                      : "Todavía no hay ajustes: el contrato sale con el texto estándar."}
                    {saveState ? ` ${saveState}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={`rounded-xl px-3 py-2 text-sm font-medium ${
                      editing
                        ? "bg-[#0f2a1f] text-white"
                        : "border border-[#d4b46a] bg-white text-[#8a6b2a]"
                    }`}
                    onClick={() => setEditing((v) => !v)}
                  >
                    {editing ? "Ver como el cliente" : "Editar contrato"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    className="rounded-xl bg-[#0f2a1f] px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
                    onClick={() => void saveContract()}
                  >
                    {saving ? "Guardando…" : "Guardar contrato"}
                  </button>
                  {count ? (
                    <button
                      type="button"
                      className="rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-sm font-medium text-[#9b2c2c]"
                      onClick={() => {
                        if (confirm("¿Quitar todos los ajustes y volver al contrato estándar?")) onEdits({});
                      }}
                    >
                      Volver al estándar
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
            <ParticularTermsEditor terms={terms} onChange={onTerms} />
          </div>
        ) : null
      }
    />
  );
}

async function loadQuoteById(id: string): Promise<SavedQuote | null> {
  if (!id) return null;
  try {
    const res = await fetch(`/api/archivo?quote=${encodeURIComponent(id)}`, { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as { quote?: SavedQuote | null };
      if (data.quote?.id) {
        absorbRemoteQuotes([data.quote]);
        return data.quote;
      }
    }
  } catch {
    /* se usa la copia local */
  }
  return getSavedQuote(id) ?? null;
}

async function findQuoteForContract(
  proposal: EpcProposal,
  preview: boolean
): Promise<SavedQuote | null> {
  const remembered = loadContractQuoteId();
  const ids = [proposal.quoteId, remembered].filter((id): id is string => Boolean(id));
  for (const id of ids) {
    const quote = await loadQuoteById(id);
    if (quote) return quote;
  }
  const local = loadSavedQuotes().find(
    (row) =>
      row.id === proposal.quoteId ||
      row.id === remembered ||
      (!preview && row.commercialProposalId === proposal.id)
  );
  if (local) return local;
  if (preview) return remembered ? getSavedQuote(remembered) ?? null : null;
  try {
    const res = await fetch("/api/archivo?only=quotes", { cache: "no-store" });
    if (!res.ok) return null;
    const data = (await res.json()) as { quotes?: SavedQuote[] };
    const quotes = Array.isArray(data.quotes) ? data.quotes : [];
    absorbRemoteQuotes(quotes);
    return (
      quotes.find((row) => row.id === proposal.quoteId || row.commercialProposalId === proposal.id) ??
      null
    );
  } catch {
    return null;
  }
}

async function persistQuoteContract(
  proposal: EpcProposal,
  preview: boolean
): Promise<SavedQuote | null> {
  const quote = await findQuoteForContract(proposal, preview);
  if (!quote) return null;
  saveLocalContractEdits(proposal.contractEdits, quote.id);
  try {
    const res = await fetch("/api/archivo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        quoteTerms: {
          id: quote.id,
          particularTerms: proposal.particularTerms ?? [],
          contractEdits: proposal.contractEdits ?? {},
        },
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { quote?: SavedQuote | null };
    if (data.quote?.id) absorbRemoteQuotes([data.quote]);
    return data.quote ?? quote;
  } catch {
    return null;
  }
}
