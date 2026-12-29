import { goldForScore } from "./gold";

export type FrameGlyphPlayer = {
  heightIn: number;
  weightLb: number;
  athleticScores: number[];
  athleticLabels?: string[];
  fvScore?: number;
  name?: string;
};

export type FrameGlyphField = FrameGlyphPlayer[];

type Props = {
  player: FrameGlyphPlayer;
  field?: FrameGlyphField;
  width?: number;
  height?: number;
};

const DEFAULT_LABELS = ["Speed", "Explosion", "Agility", "Size"];

function radarPolygon(
  cx: number,
  cy: number,
  radius: number,
  scores: number[],
  n: number,
): string {
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = (-Math.PI / 2) + (i * 2 * Math.PI) / n;
    const t = (scores[i] ?? 50) / 100;
    const x = cx + radius * t * Math.cos(a);
    const y = cy + radius * t * Math.sin(a);
    pts.push(`${x},${y}`);
  }
  return pts.join(" ");
}

export function FrameGlyph({ player, field = [], width = 520, height = 360 }: Props) {
  const pad = 48;
  const plotW = width - pad * 2;
  const plotH = height - pad * 2;
  const hMin = 68;
  const hMax = 84;
  const wMin = 170;
  const wMax = 340;

  const x = pad + ((player.heightIn - hMin) / (hMax - hMin)) * plotW;
  const y = pad + plotH - ((player.weightLb - wMin) / (wMax - wMin)) * plotH;

  const zoneX1 = pad + ((72 - hMin) / (hMax - hMin)) * plotW;
  const zoneX2 = pad + ((78 - hMin) / (hMax - hMin)) * plotW;
  const zoneY1 = pad + plotH - ((210 - wMin) / (wMax - wMin)) * plotH;
  const zoneY2 = pad + plotH - ((250 - wMin) / (wMax - wMin)) * plotH;

  const n = player.athleticScores.length || 4;
  const radarR = 28;
  const fill = goldForScore(player.fvScore ?? 62);

  return (
    <div className="rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-3">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--fp-gold-muted)]">
        Frame × Athleticism
      </h3>
      <svg width={width} height={height} className="w-full max-w-full">
        <rect
          x={zoneX1}
          y={zoneY2}
          width={zoneX2 - zoneX1}
          height={zoneY1 - zoneY2}
          fill="rgba(201,168,76,0.06)"
          stroke="rgba(201,168,76,0.2)"
          strokeDasharray="4 4"
        />
        <text
          x={zoneX1 + 6}
          y={zoneY2 + 14}
          fill="var(--fp-gold-muted)"
          fontSize={10}
        >
          Typical frame
        </text>
        {field.map((p, i) => (
          <circle
            key={i}
            cx={
              pad + ((p.heightIn - hMin) / (hMax - hMin)) * plotW
            }
            cy={
              pad + plotH - ((p.weightLb - wMin) / (wMax - wMin)) * plotH
            }
            r={3}
            fill="rgba(138,122,74,0.45)"
          />
        ))}
        <line x1={pad} y1={pad + plotH} x2={pad + plotW} y2={pad + plotH} stroke="var(--fp-border)" />
        <line x1={pad} y1={pad} x2={pad} y2={pad + plotH} stroke="var(--fp-border)" />
        <text x={pad + plotW / 2} y={height - 12} textAnchor="middle" fill="var(--fp-txt-muted)" fontSize={11}>
          Height
        </text>
        <text
          x={14}
          y={pad + plotH / 2}
          textAnchor="middle"
          fill="var(--fp-txt-muted)"
          fontSize={11}
          transform={`rotate(-90 14 ${pad + plotH / 2})`}
        >
          Weight
        </text>
        <g transform={`translate(${x},${y})`}>
          <polygon
            points={radarPolygon(0, 0, radarR, player.athleticScores, n)}
            fill={`${fill}55`}
            stroke={fill}
            strokeWidth={1.5}
          />
          <circle r={4} fill="var(--fp-gold-bright)" />
        </g>
        <text x={x + 36} y={y - 8} fill="var(--fp-txt)" fontSize={12} fontWeight={600}>
          {player.name ?? "Player"}
        </text>
      </svg>
      <div className="mt-1 flex flex-wrap gap-3 px-2 text-[10px] text-[var(--fp-txt-muted)]">
        {(player.athleticLabels ?? DEFAULT_LABELS).slice(0, n).map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </div>
  );
}