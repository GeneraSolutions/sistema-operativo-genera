"use client";

import { Component, type ErrorInfo, type ReactNode } from "react";
import { isStaleDeployError, reloadForNewVersion } from "@/lib/chunk-error";

type Props = { label?: string; children: ReactNode };
type State = { error: Error | null };

/**
 * Si una sección falla al dibujarse, el resto de la pantalla y los datos
 * escritos siguen intactos; solo esa sección muestra el aviso.
 */
export class FoldBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[FoldBoundary]", this.props.label, error, info.componentStack);
    if (isStaleDeployError(error)) reloadForNewVersion();
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const stale = isStaleDeployError(error);
    return (
      <div className="rounded-xl border border-[#c2410c]/40 bg-[#fff8f1] p-4 text-sm text-[#7c2d12]">
        <p className="font-semibold">
          {stale
            ? "Hay una versión nueva del sistema."
            : `No se pudo mostrar${this.props.label ? ` “${this.props.label}”` : " esta sección"}.`}
        </p>
        <p className="mt-1">
          {stale
            ? "Recarga la página para continuar; tu trabajo se recupera solo."
            : "Tu trabajo no se ha perdido; se guarda solo como borrador."}
        </p>
        {!stale ? (
          <p className="mt-1 break-words font-mono text-xs opacity-80">{error.message}</p>
        ) : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className="os-btn os-btn-primary"
            onClick={() => this.setState({ error: null })}
          >
            Reintentar
          </button>
          <button
            type="button"
            className="os-btn os-btn-ghost"
            onClick={() => window.location.reload()}
          >
            Recargar página
          </button>
        </div>
      </div>
    );
  }
}
