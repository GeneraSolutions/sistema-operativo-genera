"use client";

import { useEffect } from "react";
import { isStaleDeployError, reloadForNewVersion } from "@/lib/chunk-error";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[global error]", error);
    if (isStaleDeployError(error)) reloadForNewVersion();
  }, [error]);

  return (
    <html lang="es">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          padding: 24,
          textAlign: "center",
          background: "#f4efe4",
          color: "#12241c",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <p style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>
          {isStaleDeployError(error)
            ? "Actualizando a la versión nueva…"
            : "Algo salió mal"}
        </p>
        <p style={{ maxWidth: 420, fontSize: 14, margin: 0, color: "#4d5c55" }}>
          Tu cotización en curso se guarda sola como borrador y reaparece al recargar.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            border: 0,
            borderRadius: 12,
            padding: "10px 18px",
            background: "#12241c",
            color: "#fff",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Recargar página
        </button>
      </body>
    </html>
  );
}
