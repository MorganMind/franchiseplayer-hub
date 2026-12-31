import type { HistoricalPlayerSummary } from "./historical";
import type { PlayerDetail, ProspectSummary } from "./types";
import { dedupeProspects } from "./dedupe-prospects";
import { sampleBoard, samplePlayer } from "./sample";

const API_BASE =
  process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
  "http://localhost:8000/api/v1";

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      next: { revalidate: 60 },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: T };
    return (body.data ?? body) as T;
  } catch {
    return null;
  }
}

export type NflTeamNeed = { positionGroup: string; needScore: number };

export type NflTeamSummary = {
  id: string;
  abbr: string;
  name: string;
  draftOrderSlot?: number | null;
  draftOrderYear?: number | null;
  logoUrl?: string | null;
  needs: NflTeamNeed[];
};

export type DraftOrderPick = {
  overallPick: number;
  round: number;
  pickInRound: number;
  teamAbbr: string;
  fromTeamAbbr?: string | null;
  draftYear?: number;
  fetchedAt?: string | null;
};

export async function getProspects(): Promise<ProspectSummary[]> {
  const remote = await fetchJson<ProspectSummary[]>("/nfl/prospects?sort=board");
  if (remote?.length) return dedupeProspects(remote);
  return sampleBoard();
}

export async function getNflTeams(): Promise<NflTeamSummary[]> {
  const remote = await fetchJson<NflTeamSummary[]>("/nfl/teams");
  return remote ?? [];
}

export async function getNflDraftOrder(): Promise<DraftOrderPick[]> {
  const remote = await fetchJson<DraftOrderPick[]>("/nfl/draft-order");
  return remote ?? [];
}

export type TeamDraftBoardEntry = {
  slug: string;
  fullName: string;
  position: string;
  teamRank: number;
  score: number;
  consensusRank: number | null;
};

export type TeamDraftBoardsPayload = {
  draftClassYear: number | null;
  computedAt: string | null;
  byTeamId: Record<string, TeamDraftBoardEntry[]>;
};

export async function getTeamDraftBoards(
  draftYear?: number,
): Promise<TeamDraftBoardsPayload> {
  const q = draftYear != null ? `?draft_year=${draftYear}` : "";
  const remote = await fetchJson<TeamDraftBoardsPayload>(`/nfl/team-draft-boards${q}`);
  return (
    remote ?? {
      draftClassYear: null,
      computedAt: null,
      byTeamId: {},
    }
  );
}

export async function getPlayer(slug: string): Promise<PlayerDetail | null> {
  const remote = await fetchJson<PlayerDetail>(`/nfl/players/${slug}`);
  return remote ?? samplePlayer(slug);
}

export function cardImageUrl(slug: string): string {
  return `${API_BASE}/nfl/players/${slug}/card.png`;
}

export type PlayerSearchResult = HistoricalPlayerSummary & {
  slug?: string | null;
  status?: string | null;
  fvProjected?: number | null;
};

export async function searchPlayers(
  query: string,
  status?: "historical" | "prospect" | "nfl_roster",
): Promise<PlayerSearchResult[]> {
  const q = encodeURIComponent(query.trim());
  if (q.length < 2) return [];
  const statusParam = status ? `&status=${status}` : "";
  const remote = await fetchJson<PlayerSearchResult[]>(
    `/nfl/players/search?q=${q}${statusParam}`,
  );
  return remote ?? [];
}

/** @deprecated use searchPlayers */
export async function searchHistoricalPlayers(
  query: string,
): Promise<HistoricalPlayerSummary[]> {
  return searchPlayers(query, "historical");
}

export async function resolvePlayerSlug(id: string): Promise<string | null> {
  const data = await fetchJson<{ slug: string }>(`/nfl/players/id/${id}`);
  return data?.slug ?? null;
}