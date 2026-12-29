import { goldForScore } from "./gold";

type Props = {
  value: number;
  label?: string;
  size?: number;
};

export function FVGauge({ value, label = "FP Score", size = 160 }: Props) {
  const v = Math.max(0, Math.min(100, value));
  const r = size * 0.38;
  const cx = size / 2;
  const cy = size * 0.55;
  const start = Math.PI * 0.85;
  const end = Math.PI * 0.15;
  const t = v / 100;
  const angle = start + (end - start) * t;
  const arc = (from: number, to: number) => {
    const x1 = cx + r * Math.cos(from);
    const y1 = cy + r * Math.sin(from);
    const x2 = cx + r * Math.cos(to);
    const y2 = cy + r * Math.sin(to);
    const large = to - from > Math.PI ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
  };
  const needleX = cx + r * 0.92 * Math.cos(angle);
  const needleY = cy + r * 0.92 * Math.sin(angle);
  const fill = goldForScore(v);

  return (
    <div className="inline-flex flex-col items-center gap-1">
      <svg width={size} height={size * 0.72} viewBox={`0 0 ${size} ${size * 0.72}`}>
        <path
          d={arc(start, end)}
          fill="none"
          stroke="var(--fp-border)"
          strokeWidth={size * 0.06}
          strokeLinecap="round"
        />
        <path
          d={arc(start, angle)}
          fill="none"
          stroke={fill}
          strokeWidth={size * 0.06}
          strokeLinecap="round"
        />
        <line
          x1={cx}
          y1={cy}
          x2={needleX}
          y2={needleY}
          stroke="var(--fp-gold-bright)"
          strokeWidth={2}
        />
        <circle cx={cx} cy={cy} r={4} fill="var(--fp-gold)" />
        <text
          x={cx}
          y={cy + r * 0.35}
          textAnchor="middle"
          fill="var(--fp-txt)"
          fontFamily="var(--font-mono)"
          fontSize={size * 0.22}
          fontWeight={700}
        >
          {v.toFixed(1)}
        </text>
      </svg>
      <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-[var(--fp-gold-muted)]">
        {label}
      </span>
    </div>
  );
}