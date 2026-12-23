// BotArena engine — the sealed-bid delivery-order duel.
// NOTE: This is a classic script (no "type=module", no import/export).
// Globals are set so other classic scripts can depend on them.

// Exact rules (brief "The first discipline"):
//   - a duel has exactly 30 orders; order size 1..5 units, price ceiling 8..28 points;
//   - each bot starts each leg with 24 capacity units;
//   - a bid is valid only if it is an integer above the cost (3 points per unit, so above
//     3*size), not above the ceiling, and the bot still holds the order's size in capacity;
//   - the lowest valid bid wins; on equal bids a fixed seat priority decides (seat a in
//     leg 1, seat b in leg 2);
//   - the winner spends size capacity and earns bid - 3*size;
//   - the same 30 orders are played twice, seats swapped, fresh capacity;
//   - the higher total score wins the duel, equal totals are a draw.

// Everything is deterministic: a seeded PRNG builds the orders, bots see only the visible
// state, and the duel log carries a short hex hash of its canonical JSON.

// Global config
window.ORDER_COUNT = 30;
window.CAPACITY_START = 24;
window.COST_PER_UNIT = 3;
window.SIZE_MIN = 1;
window.SIZE_MAX = 5;
window.CEILING_MIN = 8;
window.CEILING_MAX = 28;
window.DUEL_LOG_FORMAT = 'botarena/duel-log/v1';

// ---------------------------------------------------------------- the rng

/**
 * A seeded PRNG (mulberry32): same seed, same number sequence, every time, on every machine.
 * Returns floats in [0, 1).
 */
