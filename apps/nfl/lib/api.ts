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

export type DirectoryAlumniCard = {
  id: string;
  slug: string;
  fullName: string;
  position: string;
  positionGroup?: string;
  school?: string | null;
  draftYear?: number | null;
  headshotUrl?: string | null;
  fvProjected?: number | null;
  status?: string;
};

export type PlayersDirectoryFeatured = {
  topProspects: ProspectSummary[];
  eliteAlumni: DirectoryAlumniCard[];
};

export async function getPlayersDirectoryFeatured(): Promise<PlayersDirectoryFeatured> {
  const remote = await fetchJson<PlayersDirectoryFeatured>("/nfl/players/directory-featured");
  if (remote?.topProspects?.length) {
    return {
      topProspects: dedupeProspects(remote.topProspects),
      eliteAlumni: remote.eliteAlumni ?? [],
    };
  }
  const board = await getProspects();
  return { topProspects: board.slice(0, 15), eliteAlumni: [] };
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

const playerClientInflight = new Map<string, Promise<PlayerDetail | null>>();
const playerClientCache = new Map<string, PlayerDetail | null>();

async function loadPlayerClient(slug: string): Promise<PlayerDetail | null> {
  try {
    const res = await fetch(`${API_BASE}/nfl/players/${slug}`);
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: PlayerDetail };
    return (body.data ?? body) as PlayerDetail;
  } catch {
    return null;
  }
}

/** Client-side fetch (no Next cache options) — e.g. draft room preview modal. */
export async function fetchPlayerClient(slug: string): Promise<PlayerDetail | null> {
  if (playerClientCache.has(slug)) {
    return playerClientCache.get(slug) ?? null;
  }
  let inflight = playerClientInflight.get(slug);
  if (!inflight) {
    inflight = loadPlayerClient(slug).then((p) => {
      playerClientCache.set(slug, p);
      playerClientInflight.delete(slug);
      return p;
    });
    playerClientInflight.set(slug, inflight);
  }
  return inflight;
}

/** Warm cache before opening the preview modal (e.g. hover on details). */
export function prefetchPlayerClient(slug: string): void {
  void fetchPlayerClient(slug);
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