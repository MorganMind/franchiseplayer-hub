const BRONZE = [90, 76, 42] as const;
const GOLD = [201, 168, 76] as const;
const PALE = [245, 231, 184] as const;

function lerp(a: readonly number[], b: readonly number[], t: number): number[] {
  return a.map((x, i) => x + (b[i]! - x) * t);
}

function toHex(c: number[]): string {
  return (
    "#" +
    c
      .map((x) => Math.round(x).toString(16).padStart(2, "0"))
      .join("")
  );
}

/** Mockup ramp: bronze → gold → pale (0–100). */
export function goldRampHex(p: number): string {
  const t = Math.max(0, Math.min(100, p)) / 100;
  if (t < 0.5) return toHex(lerp(BRONZE, GOLD, t / 0.5));
  return toHex(lerp(GOLD, PALE, (t - 0.5) / 0.5));
}

export function goldBarGradient(score: number): string {
  const a = goldRampHex(score - 25);
  const b = goldRampHex(score);
  return `linear-gradient(90deg, ${a}, ${b})`;
}

/** @deprecated use goldRampHex */
export function goldForScore(score: number): string {
  return goldRampHex(score);
}