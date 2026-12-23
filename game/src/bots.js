// BotArena reference bots — every one deterministic: no Math.random, no Date, no network.
// A bot is a module like { id, name, bid(view) -> integer|null } where `view` is the visible
// state the engine passes on every order:
//   size        the order's capacity need (1..5)
//   ceiling     the most points the order pays (8..28)
//   capacity    the bot's own remaining capacity (starts each leg at 24)
//   ordersLeft  how many orders come after this one in the leg
//   score       the bot's own running score in the leg
//   orderIndex  1..30, the order's position
//   leg         1 or 2
//   seat        'a' or 'b' this leg
// bid returns one hidden integer bid, or null to pass. The engine checks validity:
// a bid counts only above cost (3 per unit, so above 3*size), not above the ceiling,
// and with capacity >= size.

// COST_PER_UNIT is defined by the engine (3 points per unit)
// Floor bid that is ever valid for a view, or null when nothing can be valid.
function floorBid(view) {
  const cost = window.COST_PER_UNIT * view.size;
  if (view.capacity < view.size) return null;
  if (view.ceiling <= cost) return null;
  return cost + 1;
}

// ---------------------------------------------------------------- Sprint

/** Sprint bids low to win volume: always the floor bid while capacity lasts. */
window.botSprint = {
  id: 'sprint',
  name: 'Sprint',
  kind: 'bids low to win volume',
  bid(view) {
    return floorBid(view);
  },
};

// ---------------------------------------------------------------- Marge

/** Marge bids for margin: asks for about half the order's possible profit, wins only when the rival bids higher. */
window.botMarge = {
  id: 'marge',
  name: 'Marge',
  kind: 'bids for margin, wins only unopposed or over high rivals',
  bid(view) {
    if (view.capacity < view.size) return null;
    const cost = window.COST_PER_UNIT * view.size;
    if (view.ceiling <= cost) return null;
    const room = view.ceiling - cost;
    const want = cost + Math.max(2, Math.round(room * 0.5));
    return Math.min(view.ceiling, want);
  },
};

// ---------------------------------------------------------------- Taktik

/**
 * Taktik adapts to its remaining capacity and the orders left: it budgets capacity across the
 * rest of the leg. With capacity to spare it bids the floor; as capacity tightens it bids
 * higher, until it only takes an order unopposed. Shared by versions X and Y.
 */
function makeTaktik(id, name, kind, unitsPerOrder, marginCapRatio) {
  return {
    id,
    name,
    kind,
    bid(view) {
      if (view.capacity < view.size) return null;
      const cost = window.COST_PER_UNIT * view.size;
      if (view.ceiling <= cost) return null;
      const ordersAhead = Math.max(1, view.ordersLeft + 1);
      const budget = view.capacity / (unitsPerOrder * ordersAhead);
      if (budget >= 1) return cost + 1;
      const room = view.ceiling - cost - 1;
      const scarcity = 1 - budget;
      let bid = cost + 1 + Math.floor(scarcity * room);
      if (marginCapRatio < 1) {
        const cap = cost + Math.max(1, Math.round(room * marginCapRatio));
        bid = Math.min(bid, cap);
      }
      return Math.min(view.ceiling, Math.max(cost + 1, bid));
    },
  };
}

// The shipped Taktik: even 3-units-per-order budget, no margin cap.
window.botTaktik = makeTaktik('taktik', 'Taktik', 'adapts to capacity and orders left', 3.0, 1);

// Version X: plans on fewer units per order, so it stays aggressive longer.
window.botVersionX = makeTaktik('taktik-x', 'Taktik X', 'Taktik variant X — 2.6 units/order budget', 2.6, 1);

// Version Y: plans on more units per order and caps its margin at 40% of the room.
window.botVersionY = makeTaktik('taktik-y', 'Taktik Y', 'Taktik variant Y — 3.4 units/order, 40% margin cap', 3.4, 0.4);

// ---------------------------------------------------------------- Zufall-fix

/** Deterministic integer mix: the "seeded pseudo-random" heart of Zufall-fix (state-free). */
function mix32(a, b, c, d) {
  let h = (a ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ b, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ c, 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2545f491) >>> 0;
  h = Math.imul(h ^ (h >>> 13), d + 0x6d2b79f5) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** Zufall-fix: seeded pseudo-random, but deterministic — its draw is a pure mix of the fixed
 * bot seed and the visible state (order index, size, ceiling, leg), so the same order in the
 * same duel always gets the same "random" number. It passes about 8% of orders to save capacity.
 */
window.botZufallFix = {
  id: 'zufall-fix',
  name: 'Zufall-fix',
  kind: 'seeded pseudo-random from visible state',
  bid(view) {
    if (view.capacity < view.size) return null;
    const cost = window.COST_PER_UNIT * view.size;
    if (view.ceiling <= cost) return null;
    const draw = mix32(0x5eed, view.orderIndex * 131 + view.size * 17, view.ceiling * 7, view.leg * 977);
    if (draw % 100 < 8) return null;
    const room = Math.max(1, view.ceiling - cost - 1);
    return Math.min(view.ceiling, cost + 1 + ((draw >>> 3) % room));
  },
};

// ---------------------------------------------------------------- registry

/** Every built-in bot, in a stable order (X and Y last, for the comparison screen). */
window.BOT_LIST = [window.botSprint, window.botMarge, window.botTaktik, window.botZufallFix, window.botVersionX, window.botVersionY];

/** Every bot a duel or leaderboard can name, by id. */
window.BOTS = Object.fromEntries(window.BOT_LIST.map((bot) => [bot.id, bot]));

/** The three opponents the version comparison runs X and Y against, plus the seeds. */
window.COMPARE_OPPONENTS = ['sprint', 'marge', 'zufall-fix'];
window.COMPARE_SEEDS = [42, 7, 2026];