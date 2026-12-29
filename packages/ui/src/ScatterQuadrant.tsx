import { goldForScore } from "./gold";

export type ScatterPoint = {
  x: number;
  y: number;
  score?: number;
  highlight?: boolean;
  label?: string;
};

type Props = {
  title: string;
  xLabel: string;
  yLabel: string;
  points: ScatterPoint[];
  width?: number;
  height?: number;
};

export function ScatterQuadrant({
  title,
  xLabel,
  yLabel,
  points,
  width = 420,
  height = 280,
}: Props) {
  const pad = 40;
  const midX = pad + (width - pad * 2) / 2;
  const midY = pad + (height - pad * 2) / 2;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const xMin = Math.min(...xs, 0);
  const xMax = Math.max(...xs, 100);
  const yMin = Math.min(...ys, 0);
  const yMax = Math.max(...ys, 100);

  const sx = (v: number) => pad + ((v - xMin) / (xMax - xMin || 1)) * (width - pad * 2);
  const sy = (v: number) => height - pad - ((v - yMin) / (yMax - yMin || 1)) * (height - pad * 2);

  return (
    <section className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
        {title}
      </h3>
      <svg width={width} height={height} className="w-full max-w-full">
        <line x1={midX} y1={pad} x2={midX} y2={height - pad} stroke="var(--fp-border)" strokeDasharray="3 3" />
        <line x1={pad} y1={midY} x2={width - pad} y2={midY} stroke="var(--fp-border)" strokeDasharray="3 3" />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={sx(p.x)}
            cy={sy(p.y)}
            r={p.highlight ? 7 : 4}
            fill={p.highlight ? goldForScore(p.score ?? 80) : "rgba(138,122,74,0.35)"}
            stroke={p.highlight ? "var(--fp-gold-bright)" : "none"}
            strokeWidth={p.highlight ? 2 : 0}
          />
        ))}
        <text x={width / 2} y={height - 8} textAnchor="middle" fill="var(--fp-txt-muted)" fontSize={10}>
          {xLabel}
        </text>
        <text
          x={12}
          y={height / 2}
          textAnchor="middle"
          fill="var(--fp-txt-muted)"
          fontSize={10}
          transform={`rotate(-90 12 ${height / 2})`}
        >
          {yLabel}
        </text>
      </svg>
    </section>
  );
}