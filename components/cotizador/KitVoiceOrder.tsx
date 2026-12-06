"use client";

import { Mic, Square } from "lucide-react";
import { useRef, useState } from "react";
import { parseKitVoice, type KitVoiceResult } from "@/lib/kit-voice";
import type { InventoryItem } from "@/types/inventory";

interface Dictation {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechResult) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechResult {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}

function speak(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = "es-CO";
  window.speechSynthesis.speak(utter);
}

export function KitVoiceOrder({
  inventory,
  kwp,
  sizeLabel,
  onApply,
}: {
  inventory: InventoryItem[];
  kwp: number;
  sizeLabel: string;
  onApply: (result: KitVoiceResult) => void;
}) {
  const [heard, setHeard] = useState("");
  const heardRef = useRef("");
  const [hearing, setHearing] = useState(false);
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<string[]>([]);
  const [miss, setMiss] = useState("");
  const keep = useRef(false);
  const recRef = useRef<Dictation | null>(null);

  function apply(text: string) {
    const clean = text.trim();
    if (!clean) {
      setMiss("Diga o escriba lo que necesita. Por ejemplo: 5 paneles de 650 y los equipos básicos.");
      return;
    }
    const result = parseKitVoice(clean, inventory, { kwp, sizeLabel });
    if (!result.hits.length && !result.commercial.length) {
      setLines(result.lines);
      setMiss(result.lines.join(" ") || "No encontré equipos en esa frase.");
      speak(result.missed.length ? result.lines.slice(-2).join(". ") : "No encontré equipos en esa frase.");
      return;
    }
    onApply(result);
    setLines(result.lines);
    setMiss("");
    setNote(
      result.missed.length
        ? "Agregué lo que sí entendí. Lo demás quedó abajo para que lo repita."
        : "Quedó agregado. Revise la lista: es lo que entendí de cada cosa."
    );
    const spoken = result.lines.slice(0, 8).join(". ");
    speak(spoken);
  }

  function stop() {
    keep.current = false;
    recRef.current?.stop();
    setHearing(false);
  }

  function listen() {
    if (hearing) {
      stop();
      if (heardRef.current.trim()) apply(heardRef.current);
      return;
    }
    const host = window as Window & {
      SpeechRecognition?: new () => Dictation;
      webkitSpeechRecognition?: new () => Dictation;
    };
    const Ctor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Ctor) {
      setMiss("Este navegador no dicta. Ábralo en Chrome o Edge, o escriba el pedido abajo.");
      return;
    }
    recRef.current?.stop();
    const rec = new Ctor();
    rec.lang = "es-CO";
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (event) => {
      let text = "";
      for (let index = 0; index < event.results.length; index += 1) {
        text += `${event.results[index][0]?.transcript || ""} `;
      }
      const next = text.replace(/\s+/g, " ").trim();
      heardRef.current = next;
      setHeard(next);
    };
    rec.onerror = (event) => {
      if (event.error === "not-allowed") {
        setMiss("El micrófono está bloqueado. Permítalo en el navegador y vuelva a pulsar.");
      } else if (event.error !== "aborted" && event.error !== "no-speech") {
        setMiss("No alcancé a oír. Acerque el micrófono y dígalo de nuevo.");
      }
      if (event.error === "not-allowed") {
        keep.current = false;
        setHearing(false);
      }
    };
    rec.onend = () => {
      if (!keep.current) {
        setHearing(false);
        return;
      }
      try {
        rec.start();
      } catch {
        keep.current = false;
        setHearing(false);
      }
    };
    recRef.current = rec;
    keep.current = true;
    setMiss("");
    setNote("");
    setHearing(true);
    try {
      rec.start();
    } catch {
      keep.current = false;
      setHearing(false);
      setMiss("El micrófono no arrancó. Cierre otra pestaña que lo esté usando.");
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-[#d7e4dc] bg-[#f7fbf8] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Pedir por voz</h3>
        <button
          type="button"
          className="rounded-xl border border-[#0f3d2e] px-3 py-2 text-sm font-semibold text-[#0f3d2e]"
          onClick={() => apply(sizeLabel ? `equipos básicos de ${sizeLabel}` : "equipos básicos")}
        >
          Equipos básicos
        </button>
      </div>
      <p className="mt-1 text-sm text-[#4d5c55]">
        Diga la cantidad de cada cosa. Puede incluir los equipos básicos del kit: paneles,
        inversor, batería, rieles, clamps, protecciones y cables.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${
            hearing ? "bg-[#9b2c2c]" : "bg-[#0f3d2e]"
          }`}
          onClick={listen}
        >
          {hearing ? <Square size={16} /> : <Mic size={16} />}
          {hearing ? "Listo, ya dije todo" : "Pedir por voz"}
        </button>
        {hearing ? <span className="text-sm text-[#1f6b45]">Escuchando… puede seguir hablando.</span> : null}
      </div>
      <label className="mt-3 block text-sm font-medium">
        Lo que entendí
        <textarea
          className="mt-1 min-h-[88px] w-full rounded-xl border border-[#d8d2c4] bg-white px-3 py-2.5"
          value={heard}
          placeholder="5 paneles de 650, un inversor Deye de 5 kW, una batería Pytes y los equipos básicos"
          onChange={(event) => {
            heardRef.current = event.target.value;
            setHeard(event.target.value);
          }}
        />
      </label>
      <button
        type="button"
        className="mt-2 rounded-xl border border-[#0f3d2e] px-4 py-2.5 text-sm font-semibold text-[#0f3d2e]"
        onClick={() => apply(heard)}
      >
        Agregar al kit
      </button>
      {note ? <p className="mt-3 text-sm text-[#1f6b45]">{note}</p> : null}
      {miss ? <p className="mt-3 text-sm text-[#9b2c2c]">{miss}</p> : null}
      {lines.length ? (
        <ul className="mt-3 space-y-1 text-sm text-[#24312c]">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
