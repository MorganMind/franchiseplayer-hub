/** Shared 7-on-7 style alignment for lobby + draft room depth charts. */

import {
  formatPlayerLastName,
  formatPlayerName,
  formatPlayerNameBrief,
} from "./decode-html-entities";

export const DL_GAP = 13;
export const DL_ARM = 1.5 * DL_GAP;
export const OL_STEP = (2 * DL_ARM) / 4;
const FIELD_REF_W = 300;
/** ~4px more gap between adjacent OL centers on a ~300px-wide field (percent coords). */
export const OL_EXTRA = (4 / FIELD_REF_W) * 100;
/** WR2 inset toward WR1 (~5px on ref field width). */
const WR2_TOWARD_WR1 = (5 / FIELD_REF_W) * 100;
/** ~10px more gap between adjacent D-line centers on a ~300px-wide field (percent coords). */
const DL_EXTRA = (10 / FIELD_REF_W) * 100;
const DL_SLOT_GAP = DL_GAP + DL_EXTRA;

/** RT y=60, WR3 y=68 — TE sits between vertically on the right. */
const TE_Y = 64;

export type FormationSlot = {
  pos: string;
  nm: string;
  x: number;
  y: number;
  need: string;
};

export const OFF_FORMATION: FormationSlot[] = [
  { pos: "WR", nm: "WR1", x: 8, y: 60, need: "WR" },
  { pos: "WR", nm: "WR3", x: 92, y: 68, need: "WR" },
  { pos: "WR", nm: "WR2", x: 8 + OL_STEP - WR2_TOWARD_WR1, y: 68, need: "WR" },
  { pos: "LT", nm: "LT", x: 50 - DL_ARM - 2 * OL_EXTRA, y: 60, need: "OT" },
  { pos: "LG", nm: "LG", x: 50 - OL_STEP - OL_EXTRA, y: 60, need: "IOL" },
  { pos: "C", nm: "C", x: 50, y: 60, need: "IOL" },
  { pos: "RG", nm: "RG", x: 50 + OL_STEP + OL_EXTRA, y: 60, need: "IOL" },
  { pos: "RT", nm: "RT", x: 50 + DL_ARM + 2 * OL_EXTRA, y: 60, need: "OT" },
  { pos: "TE", nm: "TE", x: 50 + DL_ARM + 2 * OL_EXTRA + OL_STEP, y: TE_Y, need: "TE" },
  { pos: "QB", nm: "QB", x: 50, y: 75, need: "QB" },
  { pos: "RB", nm: "RB", x: 50, y: 89, need: "RB" },
];

/** Two edges, two interior DL — even spacing on the line. */
export const DEF_FORMATION: FormationSlot[] = [
  { pos: "FS", nm: "FS", x: 38, y: 7, need: "S" },
  { pos: "SS", nm: "SS", x: 62, y: 7, need: "S" },
  { pos: "CB", nm: "CB1", x: 8, y: 40, need: "CB" },
  { pos: "CB", nm: "CB2", x: 92, y: 40, need: "CB" },
  { pos: "LB", nm: "LB1", x: 28, y: 26, need: "LB" },
  { pos: "LB", nm: "MLB", x: 50, y: 22, need: "LB" },
  { pos: "LB", nm: "LB2", x: 72, y: 26, need: "LB" },
  { pos: "EDGE", nm: "LE", x: 50 - 1.5 * DL_SLOT_GAP, y: 41, need: "EDGE" },
  { pos: "DT", nm: "DT1", x: 50 - 0.5 * DL_SLOT_GAP, y: 41, need: "IDL" },
  { pos: "DT", nm: "DT2", x: 50 + 0.5 * DL_SLOT_GAP, y: 41, need: "IDL" },
  { pos: "EDGE", nm: "RE", x: 50 + 1.5 * DL_SLOT_GAP, y: 41, need: "EDGE" },
];

function isOffensiveLineNeed(need: string): boolean {
  return need === "OT" || need === "IOL";
}

/** Name under a drafted pick on the depth chart. */
export function depthChartPickLabel(
  slot: Pick<FormationSlot, "nm" | "need">,
  fullName: string,
): string {
  if (isOffensiveLineNeed(slot.need)) return formatPlayerLastName(fullName);
  if (slot.nm === "QB" || slot.nm === "RB") return formatPlayerName(fullName);
  return formatPlayerNameBrief(fullName);
}

export function depthChartSlotWideCaption(slot: Pick<FormationSlot, "nm">): boolean {
  return slot.nm === "QB" || slot.nm === "RB";
}

/** Caption under the circle: CB1 → CB, CB2 → CB2, LE → LE, … */
export function formationSlotCaption(nm: string): string {
  const numbered = /^([A-Za-z]+)(\d+)$/.exec(nm);
  if (numbered) {
    const letters = numbered[1]!.toUpperCase();
    const n = numbered[2]!;
    if (n === "1") return letters;
    return `${letters}${n}`;
  }
  return nm;
}