import type { MockPick } from "./mock-draft-engine";
import type { TradeOffer } from "./draft-trade-types";
import { saveMockDraft, type SavedMockDraft } from "./api";

export async function persistMockDraftForShare(input: {
  picks: MockPick[];
  completedTrades: TradeOffer[];
  draftClassYear?: number | null;
  userTeamId?: string | null;
  userTeamAbbr?: string | null;
  grade?: number | null;
}): Promise<SavedMockDraft | null> {
  const accepted = input.completedTrades.filter((t) => t.state === "accepted");
  return saveMockDraft({
    userTeamId: input.userTeamId ?? null,
    userTeamAbbr: input.userTeamAbbr ?? null,
    draftClassYear: input.draftClassYear ?? null,
    picks: input.picks,
    trades: accepted,
    grade: input.grade ?? null,
  });
}