window.makeRng = function makeRng(seed) {
  let state = seed >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/** A whole seed from user text: digits, or a hash of any other text. Always in [1, 2^31-1]. */
window.seedFromText = function seedFromText(text, fallback) {
  const trimmed = String(text ?? '').trim();
  if (/^\d{1,10}$/.test(trimmed)) {
    const n = Number(trimmed);
    return Math.min(2147483647, Math.max(1, n));
  }
  if (trimmed === '') return (fallback >>> 0) || 42;
  let h = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    h ^= trimmed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 42;
};

// ---------------------------------------------------------------- the orders

/** The duel's 30 orders from a seed: deterministic, size 1..5, ceiling 8..28. */
window.createOrders = function createOrders(seed) {
  const rng = window.makeRng(window.seedFromText(seed));
  const orders = [];
  for (let i = 0; i < window.ORDER_COUNT; i++) {
    const size = window.SIZE_MIN + Math.floor(rng() * (window.SIZE_MAX - window.SIZE_MIN + 1));
    const ceiling = window.CEILING_MIN + Math.floor(rng() * (window.CEILING_MAX - window.CEILING_MIN + 1));
    orders.push({ index: i + 1, size, ceiling });
  }
  return orders;
};

// ---------------------------------------------------------------- bid validity

/**
 * Whether `bid` is valid for `order` with `capacity` left. A pass (null/undefined) is legal
 * but never valid. Returns { valid, why } with `why` a short human reason when invalid.
 */
window.validateBid = function validateBid(bid, order, capacity) {
  if (bid === null || bid === undefined) return { valid: false, why: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, why: `bid ${bid} is not an integer` };
  const cost = window.COST_PER_UNIT * order.size;
  if (bid <= cost) return { valid: false, why: `bid ${bid} not above cost ${cost}` };
  if (bid > order.ceiling) return { valid: false, why: `bid ${bid} above ceiling ${order.ceiling}` };
  if (capacity < order.size) return { valid: false, why: `needs ${order.size} capacity, has ${capacity}` };
  return { valid: true, why: `valid bid ${bid}` };
};

/**
 * Resolves one order against both bids and returns what the log records, without mutating
 * Anything. `tiePriority` is 'a' or 'b': the seat that wins equal bids (seat a in
 * leg 1, seat b in leg 2 — stated in the UI).
 */
window.resolveOrder = function resolveOrder(order, bids, capacityBefore, tiePriority) {
  const checkA = window.validateBid(bids.a, order, capacityBefore.a);
  const checkB = window.validateBid(bids.b, order, capacityBefore.b);
  const valid = { a: checkA.valid, b: checkB.valid };
  const cost = window.COST_PER_UNIT * order.size;
  const profit = { a: 0, b: 0 };
  let winner = null;
  let reason = '';

  if (valid.a && valid.b) {
    if (bids.a < bids.b) {
      winner = 'a';
      reason = `lowest valid bid wins: a ${bids.a} beats b ${bids.b}`;
    } else if (bids.b < bids.a) {
      winner = 'b';
      reason = `lowest valid bid wins: b ${bids.b} beats a ${bids.a}`;
    } else {
      winner = tiePriority;
      reason = `tie at ${bids.a} — seat priority (${tiePriority}) wins it`;
    }
  } else if (valid.a) {
    winner = 'a';
    reason = `a wins unopposed: b ${checkB.why}`;
  } else if (valid.b) {
    winner = 'b';
    reason = `b wins unopposed: a ${checkA.why}`;
  } else {
    winner = null;
    reason = `no order awarded: a ${checkA.why}, b ${checkB.why}`;
  }

  if (winner === 'a') {
    profit.a = bids.a - cost;
    reason += `; a earns ${bids.a}−${cost}=${profit.a}, spends ${order.size} capacity`;
  } else if (winner === 'b') {
    profit.b = bids.b - cost;
    reason += `; b earns ${bids.b}−${cost}=${profit.b}, spends ${order.size} capacity`;
  }

  const capacityAfter = {
    a: capacityBefore.a - (winner === 'a' ? order.size : 0),
    b: capacityBefore.b - (winner === 'b' ? order.size : 0),
  };
  return { bids: { a: bids.a, b: bids.b }, valid, winner, reason, profit, capacityAfter };
};

// ---------------------------------------------------------------- canonical json + hash

/** Canonical JSON: sorted keys, no spaces. Plain objects, arrays, strings, numbers, booleans, null. */
window.canonicalJson = function canonicalJson(value) {
  if (value === null) return 'null';
  const t = typeof value;
  if (t === 'string') return JSON.stringify(value);
  if (t === 'boolean' || t === 'number') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (t === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  throw new TypeError(`canonicalJson: no JSON form for ${t}`);
};

const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

/** SHA-256 of UTF-8 text as lowercase hex. Synchronous, so the hash can show immediately. */
window.sha256Hex = function sha256Hex(text) {
  const bytes = new TextEncoder().encode(text);
  const bitLen = bytes.length * 8;
  const padded = new Uint8Array((((bytes.length + 8) >> 6) + 1) << 6);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 4, bitLen >>> 0);
  view.setUint32(padded.length - 8, Math.floor(bitLen / 4294967296));
  const h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ]);
  const w = new Uint32Array(64);
  for (let block = 0; block < padded.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + SHA_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0] + a) >>> 0; h[1] = (h[1] + b) >>> 0; h[2] = (h[2] + c) >>> 0; h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0; h[5] = (h[5] + f) >>> 0; h[6] = (h[6] + g) >>> 0; h[7] = (h[7] + hh) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 8; i++) out += h[i].toString(16).padStart(8, '0');
  return out;
};

/**
 * The duel log's short hash: 12 hex characters of the SHA-256 of the log's canonical JSON
 * with the hash field itself left out. The same bytes in, the same hash out.
 */
window.hashDuelLog = function hashDuelLog(log) {
  const copy = {};
  for (const key of Object.keys(log)) if (key !== 'hash') copy[key] = log[key];
  return window.sha256Hex(window.canonicalJson(copy)).slice(0, 12);
};

// ---------------------------------------------------------------- the duel

/** The state one bot sees on one order: no hidden information, no clock, no randomness. */
window.botView = function botView(order, capacity, ordersLeft, score, leg, seat) {
  return {
    size: order.size,
    ceiling: order.ceiling,
    capacity,
    ordersLeft,
    score,
    orderIndex: order.index,
    leg,
    seat,
  };
};

