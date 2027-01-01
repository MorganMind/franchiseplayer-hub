import type { PlayerDetail, ProspectSummary } from "./types";
import type { CompItem, ScoreBarRow } from "@fp/ui";

function defaultFrameForPositionGroup(pg: string): {
  heightIn: number;
  weightLb: number;
} {
  const g = pg.toUpperCase();
  if (g === "QB") return { heightIn: 75, weightLb: 221 };
  if (g === "RB") return { heightIn: 70, weightLb: 210 };
  if (g === "OT" || g === "IOL" || g === "OL" || g === "TE") {
    return { heightIn: 77, weightLb: 300 };
  }
  if (g === "IDL" || g === "DT") return { heightIn: 76, weightLb: 296 };
  if (g === "CB" || g === "S" || g === "DB") {
    return { heightIn: 72, weightLb: 195 };
  }
  return { heightIn: 72, weightLb: 235 };
}

export function formatProspectFrameLine(p: ProspectSummary): string {
  const defaults = defaultFrameForPositionGroup(p.positionGroup || p.position);
  const heightIn = p.heightIn ?? defaults.heightIn;
  const weightLb = p.weightLb ?? defaults.weightLb;
  return `${formatHeight(heightIn)} · ${Math.round(weightLb)} lbs`;
}

export function formatHeight(inches?: number): string {
  if (!inches) return "—";
  const ft = Math.floor(inches / 12);
  const inch = Math.round(inches % 12);
  return `${ft}'${inch}"`;
}

export function measScoreRows(player: PlayerDetail): ScoreBarRow[] {
  const fromApi = player.scores
    .filter((s) => !s.metricKey.startsWith("prod_"))
    .map((s) => ({
      key: s.metricKey,
      label: measLabel(s.metricKey),
      rawDisplay: formatRaw(s.metricKey, s.rawValue),
      score: s.score,
    }));
  if (fromApi.length) return fromApi;
  return fallbackMeas(player);
}

export function prodScoreRows(player: PlayerDetail): ScoreBarRow[] {
  const fromApi = player.scores
    .filter((s) => s.metricKey.startsWith("prod_"))
    .map((s) => ({
      key: s.metricKey,
      label: s.metricKey.replace("prod_", "").replace(/_/g, " "),
      rawDisplay: s.rawValue != null ? String(s.rawValue) : undefined,
      score: s.score,
    }));
  if (fromApi.length) return fromApi;
  if (player.slug === "marcus-ellison") return ELLISON_PROD;
  return [];
}

function fallbackMeas(player: PlayerDetail): ScoreBarRow[] {
  if (player.slug === "marcus-ellison") return ELLISON_MEAS;
  return Object.entries(player.measurables).map(([key, val]) => ({
    key,
    label: measLabel(key),
    rawDisplay: formatRaw(key, val),
    score: 70,
  }));
}

function measLabel(key: string): string {
  const m: Record<string, string> = {
    forty: "Long speed",
    ten_split: "Burst",
    vertical: "Explosion",
    three_cone: "Agility",
    bench: "Strength",
    size: "Size",
  };
  return m[key] ?? key;
}

function formatRaw(key: string, val?: number | null): string | undefined {
  if (val == null) return undefined;
  if (key === "forty" || key === "ten_split" || key === "three_cone") return `${val}s`;
  if (key === "vertical") return `${val}"`;
  return String(val);
}

export function compItems(player: PlayerDetail): CompItem[] {
  if (player.comps.length) {
    return player.comps.map((c, i) => {
      const metaParts = [
        c.draftYear ? `${c.draftYear} draft` : null,
        c.fvProjected != null
          ? `projected FV ${c.fvProjected.toFixed(1)}`
          : null,
        c.fvRealized != null &&
        c.fvProjected != null &&
        Math.abs(c.fvRealized - c.fvProjected) >= 4
          ? `realized FV ${c.fvRealized.toFixed(1)}`
          : null,
      ].filter(Boolean);
      return {
        slug: c.slug,
        fullName: c.fullName,
        meta: metaParts.length ? metaParts.join(" · ") : "Historical comp",
        similarityPct: c.similarityPct,
        avatarFill: ["#c99a6e", "#8a5e3c", "#e8c9a8"][i % 3],
      };
    });
  }
  if (player.slug === "marcus-ellison") return ELLISON_COMPS;
  return [];
}

