"use client";

import { useCallback, useEffect, useState } from "react";
import type { DraftOrderPick } from "@/lib/api";
import type { TeamDraftBoardEntry } from "@/lib/api";
import { fetchMockDraftBootstrapClient } from "@/lib/api-client";
import type { MockTeam } from "@/lib/mock-draft-engine";
import type { ProspectSummary } from "@/lib/types";
import { FpPageLoader } from "@/components/fp-page-loader";
import { MockDraftClient } from "./mock-draft-client";

function toMockTeams(
  teams: Awaited<ReturnType<typeof fetchMockDraftBootstrapClient>>["teams"],
): MockTeam[] {
  return teams.map((t) => ({
    id: t.id,
    abbr: t.abbr,
    name: t.name,
    logoUrl: t.logoUrl ?? null,
    draftOrderSlot: t.draftOrderSlot ?? null,
    needs: t.needs.map((n) => ({
      positionGroup: n.positionGroup,
      needScore: n.needScore,
    })),
  }));
}

export function MockDraftPageClient() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [prospects, setProspects] = useState<ProspectSummary[]>([]);
  const [teams, setTeams] = useState<MockTeam[]>([]);
  const [draftOrder, setDraftOrder] = useState<DraftOrderPick[]>([]);
  const [teamDraftBoards, setTeamDraftBoards] = useState<
    Record<string, TeamDraftBoardEntry[]>
  >({});
  const [teamBoardsComputedAt, setTeamBoardsComputedAt] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMockDraftBootstrapClient();
      setProspects(data.prospects);
      setTeams(toMockTeams(data.teams));
      setDraftOrder(data.draftOrder);
      setTeamDraftBoards(data.teamDraftBoards.byTeamId);
      setTeamBoardsComputedAt(data.teamDraftBoards.computedAt);
      if (
        data.prospects.length === 0 ||
        data.teams.length < 2 ||
        data.draftOrder.length === 0
      ) {
        setError(
          "Live draft data did not load. Check your connection and try again in a moment.",
        );
      }
    } catch {
      setError("Could not load the draft room. Try again in a moment.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <FpPageLoader
        variant="draft"
        caption="Loading draft room"
        sub="Prospects, teams, and pick order"
      />
    );
  }

  if (error && (prospects.length === 0 || draftOrder.length === 0)) {
    return (
      <div className="mx-auto mt-8 max-w-lg rounded-xl border border-[var(--fp-border)] bg-[var(--fp-panel)] p-8 text-center">
        <p className="text-sm text-[var(--fp-txt-muted)]">{error}</p>
        <button
          type="button"
          className="mt-4 rounded-lg border border-[var(--fp-gold-muted)] px-4 py-2 text-sm font-semibold text-[var(--fp-gold-bright)]"
          onClick={() => void load()}
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <MockDraftClient
      prospects={prospects}
      teams={teams}
      draftOrder={draftOrder}
      teamDraftBoards={teamDraftBoards}
      teamBoardsComputedAt={teamBoardsComputedAt}
    />
  );
}