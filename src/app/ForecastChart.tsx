/**
 * Forecast against staffing, half hour by half hour. Bars are the orders an hour the
 * forecast expects; the dashed step is what the usual rota's lead role can carry; the
 * solid step is what the proposal carries. The gap between the bars and the dashed line
 * is the whole argument, so nothing else is drawn. Hand-rolled SVG, drawn at the real
 * pixel width so the labels stay legible on a phone.
 */
import { useId, useState } from "react";
import { vars } from "../ui/motion";
import { useWidth } from "../ui/use-width";
import { hhmm } from "./format";

export interface Point {
  t: number;
  orders: number;
  before: number;
  after: number;
}

const H = 190;
const PAD = { top: 12, right: 8, bottom: 22, left: 30 };

function niceMax(v: number): number {
  const step = v <= 20 ? 5 : v <= 60 ? 10 : v <= 150 ? 25 : 50;
  return Math.max(step, Math.ceil(v / step) * step);
}

export function ForecastChart({ points, lead, label }: { points: Point[]; lead: string; label: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const clip = useId();
  const n = points.length;
  if (!n) return null;

  const W = Math.max(280, width);
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(1, ...points.flatMap((p) => [p.orders, p.before, p.after])) * 1.05);
  const bw = iw / n;
  const x = (i: number) => PAD.left + i * bw;
  const y = (v: number) => PAD.top + ih - (v / max) * ih;
  const step = (key: "before" | "after") =>
    points
      .map(
        (p, i) =>
          `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)} L${x(i + 1).toFixed(1)},${y(p[key]).toFixed(1)}`,
      )
      .join(" ");
  const grid = [0, 0.5, 1].map((f) => Math.round(max * f));
  const tickEvery = W < 480 ? 240 : 120;
  const h = hover == null ? null : points[hover];

  const peak = points.reduce(
    (a, p) => (p.orders > a.orders ? p : a),
    points[0] ?? { t: 0, orders: 0, before: 0, after: 0 },
  );
  const summary = `${label}. Forecast peaks at about ${Math.round(peak.orders)} orders an hour at ${hhmm(peak.t)}; the usual ${lead} can carry ${Math.round(peak.before)} then, the proposal ${Math.round(peak.after)}.`;

  return (
    <div ref={ref} className="relative w-full" data-testid="forecast-chart">
      <svg
        width={W}
        height={H}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={summary}
        className="block max-w-full touch-pan-y select-none"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.floor((e.clientX - r.left - PAD.left) / bw);
          setHover(i >= 0 && i < n ? i : null);
        }}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={PAD.left} y={0} width={iw} height={H} />
          </clipPath>
        </defs>
        {grid.map((g) => (
          <g key={g}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} stroke="var(--line)" strokeWidth="1" />
            <text x={PAD.left - 6} y={y(g) + 3.5} textAnchor="end" className="chart-label">
              {g}
            </text>
          </g>
        ))}
        <g clipPath={`url(#${clip})`}>
          {points.map((p, i) => (
            <rect
              key={p.t}
              x={x(i) + Math.min(1.5, bw * 0.12)}
              y={y(p.orders)}
              width={Math.max(1, bw - Math.min(3, bw * 0.24))}
              height={Math.max(0, PAD.top + ih - y(p.orders))}
              rx={Math.min(3, bw / 4)}
              className="chart-bar"
              data-on={hover === i}
              style={vars({ "--i": i })}
            />
          ))}
          <path d={step("before")} fill="none" stroke="var(--muted)" strokeWidth="1.6" strokeDasharray="4 3" />
          <path
            d={step("after")}
            fill="none"
            stroke="var(--accent)"
            strokeWidth="2.2"
            strokeLinejoin="round"
            className="chart-after"
          />
        </g>
        {points.map((p, i) =>
          p.t % tickEvery === 0 ? (
            <text key={p.t} x={x(i)} y={H - 6} className="chart-label">
              {hhmm(p.t)}
            </text>
          ) : null,
        )}
        {hover != null ? (
          <line
            x1={x(hover) + bw / 2}
            x2={x(hover) + bw / 2}
            y1={PAD.top}
            y2={PAD.top + ih}
            stroke="var(--fg)"
            strokeOpacity="0.25"
          />
        ) : null}
      </svg>
      {h && hover != null ? (
        <div
          className="chart-tip pointer-events-none absolute top-1 rounded-lg bg-surface px-2.5 py-1.5 text-[12px] shadow-[var(--shadow-float)]"
          style={{ left: Math.min(W - 150, Math.max(0, x(hover) + bw / 2 - 70)) }}
          aria-hidden="true"
        >
          <b className="num">
            {hhmm(h.t)} to {hhmm(h.t + 30)}
          </b>
          <span className="block text-muted">
            forecast <b className="num text-fg">{Math.round(h.orders)}</b>/h
          </span>
          <span className="block text-muted">
            usual {Math.round(h.before)} · proposed <b className="num text-accent-text">{Math.round(h.after)}</b>
          </span>
        </div>
      ) : null}
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <i className="legend-box" /> orders an hour, forecast
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="legend-line dashed" /> what the usual {lead} can carry
        </span>
        <span className="inline-flex items-center gap-1.5">
          <i className="legend-line" /> proposed
        </span>
      </p>
    </div>
  );
}
