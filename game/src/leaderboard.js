// BotArena leaderboard — a deterministic round-robin of the built-in bots.
// NOTE: Classic script (no "type=module", no import/export).
// Dependencies: window.runDuel, window.CAPACITY_START, window.ORDER_COUNT from engine.js

// Every pair of bots meets twice per seed (once in each seat order), and each meeting is a
// full duel: the same 30 orders twice with seats swapped, seat priority a in leg 1 and b in
// leg 2. Points: 3 per win, 1 per draw, 0 per loss. The average score is a bot's own duel
// totals averaged over its matches.

// Global constants from engine.js
// window.ORDER_COUNT, window.CAPACITY_START, window.DUEL_LOG_FORMAT are set by engine.js

window.LEADERBOARD_SEEDS = [42, 7, 2026];

/**
 * Round-robin every bot in `bots` against every other on `seeds`, both seat orders.
 * Returns { rows, seeds, matches } where rows are sorted by points, then average score,
 * then name — the table the leaderboard screen shows, precomputed on load.
 */
window.roundRobinLeaderboard = function roundRobinLeaderboard(bots, seeds) {
  if (!seeds) seeds = window.LEADERBOARD_SEEDS;
  const table = new Map();
  for (const bot of bots) {
    table.set(bot.id, {
      id: bot.id,
      name: bot.name,
      kind: bot.kind,
      wins: 0,
      draws: 0,
      losses: 0,
      points: 0,
      scoreSum: 0,
      matches: 0,
      perSeed: [],
    });
  }

  for (const seed of seeds) {
    for (let i = 0; i < bots.length; i++) {
      for (let j = 0; j < bots.length; j++) {
        if (i === j) continue;
        const home = bots[i];
        const away = bots[j];
        const log = window.runDuel(home, away, seed);
        const row = table.get(home.id);
        row.matches++;
        row.scoreSum += log.totals.a;
        if (log.outcome === 'a') {
          row.wins++;
          row.points += 3;
        } else if (log.outcome === 'draw') {
          row.draws++;
          row.points += 1;
        } else {
          row.losses++;
        }
        row.perSeed.push({ seed, opponent: away.name, seat: 'a', score: log.totals.a, rival: log.totals.b, outcome: log.outcome });
      }
    }
  }

  const rows = [...table.values()];
  for (const row of rows) {
    row.avgScore = row.matches > 0 ? row.scoreSum / row.matches : 0;
  }
  rows.sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
  return { rows, seeds: [...seeds], matches: rows.reduce((n, r) => n + r.matches, 0) };
};