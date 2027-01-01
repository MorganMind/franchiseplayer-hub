import type {
  DraftOrderPick,
  NflTeamSummary,
  SavedMockDraft,
  TeamDraftBoardsPayload,
} from "./api";
import type { TeamNflRosterPayload } from "./team-nfl-roster";
import { dedupeProspects } from "./dedupe-prospects";
import type { ProspectSummary } from "./types";
import type { PlayerDetail } from "./types";
import type { PlayersDirectoryFeatured } from "./api";

/** Browser-safe API root (set at build for production Firebase). */
export function apiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_FP_API_URL?.replace(/\/$/, "") ??
    "http://localhost:8000/api/v1"
  );
}

async function fetchJsonClient<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${apiBaseUrl()}${path}`, {
      credentials: "omit",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: T };
    return (body.data ?? body) as T;
  } catch {
    return null;
  }
}

export async function fetchProspectsClient(): Promise<ProspectSummary[]> {
  const remote = await fetchJsonClient<ProspectSummary[]>("/nfl/prospects?sort=board");
  return remote?.length ? dedupeProspects(remote) : [];
}

export async function fetchNflTeamsClient(): Promise<NflTeamSummary[]> {
  return (await fetchJsonClient<NflTeamSummary[]>("/nfl/teams")) ?? [];
}

export const getNflTeams = fetchNflTeamsClient;

export async function getMockDraft(draftId: string): Promise<SavedMockDraft | null> {
  return fetchJsonClient<SavedMockDraft>(
    `/nfl/mock/${encodeURIComponent(draftId)}`,
  );
}

const rosterInflight = new Map<string, Promise<TeamNflRosterPayload | null>>();
const rosterCache = new Map<string, TeamNflRosterPayload | null>();

export async function fetchTeamNflRosterClient(
  teamAbbr: string,
  opts?: { draftYear?: number | null },
): Promise<TeamNflRosterPayload | null> {
  const key = teamAbbr.trim().toUpperCase();
  if (!key) return null;
  const draftYear = opts?.draftYear;
  const cacheKey =
    draftYear != null && draftYear > 1900 ? `${key}:${draftYear}` : key;
  if (rosterCache.has(cacheKey)) return rosterCache.get(cacheKey) ?? null;
  let inflight = rosterInflight.get(cacheKey);
  if (!inflight) {
    const q =
      draftYear != null && draftYear > 1900
        ? `?draftYear=${encodeURIComponent(String(draftYear))}`
        : "";
    inflight = fetchJsonClient<TeamNflRosterPayload>(
      `/nfl/teams/${encodeURIComponent(key)}/roster${q}`,
    ).then((data) => {
      rosterCache.set(cacheKey, data);
      rosterInflight.delete(cacheKey);
      return data;
    });
    rosterInflight.set(cacheKey, inflight);
  }
  return inflight;
}

export async function fetchNflDraftOrderClient(): Promise<DraftOrderPick[]> {
  return (await fetchJsonClient<DraftOrderPick[]>("/nfl/draft-order")) ?? [];
}

export async function fetchTeamDraftBoardsClient(
  draftYear?: number,
): Promise<TeamDraftBoardsPayload> {
  const q = draftYear != null ? `?draft_year=${draftYear}` : "";
  return (
    (await fetchJsonClient<TeamDraftBoardsPayload>(`/nfl/team-draft-boards${q}`)) ?? {
      draftClassYear: null,
      computedAt: null,
      byTeamId: {},
    }
  );
}

export async function fetchPlayersDirectoryFeaturedClient(): Promise<PlayersDirectoryFeatured> {
  const remote = await fetchJsonClient<PlayersDirectoryFeatured>(
    "/nfl/players/directory-featured",
  );
  if (remote?.topProspects?.length) {
    return {
      topProspects: dedupeProspects(remote.topProspects),
      eliteAlumni: remote.eliteAlumni ?? [],
    };
  }
  const board = await fetchProspectsClient();
  return { topProspects: board.slice(0, 15), eliteAlumni: [] };
}

export type MockDraftBootstrap = {
  prospects: ProspectSummary[];
  teams: NflTeamSummary[];
  draftOrder: DraftOrderPick[];
  teamDraftBoards: TeamDraftBoardsPayload;
};

export async function fetchMockDraftBootstrapClient(): Promise<MockDraftBootstrap> {
  const [prospects, teams, draftOrder, teamDraftBoards] = await Promise.all([
    fetchProspectsClient(),
    fetchNflTeamsClient(),
    fetchNflDraftOrderClient(),
    fetchTeamDraftBoardsClient(),
  ]);
  return { prospects, teams, draftOrder, teamDraftBoards };
}

const playerClientInflight = new Map<string, Promise<PlayerDetail | null>>();
const playerClientCache = new Map<string, PlayerDetail | null>();

export async function fetchPlayerDetailClient(slug: string): Promise<PlayerDetail | null> {
  if (playerClientCache.has(slug)) {
    return playerClientCache.get(slug) ?? null;
  }
  let inflight = playerClientInflight.get(slug);
  if (!inflight) {
    inflight = fetchJsonClient<PlayerDetail>(`/nfl/players/${encodeURIComponent(slug)}`).then(
      (p) => {
        playerClientCache.set(slug, p);
        playerClientInflight.delete(slug);
        return p;
      },
    );
    playerClientInflight.set(slug, inflight);
  }
  return inflight;
}