/** Single-hue gold sequential ramp (no green/red). 0 = bronze, 100 = bright gold. */
export function goldForScore(score: number): string {
  const t = Math.max(0, Math.min(100, score)) / 100;
  const stops = [
    { t: 0, c: [92, 78, 40] },
    { t: 0.35, c: [138, 116, 58] },
    { t: 0.65, c: [201, 168, 76] },
    { t: 1, c: [232, 205, 120] },
  ] as const;
  let i = 0;
  while (i < stops.length - 1 && t > stops[i + 1]!.t) i++;
  const a = stops[i]!;
  const b = stops[Math.min(i + 1, stops.length - 1)]!;
  const u = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  const mix = (x: number, y: number) => Math.round(x + (y - x) * u);
  return `rgb(${mix(a.c[0], b.c[0])},${mix(a.c[1], b.c[1])},${mix(a.c[2], b.c[2])})`;
}