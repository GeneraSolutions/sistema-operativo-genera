"use client";

import { createContext, useContext, type ReactNode } from "react";
import { DocH2 } from "@/components/deliverables/DeliverableShell";
import {
  addRow,
  hideKey,
  isHidden,
  plainText,
  removeRow,
  resetText,
  setRow,
  setText,
  showKey,
  textOf,
  type ContractEdits,
} from "@/lib/contract-edits";

interface EditingState {
  edits: ContractEdits;
  editing: boolean;
  update: (next: ContractEdits) => void;
}

const Ctx = createContext<EditingState>({ edits: {}, editing: false, update: () => undefined });

export function ContractEditingProvider({
  value,
  children,
}: {
  value: EditingState;
  children: ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const smallBtn =
  "rounded-lg border border-[#d8d2c4] bg-white px-2 py-1 text-[11px] font-semibold text-[#4d5c55] hover:bg-[#f7f4ee]";
const area =
  "w-full rounded-xl border border-[#d4b46a]/70 bg-[#fffdf7] px-3 py-2 text-sm leading-6 text-[#12241c]";

function RemovedNote({ label, onRestore }: { label: string; onRestore: () => void }) {
  return (
    <p className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[#d8d2c4] px-3 py-1.5 text-xs text-[#6d7c74] print:hidden">
      Quitado de este contrato: {label}
      <button type="button" className="font-semibold text-[#1f6b45] underline" onClick={onRestore}>
        Restaurar
      </button>
    </p>
  );
}

/** Párrafos agregados por el usuario después de una parte. */
function AddedRows({
  k,
  asItems,
  placeholder,
}: {
  k: string;
  asItems?: boolean;
  placeholder: string;
}) {
  const { edits, editing, update } = useContext(Ctx);
  const rows = edits.added?.[k] ?? [];
  const visible = rows.map((row, i) => ({ row, i })).filter(({ row }) => editing || row.trim());
  if (!visible.length) return null;
  const body = visible.map(({ row, i }) =>
    editing ? (
      <div key={i} className={`flex items-start gap-2 print:hidden ${asItems ? "" : "mt-2"}`}>
        <textarea
          className={area}
          rows={2}
          value={row}
          placeholder={placeholder}
          onChange={(e) => update(setRow(edits, k, i, e.target.value))}
        />
        <button
          type="button"
          className="mt-1 text-xs font-semibold text-[#9b2c2c]"
          onClick={() => update(removeRow(edits, k, i))}
        >
          Quitar
        </button>
      </div>
    ) : null
  );
  if (editing && asItems) {
    return (
      <>
        {visible.map(({ row, i }) => (
          <li key={`add-${i}`} className="list-none print:hidden">
            <div className="flex items-start gap-2">
              <textarea
                className={area}
                rows={2}
                value={row}
                placeholder={placeholder}
                onChange={(e) => update(setRow(edits, k, i, e.target.value))}
              />
              <button
                type="button"
                className="mt-1 text-xs font-semibold text-[#9b2c2c]"
                onClick={() => update(removeRow(edits, k, i))}
              >
                Quitar
              </button>
            </div>
          </li>
        ))}
      </>
    );
  }
  if (editing) return <div>{body}</div>;
  if (asItems) {
    return (
      <>
        {visible.map(({ row, i }) => (
          <li key={`add-${i}`} className="whitespace-pre-wrap">
            {row.trim()}
          </li>
        ))}
      </>
    );
  }
  return (
    <>
      {visible.map(({ row, i }) => (
        <p key={`add-${i}`} className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#4d5c55]">
          {row.trim()}
        </p>
      ))}
    </>
  );
}

/**
 * Párrafo del contrato. En revisión se puede reescribir, quitar o ampliar.
 * `k` identifica la parte dentro de esta cotización.
 */
export function Clause({
  k,
  children,
  className = "mt-2 text-sm leading-7 text-[#4d5c55]",
  label,
}: {
  k: string;
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const { edits, editing, update } = useContext(Ctx);
  const original = plainText(children).replace(/\s+/g, " ").trim();
  const custom = edits.text?.[k];
  const hidden = isHidden(edits, k);
  const name = label || `${original.slice(0, 60)}${original.length > 60 ? "…" : ""}`;

  if (hidden && !editing) return null;
  return (
    <>
      {hidden ? (
        <RemovedNote label={name} onRestore={() => update(showKey(edits, k))} />
      ) : editing && typeof custom === "string" ? (
        <div className="mt-2 print:hidden">
          <textarea
            className={area}
            rows={Math.min(12, Math.max(3, Math.ceil(custom.length / 90)))}
            value={custom}
            onChange={(e) => update(setText(edits, k, e.target.value))}
          />
          <div className="mt-1 flex flex-wrap gap-2">
            <button type="button" className={smallBtn} onClick={() => update(resetText(edits, k))}>
              Volver al texto original
            </button>
            <button type="button" className={smallBtn} onClick={() => update(hideKey(edits, k))}>
              Quitar párrafo
            </button>
          </div>
        </div>
      ) : (
        <>
          {typeof custom === "string" ? (
            <p className={`${className} whitespace-pre-wrap`}>{custom}</p>
          ) : (
            <div className={className}>{children}</div>
          )}
          {editing ? (
            <div className="mt-1 flex flex-wrap gap-2 print:hidden">
              <button
                type="button"
                className={smallBtn}
                onClick={() => update(setText(edits, k, typeof custom === "string" ? custom : original))}
              >
                Editar texto
              </button>
              <button type="button" className={smallBtn} onClick={() => update(hideKey(edits, k))}>
                Quitar párrafo
              </button>
            </div>
          ) : null}
        </>
      )}
      <AddedRows k={`${k}+`} placeholder="Párrafo adicional para este cliente." />
      {editing && !hidden ? (
        <button
          type="button"
          className={`${smallBtn} mt-1 print:hidden`}
          onClick={() => update(addRow(edits, `${k}+`))}
        >
          + Agregar párrafo
        </button>
      ) : null}
    </>
  );
}

/** Ítem de una lista del contrato. */
export function Item({ k, children }: { k: string; children: ReactNode }) {
  const { edits, editing, update } = useContext(Ctx);
  const hidden = isHidden(edits, k);
  const custom = edits.text?.[k];
  const original = plainText(children).replace(/\s+/g, " ").trim();
  if (hidden && !editing) return null;
  if (hidden) {
    return (
      <li className="list-none print:hidden">
        <RemovedNote label={original.slice(0, 70)} onRestore={() => update(showKey(edits, k))} />
      </li>
    );
  }
  return (
    <li>
      {editing && typeof custom === "string" ? (
        <span className="print:hidden">
          <textarea
            className={area}
            rows={2}
            value={custom}
            onChange={(e) => update(setText(edits, k, e.target.value))}
          />
        </span>
      ) : typeof custom === "string" ? (
        <span className="whitespace-pre-wrap">{custom}</span>
      ) : (
        children
      )}
      {editing ? (
        <span className="ml-2 inline-flex gap-2 align-middle print:hidden">
          {typeof custom === "string" ? (
            <button type="button" className={smallBtn} onClick={() => update(resetText(edits, k))}>
              Original
            </button>
          ) : (
            <button type="button" className={smallBtn} onClick={() => update(setText(edits, k, original))}>
              Editar
            </button>
          )}
          <button
            type="button"
            className="text-xs font-semibold text-[#9b2c2c]"
            onClick={() => update(hideKey(edits, k))}
          >
            Quitar
          </button>
        </span>
      ) : null}
    </li>
  );
}

/** Lista del contrato con ítems que se pueden quitar y otros que se pueden agregar. */
export function ItemList({
  k,
  as = "ul",
  className,
  children,
}: {
  k: string;
  as?: "ul" | "ol";
  className: string;
  children: ReactNode;
}) {
  const { edits, editing, update } = useContext(Ctx);
  const Tag = as;
  return (
    <>
      <Tag className={className}>
        {children}
        <AddedRows k={k} asItems placeholder="Ítem adicional para este cliente." />
      </Tag>
      {editing ? (
        <button
          type="button"
          className={`${smallBtn} mt-2 print:hidden`}
          onClick={() => update(addRow(edits, k))}
        >
          + Agregar ítem
        </button>
      ) : null}
    </>
  );
}

/** Artículo del contrato. Se puede quitar completo y admite párrafos al final. */
export function Article({
  k,
  title,
  children,
}: {
  k: string;
  title: ReactNode;
  children: ReactNode;
}) {
  const { edits, editing, update } = useContext(Ctx);
  const hidden = isHidden(edits, k);
  const name = plainText(title);
  if (hidden && !editing) return null;
  if (hidden) {
    return (
      <section>
        <RemovedNote label={name} onRestore={() => update(showKey(edits, k))} />
      </section>
    );
  }
  return (
    <section className={editing ? "rounded-2xl border border-dashed border-[#d4b46a]/60 p-3" : ""}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <DocH2>{title}</DocH2>
        {editing ? (
          <button
            type="button"
            className="text-xs font-semibold text-[#9b2c2c] print:hidden"
            onClick={() => update(hideKey(edits, k))}
          >
            Quitar artículo
          </button>
        ) : null}
      </div>
      {children}
      <AddedRows k={`${k}+fin`} placeholder="Párrafo adicional al final del artículo." />
      {editing ? (
        <button
          type="button"
          className={`${smallBtn} mt-2 print:hidden`}
          onClick={() => update(addRow(edits, `${k}+fin`))}
        >
          + Agregar párrafo al artículo
        </button>
      ) : null}
    </section>
  );
}

export function useContractText(k: string, fallback: string) {
  const { edits } = useContext(Ctx);
  return textOf(edits, k, fallback);
}
