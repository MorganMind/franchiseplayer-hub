import { seededRng } from "./scatterField";

type Props = {
  highlightName: string;
  weightLb: number;
  forty: number;
  seed?: number;
  weightMin?: number;
  weightMax?: number;
  fortyMin?: number;
  fortyMax?: number;
  avgWeightLb?: number;
  avgForty?: number;
};

export function MassSpeedScatter({
  highlightName,
  weightLb,
  forty,
  seed = 7,
  weightMin = 175,
  weightMax = 225,
  fortyMin = 4.35,
  fortyMax = 4.75,
  avgWeightLb = 200,
  avgForty = 4.52,
}: Props) {
  const x0 = 46;
  const y0 = 18;
  const w = 330;
  const h = 250;
  const X = (v: number) => x0 + ((v - weightMin) / (weightMax - weightMin)) * w;
  const Y = (t: number) => y0 + ((t - fortyMin) / (fortyMax - fortyMin)) * h;

  const r = seededRng(seed);
  const field: { wt: number; t: number }[] = [];
  const wtSpan = weightMax - weightMin;
  for (let i = 0; i < 54; i++) {
    const wt = weightMin + r() * wtSpan;
    let t =
      avgForty +
      (wt - avgWeightLb) * 0.004 +
      (r() - 0.5) * (fortyMax - fortyMin) * 0.35;
    t = Math.max(fortyMin + 0.02, Math.min(fortyMax - 0.02, t));
    field.push({ wt, t });
  }

  const ex = X(weightLb);
  const ey = Y(forty);

  const weightTicks = [
    Math.round(weightMin),
    Math.round((weightMin + weightMax) / 2),
    Math.round(weightMax),
  ];
  const fortyTicks = [
    fortyMin,
    (fortyMin + fortyMax) / 2,
    fortyMax,
  ];

  return (
    <svg viewBox="0 0 400 320" className="w-full" preserveAspectRatio="xMidYMid meet">
      <Frame x0={x0} y0={y0} w={w} h={h} />
      <path
        d={`M ${X(avgWeightLb + wtSpan * 0.08)} ${y0} L ${x0 + w} ${y0} L ${x0 + w} ${Y(avgForty - (fortyMax - fortyMin) * 0.08)} Z`}
        fill="rgba(201,168,76,0.07)"
      />
      {field.map((p, i) => (
        <circle key={i} cx={X(p.wt)} cy={Y(p.t)} r={4} fill="#8a7a4a" fillOpacity={0.5} />
      ))}
      <circle cx={ex} cy={ey} r={8} fill="none" stroke="#f5e7b8" strokeWidth={1.4} strokeOpacity={0.5} />
      <circle cx={ex} cy={ey} r={5.5} fill="#f5e7b8" />
      <text x={ex} y={ey - 13} fill="#f0dda0" fontSize={9} fontWeight={800} textAnchor="middle">
        {highlightName.split(" ").pop()}
      </text>
      <AxisLabel x={x0 + w / 2} y={y0 + h + 30} text="WEIGHT →" />
      {weightTicks.map((v) => (
        <text key={v} x={X(v)} y={y0 + h + 14} fill="#5a564d" fontSize={8} textAnchor="middle">
          {v}
        </text>
      ))}
      <AxisLabel x={x0 - 30} y={y0 + h / 2} text="↑ FASTER" rotate />
      {fortyTicks.map((v) => (
        <text key={v} x={x0 - 9} y={Y(v)} fill="#5a564d" fontSize={8} textAnchor="end">
          {v.toFixed(2)}
        </text>
      ))}
    </svg>
  );
}

function Frame({ x0, y0, w, h }: { x0: number; y0: number; w: number; h: number }) {
  return (
    <>
      <line x1={x0} y1={y0} x2={x0} y2={y0 + h} stroke="rgba(255,255,255,0.14)" />
      <line x1={x0} y1={y0 + h} x2={x0 + w} y2={y0 + h} stroke="rgba(255,255,255,0.14)" />
      {[1, 2, 3].map((g) => (
        <g key={g}>
          <line
            x1={x0}
            y1={y0 + (h * g) / 4}
            x2={x0 + w}
            y2={y0 + (h * g) / 4}
            stroke="rgba(255,255,255,0.04)"
          />
          <line
            x1={x0 + (w * g) / 4}
            y1={y0}
            x2={x0 + (w * g) / 4}
            y2={y0 + h}
            stroke="rgba(255,255,255,0.04)"
          />
        </g>
      ))}
    </>
  );
}

function AxisLabel({
  x,
  y,
  text,
  rotate,
}: {
  x: number;
  y: number;
  text: string;
  rotate?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      fill="#8a7a4a"
      fontSize={8.5}
      fontWeight={700}
      letterSpacing="0.08em"
      textAnchor="middle"
      transform={rotate ? `rotate(-90 ${x} ${y})` : undefined}
    >
      {text}
    </text>
  );
}