/** One leg: the same orders, fresh capacity, a fixed seat priority. */
window.runLeg = function runLeg(legNumber, seatBots, orders, tiePriority) {
  const capacityBefore = { a: window.CAPACITY_START, b: window.CAPACITY_START };
  const scoreBefore = { a: 0, b: 0 };
  const records = [];
  for (const order of orders) {
    const ordersLeft = window.ORDER_COUNT - order.index;
    const viewA = window.botView(order, capacityBefore.a, ordersLeft, scoreBefore.a, legNumber, 'a');
    const viewB = window.botView(order, capacityBefore.b, ordersLeft, scoreBefore.b, legNumber, 'b');
    let bidA = null;
    let bidB = null;
    try {
      bidA = seatBots.a.bid(viewA);
    } catch (err) {
      bidA = null;
      viewA.error = String((err && err.message) || err);
    }
    try {
      bidB = seatBots.b.bid(viewB);
    } catch (err) {
      bidB = null;
      viewB.error = String((err && err.message) || err);
    }
    const resolved = window.resolveOrder(order, { a: bidA, b: bidB }, capacityBefore, tiePriority);
    const record = {
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      bids: resolved.bids,
      valid: resolved.valid,
      winner: resolved.winner,
      reason: resolved.reason,
      profit: resolved.profit,
      capacityAfter: resolved.capacityAfter,
      scoreAfter: {
        a: scoreBefore.a + resolved.profit.a,
        b: scoreBefore.b + resolved.profit.b,
      },
    };
    capacityBefore.a = record.capacityAfter.a;
    capacityBefore.b = record.capacityAfter.b;
    scoreBefore.a = record.scoreAfter.a;
    scoreBefore.b = record.scoreAfter.b;
    records.push(record);
  }
  return {
    leg: legNumber,
    seats: { a: seatBots.a.name, b: seatBots.b.name },
    tiePriority,
    orders: records,
    totals: { a: scoreBefore.a, b: scoreBefore.b },
  };
};

/**
 * Runs a full duel between two bots (each { name, bid(view) -> integer|null }) on one seed:
 * the same 30 orders twice, seats swapped, fresh capacity. Seat priority: seat a
 * wins ties in leg 1, seat b in leg 2. Returns the duel log with its short hash.
 */
window.runDuel = function runDuel(botA, botB, seed) {
  const seedValue = window.seedFromText(seed);
  const orders = window.createOrders(seedValue);
  const leg1 = window.runLeg(1, { a: botA, b: botB }, orders, 'a');
  const leg2 = window.runLeg(2, { a: botB, b: botA }, orders, 'b');
  const totals = { a: leg1.totals.a + leg2.totals.b, b: leg1.totals.b + leg2.totals.a };
  const log = {
    format: window.DUEL_LOG_FORMAT,
    seed: seedValue,
    bots: { a: botA.name, b: botB.name },
    orders,
    legs: [leg1, leg2],
    totals,
    outcome: totals.a > totals.b ? 'a' : totals.b > totals.a ? 'b' : 'draw',
  };
  log.hash = window.hashDuelLog(log);
  return log;
};

// ---------------------------------------------------------------- the replay

/**
 * Replays a duel log. Verifies the hash (canonical JSON of the log without its hash field)
 * and returns, for a requested step { leg, order }, the snapshot the replay screen shows:
 * seats, tie priority, the order record, the before/after capacity and score, the running
 * totals and the why-won/lost reason. With no step, returns the checked log plus hash verdict.
 */
window.replayDuel = function replayDuel(log, step) {
  if (!log || typeof log !== 'object') throw new TypeError('replayDuel: log must be an object');
  const computed = window.hashDuelLog(log);
  const hashValid = computed === log.hash;
  const base = { computedHash: computed, statedHash: log.hash ?? null, hashValid, log };
  if (!step) return base;
  const leg = log.legs[step.leg - 1];
  if (!leg) throw new RangeError(`replayDuel: no leg ${step.leg}`);
  const at = step.order - 1;
  if (at < 0 || at >= leg.orders.length) throw new RangeError(`replayDuel: no order ${step.order} in leg ${step.leg}`);
  const record = leg.orders[at];
  const before = {
    a: at === 0 ? window.CAPACITY_START : leg.orders[at - 1].capacityAfter.a,
    b: at === 0 ? window.CAPACITY_START : leg.orders[at - 1].capacityAfter.b,
  };
  const beforeScore = {
    a: at === 0 ? 0 : leg.orders[at - 1].scoreAfter.a,
    b: at === 0 ? 0 : leg.orders[at - 1].scoreAfter.b,
  };
  return {
    ...base,
    leg: leg.leg,
    seats: leg.seats,
    tiePriority: leg.tiePriority,
    record,
    before,
    beforeScore,
    runningTotals: { a: record.scoreAfter.a, b: record.scoreAfter.b },
    why: record.reason,
  };
};
