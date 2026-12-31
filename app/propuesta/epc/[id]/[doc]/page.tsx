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
  loadLocalContractEdits,
  saveLocalContractEdits,
  type ContractEdits,
} from "@/lib/contract-edits";
import { cleanParticularTerms } from "@/lib/particular-terms";
import { contractReleased } from "@/lib/proposal-bonuses";
import { saveProposal } from "@/lib/proposal-store";
import { absorbRemoteQuotes, loadSavedQuotes } from "@/lib/saved-quotes";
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
    () => cleanContractEdits(initial.contractEdits) ?? (preview ? loadLocalContractEdits() : {})
  );
  const [operator, setOperator] = useState(false);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => setOperator(res.ok))
      .catch(() => setOperator(false))
      .finally(() => setReady(true));
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, []);

  useEffect(() => {
    if (!preview || !operator) return;
    const quote = loadSavedQuotes().find((row) => row.commercialProposalId === initial.id);
    const local = loadLocalContractEdits();
    const nextEdits = cleanContractEdits(quote?.contractEdits) ?? local;
    if (Object.keys(nextEdits).length) setEdits(nextEdits);
  }, [preview, operator, initial.id]);

  function persist(nextProposal: EpcProposal) {
    if (preview) {
      saveProposal({ ...nextProposal, id: "preview" });
      saveLocalContractEdits(nextProposal.contractEdits);
      return;
    }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void persistQuoteContract(nextProposal);
    }, 400);
  }

  function onTerms(next: ParticularTerm[]) {
    setTerms(next);
    setProposal((current) => {
      const updated = {
        ...current,
        particularTerms: cleanParticularTerms(next),
        contractEdits: cleanContractEdits(edits),
      };
      persist(updated);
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
      persist(updated);
      return updated;
    });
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

async function persistQuoteContract(proposal: EpcProposal) {
  const quote = loadSavedQuotes().find(
    (row) => row.commercialProposalId === proposal.id
  );
  if (!quote) return;
  saveLocalContractEdits(proposal.contractEdits);
  void fetch("/api/archivo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quoteTerms: {
        id: quote.id,
        particularTerms: proposal.particularTerms ?? [],
        contractEdits: proposal.contractEdits ?? {},
      },
    }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.quote) absorbRemoteQuotes([data.quote]);
    })
    .catch(() => undefined);
}
