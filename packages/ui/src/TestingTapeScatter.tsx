import { seededRng } from "./scatterField";

type Props = {
  highlightName: string;
  athleticism: number;
  production: number;
  seed?: number;
};

export function TestingTapeScatter({
  highlightName,
  athleticism,
  production,
  seed = 19,
}: Props) {
  const x0 = 40;
  const y0 = 18;
  const w = 336;
  const h = 250;
  const X = (v: number) => x0 + (v / 100) * w;
  const Y = (v: number) => y0 + (1 - v / 100) * h;

  const r = seededRng(seed);
  const field: { a: number; p: number }[] = [];
  for (let i = 0; i < 52; i++) {
    const a = 20 + r() * 72;
    let p = 15 + r() * 78;
    p = Math.max(8, Math.min(96, p * 0.6 + a * 0.35 + (r() - 0.5) * 26));
    field.push({ a, p });
  }

  const ex = X(athleticism);
  const ey = Y(production);
  const last = highlightName.split(" ").pop() ?? highlightName;

  return (
    <svg viewBox="0 0 400 320" className="w-full" preserveAspectRatio="xMidYMid meet">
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
      <line
        x1={X(50)}
        y1={y0}
        x2={X(50)}
        y2={y0 + h}
        stroke="rgba(255,255,255,0.1)"
        strokeDasharray="4 4"
      />
      <line
        x1={x0}
        y1={Y(50)}
        x2={x0 + w}
        y2={Y(50)}
        stroke="rgba(255,255,255,0.1)"
        strokeDasharray="4 4"
      />
      <Q text="ELITE" x={X(53)} y={y0 + 12} />
      <Q text="WORKOUT WARRIOR" x={X(53)} y={y0 + h - 7} />
      <Q text="TAPE > TEST" x={x0 + 5} y={y0 + 12} />
      {field.map((pt, i) => (
        <circle key={i} cx={X(pt.a)} cy={Y(pt.p)} r={4} fill="#8a7a4a" fillOpacity={0.5} />
      ))}
      <circle cx={ex} cy={ey} r={8} fill="none" stroke="#f5e7b8" strokeWidth={1.4} strokeOpacity={0.5} />
      <circle cx={ex} cy={ey} r={5.5} fill="#f5e7b8" />
      <text x={ex - 9} y={ey - 9} fill="#f0dda0" fontSize={9} fontWeight={800} textAnchor="end">
        {last}
      </text>
      <Axis x={x0 + w / 2} y={y0 + h + 30} text="ATHLETICISM →" />
      {[25, 50, 75].map((v) => (
        <text key={v} x={X(v)} y={y0 + h + 14} fill="#5a564d" fontSize={8} textAnchor="middle">
          {v}
        </text>
      ))}
      <Axis x={x0 - 28} y={y0 + h / 2} text="↑ PRODUCTION" rotate />
      {[25, 50, 75].map((v) => (
        <text key={v} x={x0 - 8} y={Y(v)} fill="#5a564d" fontSize={8} textAnchor="end">
          {v}
        </text>
      ))}
    </svg>
  );
}

function Q({ text, x, y }: { text: string; x: number; y: number }) {
  return (
    <text x={x} y={y} fill="#4a4740" fontSize={7.5} fontWeight={700}>
      {text}
    </text>
  );
}

function Axis({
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