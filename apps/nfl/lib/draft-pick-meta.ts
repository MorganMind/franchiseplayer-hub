import type { DraftOrderPick } from "./api";
import type { DraftPickSlot } from "./mock-draft-engine";
import { PICKS_PER_ROUND } from "./mock-draft-engine";

/** NFL compensatory picks appear after the standard 32 slots in a round. */
export function isCompensatoryPickSlot(pickInRound: number | undefined): boolean {
  return pickInRound != null && pickInRound > PICKS_PER_ROUND;
}

export function draftPickSlotFromOrderRow(
  r: Pick<DraftOrderPick, "overallPick" | "round" | "pickInRound" | "teamAbbr">,
): DraftPickSlot {
  return {
    overall: r.overallPick,
    round: r.round,
    pickInRound: r.pickInRound,
    teamAbbr: r.teamAbbr,
    compensatory: isCompensatoryPickSlot(r.pickInRound),
  };
}