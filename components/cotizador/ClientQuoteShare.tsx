"use client";

import { useEffect, useState } from "react";

/** Enlace público de una cotización ya publicada. El cliente lo abre sin cuenta. */
export function ClientQuoteShare({ proposalId }: { proposalId: string }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setUrl(`${window.location.origin}/propuesta/epc/${proposalId}`);
    setCopied(false);
  }, [proposalId]);

  if (!url) return null;

  const message = `Le comparto la cotización de Genera Solutions SAS: ${url}`;

  return (
    <div className="mt-3 rounded-xl border border-[#d7e4dc] bg-[#f7fbf8] p-3">
      <p className="text-sm font-semibold">Enlace para el cliente</p>
      <p className="mt-1 text-xs leading-5 text-[#4d5c55]">
        Quien lo abra ve esta cotización, sin entrar al sistema. Este enlace
        queda fijo: guardar cambios o una cotización nueva no lo modifica.
        Para que el cliente vea otra versión, genere el enlace otra vez y
        envíe ese.
      </p>
      <input
        readOnly
        className="mt-2 w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2 text-sm"
        value={url}
        aria-label="Enlace de la cotización"
        onFocus={(event) => event.currentTarget.select()}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-xl bg-[#0f3d2e] px-3 py-2 text-sm font-semibold text-white"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2500);
            });
          }}
        >
          {copied ? "Enlace copiado" : "Copiar enlace"}
        </button>
        <a
          className="rounded-xl border border-[#0f3d2e] px-3 py-2 text-sm font-semibold text-[#0f3d2e]"
          href={`https://wa.me/?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noreferrer"
        >
          Enviar por WhatsApp
        </a>
        <a
          className="rounded-xl border border-[#d8d2c4] px-3 py-2 text-sm font-semibold"
          href={url}
          target="_blank"
          rel="noreferrer"
        >
          Ver como el cliente
        </a>
      </div>
    </div>
  );
}
