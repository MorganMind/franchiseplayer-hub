export type FrameGlyphProps = {
  heightIn: number;
  weightLb: number;
  /** SPD, BST, EXP, AGI, STR — 0–100 */
  athletic?: number[];
  heightMin?: number;
  heightMax?: number;
  weightMin?: number;
  weightMax?: number;
  avgHeightIn?: number;
  avgWeightLb?: number;
  caption?: string;
  /** Rendered SVG width (default 300). */
  displayWidth?: number;
  /** Extra athletes on the same height/weight plane (color-coded). */
  overlays?: {
    heightIn: number;
    weightLb: number;
    athletic: number[];
    color: string;
    label?: string;
  }[];
};

const DEFAULT_ATH = [80, 80, 80, 80, 80];
const LABELS = ["SPD", "BST", "EXP", "AGI", "STR"];
const N = 5;
const GR = 54;
const LABEL_RING = GR + 12;

function gp(gx: number, gy: number, r: number, i: number): [number, number] {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / N;
  return [gx + r * Math.cos(a), gy + r * Math.sin(a)];
}

function formatHeightTick(inches: number): string {
  const total = Math.round(inches);
  const ft = Math.floor(total / 12);
  const inch = total % 12;
  return `${ft}'${inch}"`;
}

function tickValues(min: number, max: number, count = 3): number[] {
  if (count <= 1) return [min];
  const step = (max - min) / (count - 1);
  return Array.from({ length: count }, (_, i) => min + step * i);
}

function roundWeight(n: number): number {
  return Math.round(n / 5) * 5;
}

