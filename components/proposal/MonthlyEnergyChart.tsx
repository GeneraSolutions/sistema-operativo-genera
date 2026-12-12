"use client";

import { useState } from "react";
import type { MonthlyEnergyPoint } from "@/types/proposal";

function niceMax(raw: number) {
  if (raw <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / exp;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * exp;
}

const chartInk = {
  paper: {
    grid: "#e7e0d4",
    gen: "#c4922a",
    cons: "#1f6b45",
    month: "#6d7c74",
    guide: "#c4bbaa",
    tip: "#fff",
    tipLine: "#e4ddd0",
    tipText: "#12241c",
    legend: "text-[#6d7c74]",
    genBar: "bg-[#c4922a]",
    consBar: "bg-[#1f6b45]",
  },
  deck: {
    grid: "#1e2d4a",
    gen: "#f5b942",
    cons: "#5eead4",
    month: "#8aa0c2",
    guide: "#8aa0c2",
    tip: "#0c1426",
    tipLine: "#1e2d4a",
    tipText: "#e8eef8",
    legend: "text-[#8aa0c2]",
    genBar: "bg-[#f5b942]",
    consBar: "bg-[#5eead4]",
  },
  signal: {
    grid: "#1e3d32",
    gen: "#d4b46a",
    cons: "#7ad0a4",
    month: "#8aa497",
    guide: "#3d5a4c",
    tip: "#0d1a14",
    tipLine: "#2a4638",
    tipText: "#e8f6ee",
    legend: "text-[#8aa497]",
    genBar: "bg-[#d4b46a]",
    consBar: "bg-[#7ad0a4]",
  },
} as const;

const kwh = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 });

export function MonthlyEnergyChart({
  data,
  tone = "paper",
}: {
  data: MonthlyEnergyPoint[];
  tone?: "paper" | "signal" | "deck";
}) {
  const ink = chartInk[tone];
  const [hover, setHover] = useState<number | null>(null);
  const width = 920;
  const height = 280;
  const pad = { l: 58, r: 16, t: 16, b: 36 };
  const innerW = width - pad.l - pad.r;
  const innerH = height - pad.t - pad.b;
  const points = data.map((d) => ({
    month: d.month,
    generationKWh: Math.max(0, d.generationKWh || 0),
    consumptionKWh: Math.max(0, d.consumptionKWh || 0),
  }));
  const max = niceMax(
    Math.max(
      1,
      ...points.flatMap((d) => [d.generationKWh, d.consumptionKWh])
    )
  );
  const x = (i: number) =>
    pad.l + (i / Math.max(points.length - 1, 1)) * innerW;
  const y = (v: number) => pad.t + innerH - (v / max) * innerH;
  const base = pad.t + innerH;
  const genPath = points
    .map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(d.generationKWh)}`)
    .join(" ");
  const areaPath = `${genPath} L ${x(points.length - 1)} ${base} L ${x(0)} ${base} Z`;
  const consPath = points
    .map((d, i) => `${i === 0 ? "M" : "L"} ${x(i)} ${y(d.consumptionKWh)}`)
    .join(" ");
  const ticks = [0, 0.5, 1].map((t) => Math.round(max * t));
  const active = hover != null ? points[hover] : null;
  const yearGen = points.reduce((sum, d) => sum + d.generationKWh, 0);
  const yearCons = points.reduce((sum, d) => sum + d.consumptionKWh, 0);
  const ratio = yearCons > 0 ? yearGen / yearCons : 0;
  const compare =
    yearCons <= 0
      ? ""
      : ratio >= 1
        ? ` · ${ratio.toLocaleString("es-CO", { maximumFractionDigits: 1 })} veces el consumo`
        : ` · cubre el ${Math.round(ratio * 100)}% del consumo`;

  return (
    <div className="w-full min-w-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full"
        role="img"
        aria-label="Generación solar y consumo del cliente, en la misma escala de kWh por mes"
        onMouseLeave={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={pad.l}
              x2={width - pad.r}
              y1={y(t)}
              y2={y(t)}
              stroke={ink.grid}
              strokeDasharray={t === 0 ? undefined : "3 6"}
            />
            <text x={8} y={y(t) + 4} fill={ink.month} fontSize="11">
              {kwh.format(t)}
            </text>
          </g>
        ))}
        <path d={areaPath} fill={`url(#genFill-${tone})`} />
        <path
          d={genPath}
          fill="none"
          stroke={ink.gen}
          strokeWidth="2.8"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path
          d={consPath}
          fill="none"
          stroke={ink.cons}
          strokeWidth="2.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {points.map((d, i) => (
          <g key={d.month}>
            <circle cx={x(i)} cy={y(d.generationKWh)} r="3.4" fill={ink.gen} />
            <circle cx={x(i)} cy={y(d.consumptionKWh)} r="3.4" fill={ink.cons} />
            <rect
              x={x(i) - innerW / points.length / 2}
              y={pad.t}
              width={innerW / Math.max(points.length, 1)}
              height={innerH}
              fill="transparent"
              onMouseEnter={() => setHover(i)}
            />
            <text
              x={x(i)}
              y={height - 10}
              textAnchor="middle"
              fill={ink.month}
              fontSize="11"
            >
              {d.month}
            </text>
          </g>
        ))}
        {hover != null && active ? (
          <g>
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={pad.t}
              y2={base}
              stroke={ink.guide}
              strokeDasharray="4 4"
            />
            <rect
              x={Math.min(x(hover) + 10, width - 210)}
              y={pad.t + 4}
              width={190}
              height={58}
              rx="8"
              fill={ink.tip}
              stroke={ink.tipLine}
            />
            <text
              x={Math.min(x(hover) + 20, width - 200)}
              y={pad.t + 24}
              fill={ink.tipText}
              fontSize="12"
              fontWeight="600"
            >
              {active.month}
            </text>
            <text
              x={Math.min(x(hover) + 20, width - 200)}
              y={pad.t + 40}
              fill={ink.gen}
              fontSize="11"
            >
              Generación {kwh.format(active.generationKWh)} kWh
            </text>
            <text
              x={Math.min(x(hover) + 20, width - 200)}
              y={pad.t + 54}
              fill={ink.cons}
              fontSize="11"
            >
              Consumo {kwh.format(active.consumptionKWh)} kWh
            </text>
          </g>
        ) : null}
        <defs>
          <linearGradient id={`genFill-${tone}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={ink.gen} stopOpacity="0.38" />
            <stop offset="100%" stopColor={ink.gen} stopOpacity="0.04" />
          </linearGradient>
        </defs>
      </svg>
      <div
        className={`mt-1 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-xs ${ink.legend}`}
      >
        <span className="inline-flex items-center gap-2">
          <i className={`h-0.5 w-6 ${ink.genBar}`} />
          Generación solar
        </span>
        <span className="inline-flex items-center gap-2">
          <i className={`h-0.5 w-6 ${ink.consBar}`} />
          Consumo del cliente
        </span>
        <span>
          Año: {kwh.format(yearGen)} kWh generados · {kwh.format(yearCons)} kWh
          de consumo
          {compare}
        </span>
      </div>
    </div>
  );
}
