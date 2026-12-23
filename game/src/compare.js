// BotArena version comparison — two versions of one bot on identical tasks.
// NOTE: Classic script (no "type=module", no import/export).
// Dependencies: window.runDuel, window.BOTS from engine.js and bots.js

// Version X and version Y each meet the same opponents, in both seat orders, on the same
// seeds. The screen shows the difference (wins/draws/losses and average duel score per
// opponent, X vs Y) and lists the orders where the two runs' outcomes diverge.

/** One matchup set: `version` vs `opponent`, both seats, every seed. */
function runMatchup(version, opponent, seeds) {
  const duels = [];
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let scoreSum = 0;
  for (const seed of seeds) {
    for (const seat of ['a', 'b']) {
      const botA = seat === 'a' ? version : window.BOTS[opponent];
      const botB = seat === 'a' ? window.BOTS[opponent] : version;
      const log = window.runDuel(botA, botB, seed);
      const mine = seat === 'a' ? log.totals.a : log.totals.b;
      const rival = seat === 'a' ? log.totals.b : log.totals.a;
      const outcome = mine > rival ? 'W' : mine === rival ? 'D' : 'L';
      if (outcome === 'W') wins++;
      else if (outcome === 'D') draws++;
      else losses++;
      scoreSum += mine;
      duels.push({ seed, seat, log, mine, rival, outcome });
    }
  }
  return { version, opponent, seeds: seeds, duels, wins, draws, losses, avgScore: scoreSum / duels.length };
}

/**
 * Runs versionX and versionY against every opponent in `opponents` on `seeds`.
 * Returns { opponents: [{ opponent, x, y, delta: {wins, draws, losses, avgScore} }], seeds }.
 */
window.compareBotVersions = function compareBotVersions(versionX, versionY, opponents, seeds) {
  if (!seeds) seeds = window.COMPARE_SEEDS ? [...window.COMPARE_SEEDS] : [42, 7, 2026];
  const rows = [];
  for (const opponent of opponents) {
    const x = runMatchup(versionX, opponent, seeds);
    const y = runMatchup(versionY, opponent, seeds);
    rows.push({
      opponent,
      x,
      y,
      delta: {
        wins: x.wins - y.wins,
        draws: x.draws - y.draws,
        losses: x.losses - y.losses,
        avgScore: x.avgScore - y.avgScore,
      },
    });
  }
  return { opponents: rows, seeds: [...seeds] };
};

/**
 * The orders where two duel logs of the same seed and seat pairing differ: any change of bid,
 * validity, winner, capacity path or score path counts. Returns [{ leg, order, xRecord, yRecord }].
 */
window.changedOrders = function changedOrders(logX, logY) {
  if (!logX || !logY) return [];
  const changes = [];
  const legs = Math.min(logX.legs.length, logY.legs.length);
  for (let l = 0; l < legs; l++) {
    const ax = logX.legs[l].orders;
    const ay = logY.legs[l].orders;
    const count = Math.min(ax.length, ay.length);
    for (let i = 0; i < count; i++) {
      const rx = ax[i];
      const ry = ay[i];
      const differs =
        rx.winner !== ry.winner ||
        rx.bids.a !== ry.bids.a ||
        rx.bids.b !== ry.bids.b ||
        rx.capacityAfter.a !== ry.capacityAfter.a ||
        rx.capacityAfter.b !== ry.capacityAfter.b ||
        rx.scoreAfter.a !== ry.scoreAfter.a ||
        rx.scoreAfter.b !== ry.scoreAfter.b;
      if (differs) changes.push({ leg: l + 1, order: rx.index, xRecord: rx, yRecord: ry });
    }
  }
  return changes;
};
