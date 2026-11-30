"use client";

import { useEffect } from "react";
import { isStaleDeployError, reloadForNewVersion } from "@/lib/chunk-error";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const stale = isStaleDeployError(error);

  useEffect(() => {
    console.error("[app error]", error);
    // Una versión nueva se publicó con la pantalla abierta: se recarga sola.
    if (stale) reloadForNewVersion();
  }, [error, stale]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f4efe4] px-6 text-center text-[#12241c]">
      <p className="text-lg font-semibold">
        {stale ? "Actualizando a la versión nueva…" : "Algo salió mal en esta pantalla"}
      </p>
      <p className="max-w-md text-sm text-[#4d5c55]">
        {stale
          ? "Si no se recarga sola, pulsa el botón. Tu cotización en curso se recupera automáticamente."
          : "Tu trabajo no se perdió: las cotizaciones en curso se guardan solas como borrador y reaparecen al volver."}
      </p>
      {!stale && error.message ? (
        <p className="max-w-lg break-words rounded-xl bg-white/70 px-3 py-2 font-mono text-xs text-[#7c2d12]">
          {error.message}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-center gap-2">
        {!stale ? (
          <button
            type="button"
            onClick={reset}
            className="rounded-xl bg-[#12241c] px-4 py-2.5 text-sm font-semibold text-white"
          >
            Reintentar
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-xl border border-[#12241c]/25 bg-white px-4 py-2.5 text-sm font-semibold"
        >
          Recargar página
        </button>
        <a
          href="/inicio"
          className="rounded-xl border border-[#12241c]/25 bg-white px-4 py-2.5 text-sm font-semibold"
        >
          Ir al inicio
        </a>
      </div>
    </div>
  );
}
