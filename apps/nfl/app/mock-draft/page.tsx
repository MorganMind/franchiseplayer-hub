import { getNflDraftOrder, getNflTeams, getProspects, getTeamDraftBoards } from "@/lib/api";
import { MockDraftClient } from "./mock-draft-client";

export default async function MockDraftPage() {
  const [prospects, teams, draftOrder, teamDraftBoards] = await Promise.all([
    getProspects(),
    getNflTeams(),
    getNflDraftOrder(),
    getTeamDraftBoards(),
  ]);

  return (
    <MockDraftClient
      prospects={prospects}
      teams={teams}
      draftOrder={draftOrder}
      teamDraftBoards={teamDraftBoards.byTeamId}
      teamBoardsComputedAt={teamDraftBoards.computedAt}
    />
  );
}