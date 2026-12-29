import { goldForScore } from "./gold";

export type RadarProfile = {
  name: string;
  raw: number[];
  sizeAdjusted: number[];
  labels: string[];
};

type Props = {
  a: RadarProfile;
  b: RadarProfile;
  size?: number;
};

function ring(cx: number, cy: number, r: number, scores: number[], n: number, stroke: string, fill: string) {
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const ang = (-Math.PI / 2) + (i * 2 * Math.PI) / n;
    const t = (scores[i] ?? 50) / 100;
    pts.push(`${cx + r * t * Math.cos(ang)},${cy + r * t * Math.sin(ang)}`);
  }
  return (
    <polygon points={pts.join(" ")} fill={fill} stroke={stroke} strokeWidth={1.5} opacity={0.85} />
  );
}

export function SizeRadarVs({ a, b, size = 360 }: Props) {
  const n = Math.max(a.labels.length, b.labels.length, 5);
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.36;

  return (
    <section className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-4">
      <h3 className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
        Size-interaction radar
      </h3>
      <svg width={size} height={size} className="mx-auto block">
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <circle
            key={t}
            cx={cx}
            cy={cy}
            r={r * t}
            fill="none"
            stroke="var(--fp-border)"
            strokeDasharray="2 4"
          />
        ))}
        {a.labels.map((label, i) => {
          const ang = (-Math.PI / 2) + (i * 2 * Math.PI) / n;
          const lx = cx + (r + 22) * Math.cos(ang);
          const ly = cy + (r + 22) * Math.sin(ang);
          return (
            <text
              key={label}
              x={lx}
              y={ly}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--fp-txt-muted)"
              fontSize={10}
            >
              {label}
            </text>
          );
        })}
        {ring(cx, cy, r, a.raw, n, goldForScore(55), `${goldForScore(55)}33`)}
        {ring(cx, cy, r, a.sizeAdjusted, n, goldForScore(72), `${goldForScore(72)}44`)}
        {ring(cx, cy, r, b.raw, n, "var(--fp-gold-muted)", "rgba(138,122,74,0.15)")}
        {ring(cx, cy, r, b.sizeAdjusted, n, "var(--fp-gold-bright)", "rgba(232,205,120,0.12)")}
      </svg>
      <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs text-[var(--fp-txt-muted)]">
        <span>
          <strong className="text-[var(--fp-gold)]">{a.name}</strong> — raw / size-adj
        </span>
        <span>
          <strong className="text-[var(--fp-gold-bright)]">{b.name}</strong> — raw / size-adj
        </span>
      </div>
    </section>
  );
}