export function heroMeas(player: PlayerDetail): { v: string; l: string }[] {
  const m = player.measurables;
  const rows: { v: string; l: string }[] = [];
  if (m.forty != null) rows.push({ v: m.forty.toFixed(2), l: "40 yd" });
  if (m.ten_split != null) rows.push({ v: String(m.ten_split), l: "10 split" });
  if (m.vertical != null) rows.push({ v: `${m.vertical}"`, l: "Vert" });
  if (player.slug === "marcus-ellison") {
    rows.push({ v: "14.5", l: "Sacks '25" }, { v: "19", l: "TFL '25" });
  }
  return rows;
}

export function scoutingBody(player: PlayerDetail): string {
  if (player.scoutingReport) return player.scoutingReport;
  if (player.slug === "marcus-ellison") return ELLISON_SCOUT;
  return "No scouting report on file yet.";
}

export function athleticRadar(player: PlayerDetail, meas: ScoreBarRow[]): number[] {
  const pick = (label: string) => meas.find((r) => r.label.toLowerCase().includes(label))?.score ?? 80;
  return [
    pick("speed") || pick("long"),
    pick("burst"),
    pick("explosion"),
    pick("agility"),
    pick("strength") || pick("size"),
  ];
}

const ELLISON_MEAS: ScoreBarRow[] = [
  { key: "forty", label: "Long speed", rawDisplay: "4.49s", score: 96 },
  { key: "ten", label: "Burst", rawDisplay: "1.56s", score: 97 },
  { key: "vert", label: "Explosion", rawDisplay: '39.5" / 10\'6"', score: 95 },
  { key: "3c", label: "Agility", rawDisplay: "6.98s 3C", score: 90 },
  { key: "bench", label: "Strength", rawDisplay: "24 reps", score: 80 },
  { key: "size", label: "Size", rawDisplay: '6\'4" / 254', score: 88 },
];

const ELLISON_PROD: ScoreBarRow[] = [
  { key: "sacks", label: "Sacks", rawDisplay: "14.5", score: 96 },
  { key: "tfl", label: "TFL", rawDisplay: "19.0", score: 95 },
  { key: "pr", label: "Pressure rate", rawDisplay: "17.2%", score: 93 },
  { key: "win", label: "Pass-rush win%", rawDisplay: "24%", score: 91 },
  { key: "run", label: "Run-stop%", rawDisplay: "8.1%", score: 78 },
  { key: "snaps", label: "Snaps", rawDisplay: "720", score: 70 },
];

const ELLISON_COMPS: CompItem[] = [
  { fullName: "Micah Parsons", meta: "2021 · realized FV 95", similarityPct: 94, avatarFill: "#c99a6e" },
  { fullName: "Montez Sweat", meta: "2019 · realized FV 82", similarityPct: 89, avatarFill: "#8a5e3c" },
  { fullName: "Will Anderson Jr.", meta: "2023 · realized FV 80", similarityPct: 86, avatarFill: "#e8c9a8" },
];

const ELLISON_SCOUT =
  "A rare size-speed edge with a first-step that shows up on tape as easily as in testing. Wins the corner with burst and bend, converts speed-to-power against tackles who overset, and the production matches the traits — 14.5 sacks and 19 TFL as a junior against SEC lines. Hand usage and counter rush are still developing; can be neutralized by quick game and gets washed out of some run fits. Projects as a Week-1 starting edge with Pro-Bowl upside if the pass-rush plan matures. The profile — frame, explosion, and production together — is the part that's hard to find.";