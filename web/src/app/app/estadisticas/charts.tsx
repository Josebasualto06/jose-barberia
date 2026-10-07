"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatCLP } from "@/lib/money";

// Tokens validados con el script de la guía de visualización (fondo blanco de las tarjetas).
const TOKENS = {
  series: "#2a78d6",
  /** Tono claro del mismo azul (validado): barra en curso, no comparable aún. */
  seriesPartial: "#86b6ef",
  grid: "#e1e0d9",
  axis: "#c3c2b7",
  muted: "#898781",
  ink: "#0b0b0b",
  cursor: "rgba(11, 11, 11, 0.04)",
};

export type ValueFormat = "clp" | "count";

const formatValue = (value: number, format: ValueFormat) =>
  format === "clp" ? formatCLP(value) : new Intl.NumberFormat("es-CL").format(value);

/** Eje compacto: $1,2 M · $120 mil · 45 */
function formatAxis(value: number, format: ValueFormat): string {
  if (format === "count") return new Intl.NumberFormat("es-CL").format(value);
  if (value >= 1_000_000) return `$${(value / 1_000_000).toLocaleString("es-CL", { maximumFractionDigits: 1 })} M`;
  if (value >= 1_000) return `$${Math.round(value / 1_000)} mil`;
  return `$${value}`;
}

type TooltipProps = { active?: boolean; payload?: ReadonlyArray<{ value?: unknown }>; label?: unknown };

function ChartTooltip({ active, payload, label, format }: TooltipProps & { format: ValueFormat }) {
  const value = Number(payload?.[0]?.value);
  if (!active || !Number.isFinite(value)) return null;
  return (
    <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
      <p className="text-muted-foreground">{String(label)}</p>
      <p className="font-medium tabular-nums text-foreground">{formatValue(value, format)}</p>
    </div>
  );
}

const axisTick = { fill: TOKENS.muted, fontSize: 12 };

type ColumnChartProps = {
  data: { label: string; value: number; partial?: boolean }[];
  format: ValueFormat;
  ariaLabel: string;
  /** Valor sobre cada columna: solo cuando son pocas (no ensuciar con 30 números). */
  showValues?: boolean;
};

export function ColumnChart({ data, format, ariaLabel, showValues = false }: ColumnChartProps) {
  return (
    <div role="img" aria-label={ariaLabel} className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: showValues ? 20 : 12, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={TOKENS.grid} strokeWidth={1} />
          <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: TOKENS.axis }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            width={format === "clp" ? 80 : 32}
            tickFormatter={(value: number) => formatAxis(value, format)}
            allowDecimals={false}
          />
          <Tooltip cursor={{ fill: TOKENS.cursor }} content={(props) => <ChartTooltip {...props} format={format} />} />
          <Bar dataKey="value" fill={TOKENS.series} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
            {data.map((entry, index) => (
              <Cell key={index} fill={entry.partial ? TOKENS.seriesPartial : TOKENS.series} />
            ))}
            {showValues && (
              <LabelList
                dataKey="value"
                position="top"
                fill={TOKENS.ink}
                fontSize={12}
                formatter={(value: unknown) => (Number(value) > 0 ? formatAxis(Number(value), format) : "")}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

type HorizontalBarsProps = { data: { label: string; value: number }[]; format: ValueFormat; ariaLabel: string };

/** Barras horizontales: los nombres largos (servicios) se leen sin rotar texto. Valor en la punta. */
export function HorizontalBars({ data, format, ariaLabel }: HorizontalBarsProps) {
  return (
    <div role="img" aria-label={ariaLabel} className="w-full" style={{ height: Math.max(80, data.length * 40 + 16) }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 72, bottom: 4, left: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="label" tick={{ ...axisTick, fill: TOKENS.ink }} tickLine={false} axisLine={false} width={112} />
          <Tooltip cursor={{ fill: TOKENS.cursor }} content={(props) => <ChartTooltip {...props} format={format} />} />
          <Bar dataKey="value" fill={TOKENS.series} radius={[0, 4, 4, 0]} maxBarSize={24} isAnimationActive={false}>
            <LabelList dataKey="value" position="right" fill={TOKENS.ink} fontSize={12} formatter={(value: unknown) => formatAxis(Number(value), format)} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
