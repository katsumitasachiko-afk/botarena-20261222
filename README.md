# BotArena — replayable sealed-bid duel arena

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/katsumitasachiko-afk/botarena-20261222/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/katsumitasachiko-afk/botarena-20261222/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

## Rules

- **Lowest valid bid wins, tie seat priority, capacity and score visible every order.**
- A duel has exactly 30 orders; order size 1..5 units, price ceiling 8..28 points.
- Each bot starts each leg with 24 capacity units.
- A bid is valid only if it is an integer above the cost (3 points per unit, so above 3*size), not above the ceiling, and the bot still holds the order's size in capacity.
- The lowest valid bid wins; on equal bids a fixed seat priority decides (seat a in leg 1, seat b in leg 2).
- The winner spends size capacity and earns bid - 3*size.
- The same 30 orders are played twice, seats swapped, fresh capacity.
- The higher total score wins the duel, equal totals are a draw.

## Seed and duel-log hash readable

- Seed and duel-log hash are readable and stable: same seed produces identical hash.
- Step order by order with why won/lost through the replay screen.

## How to open

- Open `game/index.html` in any desktop browser (offline, no network required).
- Use URL params to set scene and seed: `?scene=arena&seed=42`
- Available scenes: `arena`, `replay`, `leaderboard`, `compare`

## Rules summary

- **Lowest valid bid wins, tie seat priority, capacity and score visible every order.**
- **Seed and duel-log hash readable, step order by order with why won/lost.**

## Bot interface

- A bot is a JavaScript object `{ name, bid(view) -> integer|null }` where `view` contains: size, ceiling, capacity, ordersLeft, score, orderIndex, leg, seat.
- Bids must be deterministic — no `Math.random`, `Date`, or network.
- A bid counts only above cost (3 per unit), not above the ceiling, and with capacity >= size.

## How to add a bot

- Add a module under `game/src/` exporting `{ id, name, bid(view) }`.
- The bot's `bid` function receives the visible state and returns an integer bid or `null` for a pass.
- Register the bot in `bots.js` by adding to `BOT_LIST` and `BOTS`.

## Screens

- **Arena** — live duel with bid controls, capacity bars, running score, seed+hash, step navigation.
- **Replay** — replay a finished duel with step slider, seed, and why-won/lost details per order.
- **Leaderboard** — round-robin table of W/D/L/points/avgScore over selected seeds.
- **Compare** — two bot versions side-by-side with delta statistics and changed-order list.
- **Developer** — bot interface example, JSON export/import, log viewer.

## Determinism

- Same seed always produces identical orders, bids, winners, capacity progression, and hash.
- The engine uses a mulberry32 PRNG seeded from the seed parameter.
- Duel logs include a 12-character SHA-256 hash for content verification.