export function FrameGlyph({
  heightIn,
  weightLb,
  athletic = DEFAULT_ATH,
  heightMin = 68,
  heightMax = 78,
  weightMin = 175,
  weightMax = 220,
  avgHeightIn = 72,
  avgWeightLb = 200,
  caption,
  displayWidth = 300,
  overlays = [],
}: FrameGlyphProps) {
  const x0 = 42;
  const y0 = 14;
  const w = 232;
  const h = 210;
  const X = (inches: number) => x0 + ((inches - heightMin) / (heightMax - heightMin)) * w;
  const Y = (lbs: number) => y0 + (1 - (lbs - weightMin) / (weightMax - weightMin)) * h;

  const gx = X(heightIn);
  const gy = Y(weightLb);
  const ax = X(avgHeightIn);
  const ay = Y(avgWeightLb);

  const heightTicks = tickValues(heightMin, heightMax, 3);
  const weightTicks = tickValues(weightMin, weightMax, 3).map(roundWeight);
  const avgRx = Math.max(8, (X(avgHeightIn + 1.2) - X(avgHeightIn - 1.2)) / 2);
  const avgRy = Math.max(6, Math.abs(Y(avgWeightLb - 8) - Y(avgWeightLb + 8)) / 2);

  const plotRight = x0 + w;
  const plotBottom = y0 + h;
  const overlayXs = overlays.map((layer) => X(layer.heightIn));
  const overlayYs = overlays.map((layer) => Y(layer.weightLb));
  const allX = [gx, ...overlayXs];
  const allY = [gy, ...overlayYs];
  const vbX = Math.min(x0 - 38, ...allX.map((x) => x - LABEL_RING));
  const vbY = Math.min(y0 - 2, ...allY.map((y) => y - LABEL_RING));
  const vbW = Math.max(plotRight + 12, ...allX.map((x) => x + LABEL_RING)) - vbX;
  const vbH = Math.max(plotBottom + 34, ...allY.map((y) => y + LABEL_RING)) - vbY;

  return (
    <div className="flex flex-col items-center overflow-visible">
      <svg
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        width={displayWidth}
        height={displayWidth}
        overflow="visible"
      >
        <line x1={x0} y1={y0} x2={x0} y2={y0 + h} stroke="rgba(255,255,255,0.14)" />
        <line x1={x0} y1={y0 + h} x2={x0 + w} y2={y0 + h} stroke="rgba(255,255,255,0.14)" />
        {[1, 2, 3].map((g) => (
          <g key={g}>
            <line
              x1={x0}
              y1={y0 + (h * g) / 4}
              x2={x0 + w}
              y2={y0 + (h * g) / 4}
              stroke="rgba(255,255,255,0.045)"
            />
            <line
              x1={x0 + (w * g) / 4}
              y1={y0}
              x2={x0 + (w * g) / 4}
              y2={y0 + h}
              stroke="rgba(255,255,255,0.045)"
            />
          </g>
        ))}
        <ellipse
          cx={ax}
          cy={ay}
          rx={avgRx}
          ry={avgRy}
          fill="rgba(201,168,76,0.05)"
          stroke="rgba(201,168,76,0.16)"
          strokeDasharray="4 4"
        />
        <line x1={ax - 4} y1={ay} x2={ax + 4} y2={ay} stroke="#66635c" />
        <line x1={ax} y1={ay - 4} x2={ax} y2={ay + 4} stroke="#66635c" />
        <text x={ax + 7} y={ay + 9} fill="#66635c" fontSize={7.5}>
          avg
        </text>
        <text
          x={x0 + w / 2}
          y={y0 + h + 26}
          fill="#8a7a4a"
          fontSize={8}
          fontWeight={700}
          letterSpacing="0.1em"
          textAnchor="middle"
        >
          HEIGHT →
        </text>
        {heightTicks.map((hi) => (
          <text
            key={hi}
            x={X(hi)}
            y={y0 + h + 13}
            fill="#5a564d"
            fontSize={7.5}
            textAnchor="middle"
            dominantBaseline="middle"
          >
            {formatHeightTick(hi)}
          </text>
        ))}
        <text
          x={x0 - 28}
          y={y0 + h / 2}
          fill="#8a7a4a"
          fontSize={8}
          fontWeight={700}
          letterSpacing="0.1em"
          textAnchor="middle"
          transform={`rotate(-90 ${x0 - 28} ${y0 + h / 2})`}
        >
          ↑ WEIGHT
        </text>
        {weightTicks.map((v) => (
          <text
            key={v}
            x={x0 - 9}
            y={Y(v)}
            fill="#5a564d"
            fontSize={7.5}
            textAnchor="end"
            dominantBaseline="middle"
          >
            {v}
          </text>
        ))}
        <line
          x1={gx}
          y1={gy}
          x2={gx}
          y2={y0 + h}
          stroke="rgba(245,231,184,0.22)"
          strokeDasharray="3 3"
        />
        <line
          x1={gx}
          y1={gy}
          x2={x0}
          y2={gy}
          stroke="rgba(245,231,184,0.22)"
          strokeDasharray="3 3"
        />
        <defs>
          <radialGradient id="fp-rg-glyph">
            <stop offset="0" stopColor="rgba(245,231,184,0.42)" />
            <stop offset="1" stopColor="rgba(201,168,76,0.2)" />
          </radialGradient>
        </defs>
        {overlays.map((layer, oi) => {
          const ox = X(layer.heightIn);
          const oy = Y(layer.weightLb);
          const points = layer.athletic
            .map((v, i) => gp(ox, oy, (GR * v) / 100, i).join(","))
            .join(" ");
          return (
            <g key={`ov-${oi}`} opacity={0.92}>
              <polygon
                points={points}
                fill={layer.color}
                fillOpacity={0.12}
                stroke={layer.color}
                strokeWidth={1.8}
                strokeLinejoin="round"
              />
              <circle cx={ox} cy={oy} r={2.4} fill={layer.color} />
              {layer.label ? (
                <text
                  x={ox}
                  y={oy - LABEL_RING - 2}
                  fill={layer.color}
                  fontSize={7}
                  fontWeight={700}
                  textAnchor="middle"
                >
                  {layer.label}
                </text>
              ) : null}
            </g>
          );
        })}
        {[0.33, 0.66, 1].map((f) => {
          const pts = Array.from({ length: N }, (_, i) => gp(gx, gy, GR * f, i).join(","));
          return (
            <polygon
              key={f}
              points={pts.join(" ")}
              fill="none"
              stroke="rgba(255,255,255,0.08)"
            />
          );
        })}
        {Array.from({ length: N }, (_, i) => {
          const e = gp(gx, gy, GR, i);
          return <line key={i} x1={gx} y1={gy} x2={e[0]} y2={e[1]} stroke="rgba(255,255,255,0.06)" />;
        })}
        <polygon
          points={athletic
            .map((v, i) => gp(gx, gy, (GR * v) / 100, i).join(","))
            .join(" ")}
          fill="url(#fp-rg-glyph)"
          stroke="#f5e7b8"
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
        {athletic.map((v, i) => {
          const p = gp(gx, gy, (GR * v) / 100, i);
          return <circle key={i} cx={p[0]} cy={p[1]} r={2.4} fill="#f5e7b8" />;
        })}
        {LABELS.map((l, i) => {
          const p = gp(gx, gy, LABEL_RING, i);
          const an = Math.abs(p[0] - gx) < 6 ? "middle" : p[0] < gx ? "end" : "start";
          return (
            <text
              key={l}
              x={p[0]}
              y={p[1]}
              fill="#8a7a4a"
              fontSize={7}
              fontWeight={700}
              textAnchor={an}
              dominantBaseline="middle"
            >
              {l}
            </text>
          );
        })}
        <circle cx={gx} cy={gy} r={2.6} fill="#fff" />
      </svg>
      {caption ? (
        <p
          className="mt-3 text-center text-xs leading-relaxed text-[var(--fp-txt-dim)]"
          style={{ maxWidth: Math.round(displayWidth * 0.93) }}
        >
          {caption}
        </p>
      ) : null}
    </div>
  );
}