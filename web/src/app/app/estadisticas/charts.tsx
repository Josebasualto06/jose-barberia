"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatCLP } from "@/lib/money";

// Variables de globals.css, con valores propios para modo oscuro y modo día, validados con el script
// de la guía de visualización sobre la tarjeta de cada modo. El oro de la marca (#c9a96a) es muy claro y
// grisáceo para barras: la serie usa un dorado más saturado.
const TOKENS = {
  series: "var(--chart-1)",
  /** Tono apagado del mismo dorado (~2:1 sobre la tarjeta): barra en curso, no comparable aún. */
  seriesPartial: "var(--chart-partial)",
  grid: "var(--linea)",
  axis: "var(--chart-axis)",
  muted: "var(--arena)",
  ink: "var(--marfil)",
  cursor: "var(--chart-cursor)",
  /** Segunda serie categórica (validada junto al dorado: ΔE daltonismo ≥ 26 en ambos modos). */
  series2: "var(--chart-2)",
  surface: "var(--carbon)",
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

type StackedProps = {
  data: { label: string; base: number; top: number }[];
  baseLabel: string;
  topLabel: string;
  ariaLabel: string;
};

type StackedTooltipProps = { active?: boolean; payload?: ReadonlyArray<{ value?: unknown; name?: unknown }>; label?: unknown };

function StackedTooltip({ active, payload, label }: StackedTooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border bg-popover px-2.5 py-1.5 text-xs shadow-sm">
      <p className="text-muted-foreground">{String(label)}</p>
      {payload.map((item) => (
        <p key={String(item.name)} className="tabular-nums text-foreground">
          {String(item.name)}: <span className="font-medium">{Number(item.value)}</span>
        </p>
      ))}
    </div>
  );
}

/** Dos series apiladas (base abajo, top arriba) con separación de 2px en el color del fondo y leyenda. */
export function StackedColumns({ data, baseLabel, topLabel, ariaLabel }: StackedProps) {
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex gap-4 text-xs text-muted-foreground" aria-label="Leyenda">
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm" style={{ background: TOKENS.series }} aria-hidden />
          {baseLabel}
        </li>
        <li className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-sm" style={{ background: TOKENS.series2 }} aria-hidden />
          {topLabel}
        </li>
      </ul>
      <div role="img" aria-label={ariaLabel} className="h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={TOKENS.grid} strokeWidth={1} />
            <XAxis dataKey="label" tick={axisTick} tickLine={false} axisLine={{ stroke: TOKENS.axis }} />
            <YAxis tick={axisTick} tickLine={false} axisLine={false} width={32} allowDecimals={false} />
            <Tooltip cursor={{ fill: TOKENS.cursor }} content={(props) => <StackedTooltip {...props} />} />
            <Bar dataKey="base" name={baseLabel} stackId="clientes" fill={TOKENS.series} stroke={TOKENS.surface} strokeWidth={2} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="top" name={topLabel} stackId="clientes" fill={TOKENS.series2} stroke={TOKENS.surface} strokeWidth={2} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
