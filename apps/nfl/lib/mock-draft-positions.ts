const TACKLE_POSITIONS = new Set(["OT", "LT", "RT", "T"]);
const INTERIOR_POSITIONS = new Set([
  "OG",
  "C",
  "G",
  "LG",
  "RG",
  "IOL",
  "OC",
  "IOZ",
  "IOG",
]);
const SAFETY_POSITIONS = new Set(["S", "FS", "SS", "SAF"]);
const EDGE_POSITIONS = new Set([
  "EC",
  "LE",
  "RE",
  "DE",
  "EDGE",
  "LEDG",
  "REDG",
  "LEDGE",
  "REDGE",
  "OLB",
  "RUSH",
]);
const IDL_POSITIONS = new Set(["DT", "NT", "IDL", "DL", "DL1T", "DL3T", "DL5T"]);

function compactPosition(position: string): string {
  return position.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Madden-style DL techniques (DL1T, DL 3T, …) before `DB` group routing. */
export function defensiveLineGroupFromPosition(
  position: string,
): "EDGE" | "IDL" | null {
  const p = compactPosition(position);
  if (!p) return null;
  if (EDGE_POSITIONS.has(p) || p.endsWith("EDGE")) return "EDGE";
  if (IDL_POSITIONS.has(p)) return "IDL";
  if (p.endsWith("1T") || p.endsWith("3T") || p.endsWith("5T")) return "IDL";
  if (p.startsWith("DL")) return "IDL";
  return null;
}

/** Tackle vs interior — `null` when position is not an OL code. */
export function offensiveLineGroupFromPosition(position: string): "OT" | "IOL" | null {
  const p = compactPosition(position);
  if (!p) return null;
  if (TACKLE_POSITIONS.has(p)) return "OT";
  if (INTERIOR_POSITIONS.has(p)) return "IOL";
  if (p === "OL") return "IOL";
  return null;
}

/** Corner vs safety — legacy `DB` group uses the specific position label. */
export function secondaryGroupFromPosition(position: string): "CB" | "S" {
  const p = position.trim().toUpperCase();
  if (SAFETY_POSITIONS.has(p)) return "S";
  return "CB";
}

export function positionGroupForPick(position: string, positionGroup?: string): string {
  const pos = position.trim().toUpperCase();
  const compact = compactPosition(position);
  const lineGroup = defensiveLineGroupFromPosition(position);
  if (lineGroup) return lineGroup;

  const olGroup = offensiveLineGroupFromPosition(position);
  if (olGroup) return olGroup;

  let grp = positionGroup?.trim().toUpperCase();
  if (grp === "OL") grp = offensiveLineGroupFromPosition(pos) ?? "IOL";
  if (grp === "DB") grp = secondaryGroupFromPosition(pos);
  if (grp === "DL") grp = defensiveLineGroupFromPosition(position) ?? "IDL";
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
    OC: "IOL",
    IOZ: "IOL",
    IOG: "IOL",
    CB: "CB",
    FS: "S",
    SS: "S",
    S: "S",
    SAF: "S",
    LB: "LB",
    EC: "EDGE",
    DL1T: "IDL",
    DL3T: "IDL",
    DL5T: "IDL",
  };
  return map[pos] ?? map[compact] ?? pos;
}