import type { MockTeam } from "./mock-draft-engine";

/** Per-team philosophy for one sim (stable); pick jitter is layered on top each selection. */
export type TeamDraftVariance = {
  seed: number;
  /** Added to round need blend weight (need-forward vs BPA-forward). */
  needWeightTilt: number;
  /** Scales talent layer before BPA weight (see TALENT_TILT_SPREAD). */
  talentTilt: number;
};

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NEED_TILT_SPREAD = 0.034;
const TALENT_TILT_SPREAD = 0.108;
const PICK_JITTER_BPA = 0.09;
const PICK_JITTER_NEED = 0.05;

export function createTeamVarianceProfiles(
  teams: MockTeam[],
  simSeed: number,
): Map<string, TeamDraftVariance> {
  const map = new Map<string, TeamDraftVariance>();
  for (const team of teams) {
    const seed = hashString(`${simSeed}:${team.id}:${team.abbr}`);
    const rng = mulberry32(seed);
    map.set(team.id, {
      seed,
      needWeightTilt: (rng() * 2 - 1) * NEED_TILT_SPREAD,
      talentTilt: (rng() * 2 - 1) * TALENT_TILT_SPREAD,
    });
  }
  return map;
}

/** Per-pick noise on BPA vs need terms (same team, different each selection). */
export function pickTermJitter(
  variance: TeamDraftVariance | undefined,
  pickIndex: number,
  channel: "bpa" | "need",
): number {
  if (!variance) return 0;
  const salt = channel === "bpa" ? 11 : 29;
  const rng = mulberry32(variance.seed ^ Math.imul(pickIndex + 1, salt));
  const spread = channel === "bpa" ? PICK_JITTER_BPA : PICK_JITTER_NEED;
  return (rng() * 2 - 1) * spread;
}

export function applyTalentTilt(baseTalent: number, variance?: TeamDraftVariance): number {
  const tilt = variance?.talentTilt ?? 0;
  return baseTalent * (1 + tilt);
}