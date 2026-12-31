import type {
  TradeMessageAuthor,
  TradeMessageKind,
  TradeOffer,
  GmTone,
} from "./draft-trade-types";
import { formatTradeAsset, resolveDraftClassYear } from "./draft-trade-display";

function giveSummary(offer: TradeOffer): string {
  const year = resolveDraftClassYear(undefined, offer);
  return offer.give.map((a) => formatTradeAsset(a, year)).join(", ");
}

function getSummary(offer: TradeOffer): string {
  const year = resolveDraftClassYear(undefined, offer);
  return offer.get.map((a) => formatTradeAsset(a, year)).join(", ");
}

function userSendSummary(offer: TradeOffer): string {
  const year = resolveDraftClassYear(undefined, offer);
  return offer.get.map((a) => formatTradeAsset(a, year)).join(", ");
}

function userReceiveSummary(offer: TradeOffer): string {
  const year = resolveDraftClassYear(undefined, offer);
  return offer.give.map((a) => formatTradeAsset(a, year)).join(", ");
}

function chaseLine(offer: TradeOffer): string {
  const n = offer.engine.chasing_player_name;
  const pos = offer.engine.chasing_position;
  if (!n) return "";
  return pos
    ? ` I'm coming up for ${pos} ${n.split(" ").slice(-1)[0]}.`
    : ` I need ${n} on the board.`;
}

const FIRST_OFFER_TEMPLATES: Record<"eager" | "firm" | "last_call", string[]> = {
  eager: [
    "{from}: I'll send {give} to move up to {get}.{chase} Let's get this done before the board turns.",
    "{from}: Real talk — {give} for your {get}.{chase} My guy won't last much longer.",
  ],
  firm: [
    "{from}: Opening offer — {give} for {get}.{chase}",
    "{from}: First proposal: {give} to jump to {get}.{chase}",
    "{from}: We'd send {give} for {get}.{chase} Chart says that's fair.",
  ],
  last_call: [
    "{from}: Clock's ticking — {give} for {get} stands if you want it.{chase}",
    "{from}: Last call. {give} for {get} before you pick.",
  ],
};

const GM_COUNTER_TEMPLATES: Record<GmTone, string[]> = {
  eager: [
    "{from}: I can stretch to {give} for {get}.{chase} That's my best move-up price.",
  ],
  firm: [
    "{from}: I hear you. Best I can do is {give} for {get}.{chase}",
    "{from}: Counter — {give} for {get}.{chase}",
  ],
  testy: [
    "{from}: That's not in the ballpark. Best I had was {give} for {get}.",
    "{from}: I can't get there. {give} for {get} is where I'm at.",
  ],
  last_call: [
    "{from}: Final number — {give} for {get}.{chase}",
  ],
};

const USER_OFFER_LINES = [
  "I'd listen on this pick — {send} if you're sending {receive}.",
  "Shopping the slot. I need {receive} to move off {send}.",
];

const USER_COUNTER_LINES = [
  "Need more than that — {receive} for {send}.",
  "Counter: {receive} if I give up {send}.",
];

const USER_ACCEPT_LINES = [
  "Deal — {receive} for {send}.",
  "We're good. {receive} for {send}.",
];

const USER_DECLINE_LINES = [
  "Passing on this one.",
  "Not for me — I'll keep the pick.",
];

const GM_ACCEPT_LINES = [
  "Deal. {get} is yours — good luck with the board.",
  "We're good. I'll take {get}, you take {give}.",
];

const GM_DECLINE_LINES = [
  "All right, I'll pivot. Good luck at {get}.",
  "Fair enough — I'm out.",
];

function pickTemplate(list: string[], offer: TradeOffer): string {
  const idx =
    offer.id.split("").reduce((s, c) => s + c.charCodeAt(0), 0) % list.length;
  return list[idx];
}

function fillGm(tpl: string, offer: TradeOffer): string {
  return tpl
    .replaceAll("{from}", offer.from_team)
    .replaceAll("{give}", giveSummary(offer))
    .replaceAll("{get}", getSummary(offer))
    .replaceAll("{chase}", chaseLine(offer));
}

function fillUser(tpl: string, offer: TradeOffer): string {
  return tpl
    .replaceAll("{send}", userSendSummary(offer))
    .replaceAll("{receive}", userReceiveSummary(offer));
}

function firstOfferTone(tone: GmTone): keyof typeof FIRST_OFFER_TEMPLATES {
  if (tone === "eager") return "eager";
  if (tone === "last_call") return "last_call";
  return "firm";
}

export function renderTradeMessage(
  offer: TradeOffer,
  kind: TradeMessageKind,
  tone: GmTone,
  author: TradeMessageAuthor = "gm_team",
): string {
  if (author === "you") {
    if (kind === "accept") {
      return fillUser(pickTemplate(USER_ACCEPT_LINES, offer), offer);
    }
    if (kind === "decline") {
      return pickTemplate(USER_DECLINE_LINES, offer);
    }
    if (kind === "counter" || kind === "offer") {
      return fillUser(pickTemplate(USER_COUNTER_LINES, offer), offer);
    }
    if (kind === "line") {
      return fillUser(pickTemplate(USER_OFFER_LINES, offer), offer);
    }
    return fillUser(pickTemplate(USER_COUNTER_LINES, offer), offer);
  }

  if (kind === "accept") {
    return fillGm(pickTemplate(GM_ACCEPT_LINES, offer), offer);
  }
  if (kind === "decline") {
    return fillGm(pickTemplate(GM_DECLINE_LINES, offer), offer);
  }
  if (kind === "counter") {
    const list = GM_COUNTER_TEMPLATES[tone] ?? GM_COUNTER_TEMPLATES.firm;
    return fillGm(pickTemplate(list, offer), offer);
  }
  if (kind === "offer") {
    const t = firstOfferTone(tone === "testy" ? "firm" : tone);
    return fillGm(pickTemplate(FIRST_OFFER_TEMPLATES[t], offer), offer);
  }
  if (tone === "last_call") {
    return fillGm(pickTemplate(FIRST_OFFER_TEMPLATES.last_call, offer), offer);
  }
  return fillGm(pickTemplate(FIRST_OFFER_TEMPLATES.firm, offer), offer);
}