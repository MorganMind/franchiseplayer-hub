const TACKLE_POSITIONS = new Set(["OT", "LT", "RT", "T"]);
const INTERIOR_POSITIONS = new Set(["OG", "C", "G", "LG", "RG", "IOL"]);
const SAFETY_POSITIONS = new Set(["S", "FS", "SS", "SAF"]);

/** Tackle vs interior — legacy `OL` group uses the specific position label. */
export function offensiveLineGroupFromPosition(position: string): "OT" | "IOL" {
  const p = position.trim().toUpperCase();
  if (TACKLE_POSITIONS.has(p)) return "OT";
  if (INTERIOR_POSITIONS.has(p)) return "IOL";
  return "IOL";
}

/** Corner vs safety — legacy `DB` group uses the specific position label. */
export function secondaryGroupFromPosition(position: string): "CB" | "S" {
  const p = position.trim().toUpperCase();
  if (SAFETY_POSITIONS.has(p)) return "S";
  return "CB";
}

export function positionGroupForPick(position: string, positionGroup?: string): string {
  const pos = position.trim().toUpperCase();
  let grp = positionGroup?.trim().toUpperCase();
  if (grp === "OL") grp = offensiveLineGroupFromPosition(pos);
  if (grp === "DB") grp = secondaryGroupFromPosition(pos);
  if (grp) return grp;

  const map: Record<string, string> = {
    QB: "QB",
    RB: "RB",
    WR: "WR",
    TE: "TE",
    EDGE: "EDGE",
    DE: "EDGE",
    OLB: "EDGE",
    DT: "IDL",
    NT: "IDL",
    OT: "OT",
    LT: "OT",
    RT: "OT",
    T: "OT",
    OG: "IOL",
    C: "IOL",
    G: "IOL",
    LG: "IOL",
    RG: "IOL",
    IOL: "IOL",
    CB: "CB",
    FS: "S",
    SS: "S",
    S: "S",
    SAF: "S",
    LB: "LB",
  };
  return map[pos] ?? pos;
}