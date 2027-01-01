import type { PlayerDetail } from "@/lib/types";
import {
  frameChartForPosition,
  massSpeedChartForPosition,
} from "@/lib/frameByPosition";
import {
  athleticRadar,
  compItems,
  measScoreRows,
  prodScoreRows,
} from "@/lib/playerDisplay";

export type PlayerProfileRenderProps = {
  slug: string;
  player: PlayerDetail;
  fv: number;
  measRows: ReturnType<typeof measScoreRows>;
  prodRows: ReturnType<typeof prodScoreRows>;
  comps: ReturnType<typeof compItems>;
  radar: ReturnType<typeof athleticRadar>;
  pg: string;
  forty: number;
  weight: number;
  heightIn: number;
  frameChart: ReturnType<typeof frameChartForPosition>;
  massSpeedChart: ReturnType<typeof massSpeedChartForPosition>;
};

export function buildPlayerProfileRenderProps(
  player: PlayerDetail,
  slug: string,
): PlayerProfileRenderProps {
  const fv = player.fv.projected ?? (slug === "marcus-ellison" ? 91 : 0);
  const measRows = measScoreRows(player);
  const prodRows = prodScoreRows(player);
  const comps = compItems(player);
  const radar = athleticRadar(player, measRows);
  const pg = player.positionGroup ?? player.position ?? "DB";
  const forty = player.measurables.forty ?? (slug === "marcus-ellison" ? 4.49 : 4.7);
  const weight =
    player.weightLb ??
    (pg === "QB"
      ? 221
      : pg === "OT" || pg === "IOL" || pg === "OL" || pg === "IDL"
        ? 300
        : pg === "CB" || pg === "S" || pg === "DB"
          ? 195
          : 235);
  const heightIn =
    player.heightIn ??
    (pg === "QB"
      ? 75
      : pg === "OT" || pg === "IOL" || pg === "OL" || pg === "TE"
        ? 77
        : pg === "RB"
          ? 70
          : 72);
  const frameChart = frameChartForPosition(pg, heightIn, weight);
  const massSpeedChart = massSpeedChartForPosition(pg, weight, forty);

  return {
    slug,
    player,
    fv,
    measRows,
    prodRows,
    comps,
    radar,
    pg,
    forty,
    weight,
    heightIn,
    frameChart,
    massSpeedChart,
  };
}