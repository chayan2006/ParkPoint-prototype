"use client";

// Small hand-rolled SVG charts that follow the dataviz rules used in this app:
// 2px lines, <=24px columns with a 4px rounded data-end, 2px surface gaps
// between stacked segments, hairline solid grid, crosshair / per-mark
// tooltips (values lead, labels follow), keyboard focus with arrow keys, and
// a table view next to every chart (see ChartCard).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Series {
  key: string;
  label: string;
  color: string;
}

type Row = Record<string, number | string>;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Round up to a clean axis maximum: 1, 2, 2.5, 5 x 10^n. */
function niceCeil(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}

function arrowNav(e: React.KeyboardEvent, current: number | null, count: number, set: (i: number | null) => void) {
  if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    const base = current ?? (e.key === "ArrowRight" ? -1 : count);
    set(Math.max(0, Math.min(count - 1, base + (e.key === "ArrowRight" ? 1 : -1))));
  } else if (e.key === "Escape") set(null);
}

export function Legend({ items, kind }: { items: { label: string; color: string }[]; kind: "line" | "rect" }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" aria-label="Legend">
      {items.map((it) => (
        <li key={it.label} className="flex items-center gap-1.5">
          <span aria-hidden className={kind === "line" ? "h-0.5 w-4 rounded-full" : "size-3 rounded-[3px]"} style={{ background: it.color }} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

function Tooltip({ x, width, title, items }: { x: number; width: number; title: string; items: { label: string; color?: string; value: string }[] }) {
  const tipW = 176;
  const left = x + 14 + tipW > width ? Math.max(0, x - 14 - tipW) : x + 14;
  return (
    <div role="status" aria-live="polite" className="pointer-events-none absolute top-0 z-10 rounded-lg border bg-popover px-3 py-2 text-xs shadow-md" style={{ left, width: tipW }}>
      <p className="mb-1 font-semibold text-muted-foreground">{title}</p>
      <ul className="space-y-0.5">
        {items.map((it) => (
          <li key={it.label} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              {it.color && <span aria-hidden className="h-0.5 w-3 rounded-full" style={{ background: it.color }} />}
              {it.label}
            </span>
            <span className="text-sm font-bold text-foreground tabular-nums">{it.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ChartCard({ title, subtitle, legend, children, table, className }: { title: string; subtitle?: string; legend?: ReactNode; children: ReactNode; table?: ReactNode; className?: string }) {
  return (
    <section className={cn("viz-root flex flex-col gap-3 rounded-xl border bg-card px-4 py-4 shadow-card", className)}>
      <div>
        <h3 className="text-base font-bold">{title}</h3>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {legend}
      {children}
      {table && (
        <details className="text-sm">
          <summary className="flex min-h-10 cursor-pointer items-center font-semibold text-primary">Show table</summary>
          <div className="mt-2 max-h-72 overflow-auto rounded-lg border">{table}</div>
        </details>
      )}
    </section>
  );
}

export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-muted">
        <tr>
          {head.map((h, i) => (
            <th key={h} scope="col" className={cn("px-3 py-2 font-semibold", i > 0 && "text-right")}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, ri) => (
          <tr key={ri} className="border-t">
            {r.map((c, ci) => (
              <td key={ci} className={cn("px-3 py-1.5", ci > 0 && "text-right tabular-nums")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// ------------------------------------------------------------------ lines
export function LineChart({
  rows, xKey, series, height = 220, yMax = 100, yTicks = [0, 25, 50, 75, 100], format = (v: number) => `${v}%`, reference, ariaLabel,
}: {
  rows: Row[];
  xKey: string;
  series: Series[];
  height?: number;
  yMax?: number;
  yTicks?: number[];
  format?: (v: number) => string;
  reference?: { value: number; label: string };
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const m = { top: 26, right: 24, bottom: 28, left: 42 };
  const w = Math.max(10, width - m.left - m.right);
  const n = rows.length;
  const x = (i: number) => m.left + (n <= 1 ? 0 : (i / (n - 1)) * w);
  const y = (v: number) => m.top + height - (Math.max(0, Math.min(v, yMax)) / yMax) * height;
  const val = (r: Row, k: string) => Number(r[k] ?? 0);
  const step = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 46))));

  // Selective direct labels: each series' peak (end values converge, so labels there would collide).
  const peaks = series
    .map((s) => {
      let bi = 0;
      rows.forEach((r, i) => {
        if (val(r, s.key) > val(rows[bi], s.key)) bi = i;
      });
      return { s, i: bi, v: val(rows[bi], s.key), above: true };
    })
    .sort((a, b) => y(a.v) - y(b.v));
  for (let k = 1; k < peaks.length; k++) {
    const prev = peaks[k - 1];
    const cur = peaks[k];
    if (Math.abs(x(prev.i) - x(cur.i)) < 90 && Math.abs(y(prev.v) - y(cur.v)) < 18) cur.above = false;
  }

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left - m.left) / w) * (n - 1));
    setActive(Math.max(0, Math.min(n - 1, i)));
  }

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height + m.top + m.bottom}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((a) => a ?? n - 1)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => arrowNav(e, active, n, setActive)}
          className="block touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={m.left} x2={m.left + w} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {format(t)}
              </text>
            </g>
          ))}
          {reference && (
            <g>
              <line x1={m.left} x2={m.left + w} y1={y(reference.value)} y2={y(reference.value)} stroke="var(--viz-axis)" strokeWidth={1} shapeRendering="crispEdges" />
              <text x={m.left + w} y={y(reference.value) - 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {reference.label}
              </text>
            </g>
          )}
          {rows.map((r, i) =>
            i % step === 0 ? (
              <text key={i} x={x(i)} y={m.top + height + 18} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">
                {String(r[xKey])}
              </text>
            ) : null,
          )}
          {series.map((s) => (
            <path
              key={s.key}
              d={rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val(r, s.key)).toFixed(1)}`).join("")}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {active == null &&
            peaks.map((p) => (
              <g key={p.s.key}>
                <circle cx={x(p.i)} cy={y(p.v)} r={4} fill={p.s.color} stroke="var(--viz-surface)" strokeWidth={2} />
                <text x={x(p.i)} y={p.above ? y(p.v) - 10 : y(p.v) + 18} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
                  {p.s.label} {format(p.v)}
                </text>
              </g>
            ))}
          {active != null && (
            <g>
              <line x1={x(active)} x2={x(active)} y1={m.top} y2={m.top + height} stroke="var(--viz-axis)" strokeWidth={1} />
              {series.map((s) => (
                <circle key={s.key} cx={x(active)} cy={y(val(rows[active], s.key))} r={4} fill={s.color} stroke="var(--viz-surface)" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
      )}
      {active != null && rows[active] && (
        <Tooltip
          x={x(active)}
          width={width}
          title={String(rows[active][xKey])}
          items={series.map((s) => ({ label: s.label, color: s.color, value: format(val(rows[active], s.key)) }))}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ stacked columns
export function StackedColumns({
  rows, xKey, series, height = 200, ariaLabel, titleFor,
}: {
  rows: Row[];
  xKey: string;
  series: Series[];
  height?: number;
  ariaLabel: string;
  titleFor?: (r: Row) => string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [active, setActive] = useState<number | null>(null);
  const m = { top: 10, right: 6, bottom: 28, left: 42 };
  const w = Math.max(10, width - m.left - m.right);
  const n = rows.length;
  const totals = rows.map((r) => series.reduce((s, ser) => s + Number(r[ser.key] ?? 0), 0));
  const max = niceCeil(Math.max(1, ...totals));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f));
  const y = (v: number) => m.top + height - (v / max) * height;
  const slot = w / Math.max(1, n);
  const bw = Math.min(24, Math.max(3, slot * 0.62));
  const step = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 52))));

  return (
    <div ref={ref} className="relative">
      {width > 0 && (
        <svg
          width={width}
          height={height + m.top + m.bottom}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive((a) => a ?? n - 1)}
          onBlur={() => setActive(null)}
          onKeyDown={(e) => arrowNav(e, active, n, setActive)}
          className="block touch-pan-y rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {ticks.map((t, i) => (
            <g key={i}>
              <line x1={m.left} x2={m.left + w} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--viz-axis)" : "var(--viz-grid)"} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={m.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {t.toLocaleString("en-IN")}
              </text>
            </g>
          ))}
          {rows.map((r, i) => {
            const cx = m.left + slot * (i + 0.5);
            let acc = 0;
            const topIdx = series.map((s) => Number(r[s.key] ?? 0)).reduce((last, v, k) => (v > 0 ? k : last), -1);
            return (
              <g key={i} opacity={active == null || active === i ? 1 : 0.55}>
                {series.map((s, k) => {
                  const v = Number(r[s.key] ?? 0);
                  if (v <= 0) return null;
                  const y0 = y(acc) - (acc > 0 ? 2 : 0); // 2px surface gap above the segment below
                  acc += v;
                  const y1 = y(acc);
                  const h = y0 - y1;
                  if (h <= 0) return null;
                  const x0 = cx - bw / 2;
                  if (k !== topIdx) return <rect key={s.key} x={x0} y={y1} width={bw} height={h} fill={s.color} />;
                  const rr = Math.min(4, h, bw / 2);
                  return (
                    <path
                      key={s.key}
                      d={`M${x0},${y0}V${y1 + rr}Q${x0},${y1} ${x0 + rr},${y1}H${x0 + bw - rr}Q${x0 + bw},${y1} ${x0 + bw},${y1 + rr}V${y0}Z`}
                      fill={s.color}
                    />
                  );
                })}
                {/* Hit target: the whole slot, taller and wider than the mark. */}
                <rect x={m.left + slot * i} y={m.top} width={slot} height={height} fill="transparent" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)} />
                {i % step === 0 && (
                  <text x={cx} y={m.top + height + 18} textAnchor="middle" className="pointer-events-none fill-muted-foreground text-[11px] tabular-nums">
                    {String(r[xKey])}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {active != null && rows[active] && (
        <Tooltip
          x={m.left + slot * (active + 0.5)}
          width={width}
          title={titleFor ? titleFor(rows[active]) : String(rows[active][xKey])}
          items={[
            ...series.map((s) => ({ label: s.label, color: s.color, value: Number(rows[active][s.key] ?? 0).toLocaleString("en-IN") })),
            { label: "Total", value: totals[active].toLocaleString("en-IN") },
          ]}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ heatmap
export function Heatmap({
  rows, colLabels, format, ariaLabel, describe,
}: {
  rows: { label: string; values: number[] }[];
  colLabels: string[];
  format: (v: number) => string;
  ariaLabel: string;
  describe: (row: string, col: string, v: number) => string;
}) {
  const [active, setActive] = useState<{ r: number; c: number } | null>(null);
  const max = Math.max(0, ...rows.flatMap((r) => r.values));
  const bin = (v: number) => (v <= 0 || max <= 0 ? 0 : Math.min(6, Math.max(1, Math.ceil((v / max) * 6))));
  const cols = colLabels.length;

  function onKey(e: React.KeyboardEvent) {
    const cur = active ?? { r: 0, c: 0 };
    const moves: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const mv = moves[e.key];
    if (mv) {
      e.preventDefault();
      setActive({ r: Math.max(0, Math.min(rows.length - 1, cur.r + mv[0])), c: Math.max(0, Math.min(cols - 1, cur.c + mv[1])) });
    } else if (e.key === "Escape") setActive(null);
  }

  return (
    <div className="space-y-2">
      <div
        role="img"
        aria-label={ariaLabel}
        tabIndex={0}
        onKeyDown={onKey}
        onFocus={() => setActive((a) => a ?? { r: 0, c: 0 })}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        className="grid gap-[2px] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
        style={{ gridTemplateColumns: `2.25rem repeat(${cols}, minmax(0, 1fr))` }}
      >
        <span />
        {colLabels.map((c, i) => (
          <span key={c} className="text-center text-[10px] text-muted-foreground tabular-nums">
            {i % 3 === 0 ? c : ""}
          </span>
        ))}
        {rows.map((row, r) => (
          <div key={row.label} className="contents">
            <span className="self-center text-xs font-semibold text-muted-foreground">{row.label}</span>
            {row.values.map((v, c) => (
              <span
                key={c}
                onPointerEnter={() => setActive({ r, c })}
                onPointerDown={() => setActive({ r, c })}
                className={cn("h-6 rounded-[3px]", active?.r === r && active?.c === c && "outline-2 outline-offset-1 outline-foreground")}
                style={{ background: `var(--heat-${bin(v)})` }}
              />
            ))}
          </div>
        ))}
      </div>
      <p className="min-h-5 text-sm" aria-live="polite">
        {active ? (
          <>
            <strong className="tabular-nums">{format(rows[active.r].values[active.c])}</strong>{" "}
            <span className="text-muted-foreground">{describe(rows[active.r].label, colLabels[active.c], rows[active.r].values[active.c])}</span>
          </>
        ) : (
          <span className="text-muted-foreground">Hover or use arrow keys for exact numbers.</span>
        )}
      </p>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-label="Colour scale">
        <span>None</span>
        {[0, 1, 2, 3, 4, 5, 6].map((b) => (
          <span key={b} aria-hidden className="h-3 w-5 rounded-[3px]" style={{ background: `var(--heat-${b})` }} />
        ))}
        <span>Most ({format(max)})</span>
      </div>
    </div>
  );
}
