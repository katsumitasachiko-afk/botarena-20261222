// BotArena developer page — the bot interface, and full duel logs in and out as JSON.
// NOTE: Classic script (no "type=module", no import/export).
// Dependencies: window.replayDuel from engine.js

/** The bot interface as copy-paste code, with the view fields the engine passes in. */
window.botInterfaceExample = function botInterfaceExample() {
  return `// mybot.js — a BotArena bot: one function, the visible state in, one integer bid out.
const myBot = {
  id: 'my-bot',
  name: 'MyBot',
  bid(view) {
    // view = { size, ceiling, capacity, ordersLeft, score, orderIndex, leg, seat }
    const cost = 3 * view.size;              // 3 points per capacity unit
    if (view.capacity < view.size) return null;   // cannot afford the order
    if (view.ceiling <= cost) return null;        // ceiling at or below cost: no valid bid
    const bid = cost + 1;                    // lowest valid bid: wins whenever it is the lowest
    return bid;                              // or null to pass
  },
};
`;
};/** A duel log as pretty JSON text (two spaces, stable key order as stored). */
window.exportDuelLogJson = function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
};

/**
 * Parses a duel log from JSON text and checks it: it must be a botarena/duel-log/v1 object
 * with two legs of 30 orders, and its hash must match its content (recomputed through
 * replayDuel). Returns { ok, log, hashValid, error }.
 */
window.importDuelLogJson = function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { ok: false, log: null, hashValid: false, error: `not JSON: ${err.message}` };
  }
  if (!log || typeof log !== 'object' || Array.isArray(log)) {
    return { ok: false, log: null, hashValid: false, error: 'the JSON is not a duel log object' };
  }
  if (log.format !== 'botarena/duel-log/v1') {
    return { ok: false, log, hashValid: false, error: `unknown format ${JSON.stringify(log.format ?? null)}, expected botarena/duel-log/v1` };
  }
  if (!Array.isArray(log.legs) || log.legs.length !== 2) {
    return { ok: false, log, hashValid: false, error: 'a duel log holds exactly 2 legs' };
  }
  let hashValid = false;
  let error = null;
  try {
    hashValid = window.replayDuel(log).hashValid;
  } catch (err) {
    error = err.message;
  }
  if (!hashValid) {
    return { ok: false, log, hashValid, error: error ?? 'hash mismatch: the log does not match its own hash field' };
  }
  return { ok: true, log, hashValid: true, error: null };
};

/** Saves text as a local file through a blob download — no network, browser-side only. */
window.downloadTextFile = function downloadTextFile(filename, text) {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/** The filename a duel log exports to: botarena-duel-<seed>-<hash>.json. */
window.duelLogFilename = function duelLogFilename(log) {
  return `botarena-duel-${log.seed}-${log.hash}.json`;
};
