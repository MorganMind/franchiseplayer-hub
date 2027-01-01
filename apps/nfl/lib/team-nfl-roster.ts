import { positionGroupForPick } from "./mock-draft-positions";
import { formatHeight } from "./playerDisplay";

export type NflTeamRosterPlayer = {
  fullName: string;
  position?: string | null;
  positionGroup?: string | null;
  heightIn?: number | null;
  weightLb?: number | null;
  age?: number | null;
  contractYearsLeft?: number | null;
};

export type TeamNflRosterPayload = {
  teamAbbr: string;
  seasonYear: number | null;
  players: NflTeamRosterPlayer[];
};

export function rosterPlayerNeedGroup(p: NflTeamRosterPlayer): string {
  const pos = p.position ?? "";
  return positionGroupForPick(pos, p.positionGroup ?? undefined);
}

export function groupRosterByNeedGroup(
  players: NflTeamRosterPlayer[],
): Map<string, NflTeamRosterPlayer[]> {
  const map = new Map<string, NflTeamRosterPlayer[]>();
  for (const p of players) {
    const g = rosterPlayerNeedGroup(p);
    const list = map.get(g) ?? [];
    list.push(p);
    map.set(g, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.fullName.localeCompare(b.fullName));
  }
  return map;
}

export function formatRosterPlayerDetail(p: NflTeamRosterPlayer): string {
  const parts: string[] = [];
  if (p.position) parts.push(p.position);
  if (p.heightIn != null) parts.push(formatHeight(p.heightIn));
  if (p.weightLb != null) parts.push(`${Math.round(p.weightLb)} lbs`);
  if (p.age != null) parts.push(`${p.age} yr`);
  if (p.contractYearsLeft != null) {
    const y = p.contractYearsLeft;
    parts.push(`${y} yr${y === 1 ? "" : "s"} left`);
  }
  return parts.length ? parts.join(" · ") : "—";
}