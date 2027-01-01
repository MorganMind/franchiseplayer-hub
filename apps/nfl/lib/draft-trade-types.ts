import type { DraftChartId } from "./draft-charts";

export type CpuTradeFrequency = "off" | "real" | "freq";

/** CPU move-up package shapes ({@link buildCpuGivePackageForTarget}). */
export type CpuOfferPackageStyle =
  | "sequential"
  | "staggered"
  | "future_lean"
  | "sparse_current";

export type TradeCounterProposal = {
  userGives: TradePickAsset[];
  userGets: TradePickAsset[];
};

export type TradeOfferState =
  | "offered"
  | "countered"
  | "accepted"
  | "declined"
  | "expired";

export type GmTone = "eager" | "firm" | "testy" | "last_call";

export type TradeMessageKind =
  | "offer"
  | "counter"
  | "accept"
  | "decline"
  | "line";

export type TradeMessageAuthor = "gm_team" | "you";

export type TradePickAsset = {
  kind: "pick";
  overall: number;
  round: number;
  /** 0 = current draft year (default). */
  yearsOut?: number;
  ownerAbbr: string;
};

export type TradePlayerAsset = {
  kind: "player";
  slug: string;
  name: string;
  position: string;
  ownerAbbr: string;
};

export type TradeAsset = TradePickAsset | TradePlayerAsset;

export type TradeEngineSnapshot = {
  chart: DraftChartId;
  /** Total chart points the offering CPU gives (their POV `give`). */
  their_value: number;
  /** Total chart points the CPU receives (`get`, usually your pick). */
  your_value: number;
  /** their_value - your_value from CPU POV; positive means CPU wins chart. */
  margin: number;
  accept_prob: number;
  chasing_player_id: string | null;
  chasing_player_name?: string | null;
  chasing_position?: string | null;
  tone: GmTone;
  /** Engine-only flags (no LLM). */
  interesting?: boolean;
  package_style?: CpuOfferPackageStyle;
};

export type TradeMessage = {
  id: string;
  author: TradeMessageAuthor;
  kind: TradeMessageKind;
  body: string;
  tone: GmTone;
  created_at: string;
};

export type TradeOffer = {
  id: string;
  draft_id: string;
  /** Mock draft class year (for future-pick labels in UI + GM copy). */
  draftClassYear?: number;
  from_team: string;
  to_team: string;
  /** Offering team sends these assets. */
  give: TradeAsset[];
  /** Offering team receives (user gives these). */
  get: TradeAsset[];
  engine: TradeEngineSnapshot;
  state: TradeOfferState;
  /** Pick index in draft order this offer targets (user's slot). */
  target_pick_index: number;
  negotiation_round: number;
  thread: TradeMessage[];
  expires_at_pick_index?: number | null;
  /** User-built offer in the trade panel (not a CPU opening package). */
  initiatedBy?: "cpu" | "user";
};

export type TradeResolution =
  | { outcome: "accept"; offer: TradeOffer }
  | { outcome: "reject"; offer: TradeOffer; tone: GmTone }
  | { outcome: "cpu_counter"; offer: TradeOffer; cpu_min_give: TradeAsset[] };

export const MAX_TRADE_NEGOTIATION_ROUNDS = 3;