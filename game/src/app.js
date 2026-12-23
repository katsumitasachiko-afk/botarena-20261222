(function () {
  'use strict';

  const TAB_NAMES = ['arena', 'replay', 'leaderboard', 'compare', 'developer'];
  const params = new URLSearchParams(window.location.search);
  const requestedScene = params.get('scene') || 'arena';
  const tab = TAB_NAMES.includes(requestedScene) ? requestedScene : 'arena';
  const rawSeed = Number(params.get('seed'));
  const seed = Number.isFinite(rawSeed) && rawSeed > 0 ? Math.floor(rawSeed) : 42;
  const validBot = (id, fallback) => window.BOTS[id] ? id : fallback;
  const aId = validBot(params.get('a') || 'marge', 'marge');
  const bId = validBot(params.get('b') || 'zufall-fix', 'zufall-fix');
  const requestedOrder = Number(params.get('order'));
  const initialPos = Number.isFinite(requestedOrder) && requestedOrder > 0
    ? Math.max(0, Math.min(59, Math.floor(requestedOrder) - 1))
    : tab === 'replay' ? 16 : tab === 'arena' ? 13 : 0;

  const state = {
    tab, aId, bId, seed, log: null, pos: initialPos, playing: false, timer: null,
    compareX: 'taktik-x', compareY: 'taktik-y', compareOpponent: 'sprint',
    compareData: null, leaderboardData: null, devStatus: '', devLog: null, devText: null,
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char]);
  }

  function bidText(bid) { return bid === null ? 'PASS' : String(bid); }
  function seatName(legObj, seat) { return legObj.seats[seat]; }
  function winnerName(log, legObj, record) {
    return record.winner ? seatName(legObj, record.winner) : '—';
  }
  function capBar(label, value, cls) {
    const pct = Math.max(0, Math.min(100, value / window.CAPACITY_START * 100));
    return `<div class="capbar ${cls}"><div class="row"><span>${esc(label)}</span><span>${value} / ${window.CAPACITY_START}</span></div><div class="track"><div class="fill" style="width:${pct}%"></div></div></div>`;
  }
  function orderRows(legObj, curIdx) {
    return legObj.orders.map((record, i) => {
      const winnerClass = record.winner ? `win-${record.winner}` : 'none';
      return `<tr class="${i === curIdx ? 'cur' : ''}"><td>${record.index}</td><td>${record.size}</td><td>${record.ceiling}</td><td>${bidText(record.bids.a)}</td><td>${bidText(record.bids.b)}</td><td class="${winnerClass}">${esc(winnerName(state.log, legObj, record))}</td><td>${record.scoreAfter.a}–${record.scoreAfter.b}</td></tr>`;
    }).join('');
  }
  function botOptions(selectedId) {
    return window.BOT_LIST.map((bot) => `<option value="${esc(bot.id)}" ${bot.id === selectedId ? 'selected' : ''}>${esc(bot.name)}</option>`).join('');
  }
  function hashBox(log) {
    return `<div class="hashbox" style="font-size:15px"><span class="k">seed</span> ${log.seed} &nbsp; <span class="k">hash</span> ${esc(log.hash)}</div>`;
  }
  function legRow(label, value, extra) {
    return `<div class="legrow"><span class="name">${esc(label)}</span><span class="val ${extra || ''}">${esc(value)}</span></div>`;
  }
  function duelSummaryRows(log) {
    const l1 = log.legs[0].totals;
    const l2 = log.legs[1].totals;
    return `${legRow('Leg 1', `${l1.a}–${l1.b}`)}${legRow('Leg 2', `${l2.a}–${l2.b}`)}${legRow('Duel total', `${log.totals.a}–${log.totals.b}`, 'big')}${legRow('Outcome', log.outcome === 'draw' ? 'Draw' : `${log.bots[log.outcome]} wins`)}`;
  }
  function current() {
    const legNumber = state.pos < 30 ? 1 : 2;
    const idx = state.pos % 30;
    const legObj = state.log.legs[legNumber - 1];
    return { legNumber, idx, legObj, record: legObj.orders[idx] };
  }
  function bidBox(legObj, record, seat) {
    const won = record.winner === seat;
    const status = record.bids[seat] === null ? 'passed' : record.valid[seat] ? (won ? `valid · wins · +${record.profit[seat]} profit` : 'valid · loses') : 'invalid bid';
    const classes = [won ? 'winner' : record.winner ? 'loser' : '', record.bids[seat] === null ? '' : !record.valid[seat] ? 'invalid' : ''].filter(Boolean).join(' ');
    return `<div class="bidbox ${classes}"><div class="who">${esc(seatName(legObj, seat))} (seat ${seat})</div><div class="bid ${record.bids[seat] === null ? 'pass' : ''}">${bidText(record.bids[seat])}</div><div class="meta">${esc(status)}</div></div>`;
  }
  function scoreStats(legObj, record) {
    return `<div class="stat-2"><div class="stat"><div class="v" style="font-size:24px">${record.scoreAfter.a}</div><div class="k">Score A ${esc(seatName(legObj, 'a'))}</div></div><div class="stat"><div class="v" style="font-size:24px">${record.scoreAfter.b}</div><div class="k">Score B ${esc(seatName(legObj, 'b'))}</div></div></div>`;
  }
  function legSummary(legObj, played, final) {
    const last = played > 0 ? legObj.orders[Math.min(played, 30) - 1] : null;
    const aScore = last ? last.scoreAfter.a : 0;
    const bScore = last ? last.scoreAfter.b : 0;
    const aCap = last ? last.capacityAfter.a : window.CAPACITY_START;
    const bCap = last ? last.capacityAfter.b : window.CAPACITY_START;
    return `${legRow(`Leg ${legObj.leg} ${final ? 'final' : 'so far'}`, `${aScore}–${bScore}`)}${legRow('Capacity left A / B', `${aCap} / ${bCap}`)}`;
  }
  function renderOrderDetail(heading, replayMode) {
    const { legNumber, idx, legObj, record } = current();
    const winner = record.winner ? `${seatName(legObj, record.winner)} wins` : 'No winner';
    const detail = replayMode
      ? `<div class="detail-grid"><div class="stat"><div class="v">${record.size}</div><div class="k">Size</div></div><div class="stat"><div class="v">${record.ceiling}</div><div class="k">Ceiling</div></div><div class="stat"><div class="v">${window.COST_PER_UNIT * record.size}</div><div class="k">Cost</div></div><div class="stat"><div class="v">${record.winner ? record.profit[record.winner] : 0}</div><div class="k">Winner profit</div></div></div>`
      : `<div class="orderhead"><span class="onum">Order ${record.index} / 30</span><span>Leg ${legNumber} · ${esc(seatName(legObj, 'a'))} (seat a) vs ${esc(seatName(legObj, 'b'))} (seat b)</span></div><div class="stat-2"><span class="chip">size ${record.size}</span><span class="chip">ceiling ${record.ceiling}</span><span class="chip">cost ${window.COST_PER_UNIT * record.size}</span><span class="chip">tie priority ${legObj.tiePriority}</span></div>`;
    const title = replayMode ? heading : '';
    return `<div class="panel" style="height:100%;display:flex;flex-direction:column;gap:4px">${title ? `<h2>${title}</h2>` : ''}${detail}<div class="stat-2">${bidBox(legObj, record, 'a')}${bidBox(legObj, record, 'b')}</div><div class="${replayMode ? 'whybox' : 'reason'}">${esc(record.reason)}</div>${capBar(`${esc(seatName(legObj, 'a'))} capacity`, record.capacityAfter.a, 'a')}${capBar(`${esc(seatName(legObj, 'b'))} capacity`, record.capacityAfter.b, 'b')}${scoreStats(legObj, record)}${replayMode ? '' : `<div class="chip">${esc(winner)}</div>`}</div>`;
  }
  function syncDuelFromControls(a, b, seedValue, pos) {
    state.aId = validBot(a, 'marge');
    state.bId = validBot(b, 'zufall-fix');
    state.seed = window.seedFromText(seedValue, 42);
    state.log = window.runDuel(window.BOTS[state.aId], window.BOTS[state.bId], state.seed);
    state.pos = pos;
    state.devLog = state.log;
  }
  function bindDuelControls(prefix, initialPos) {
    const a = document.getElementById(`${prefix}-a`);
    const b = document.getElementById(`${prefix}-b`);
    const seedInput = document.getElementById(`${prefix}-seed`);
    const run = () => { syncDuelFromControls(a.value, b.value, seedInput.value, initialPos); renderActive(); };
    a.addEventListener('change', run);
    b.addEventListener('change', run);
    seedInput.addEventListener('change', run);
    return run;
  }
  function stopPlaying() {
    state.playing = false;
    if (state.timer) window.clearInterval(state.timer);
    state.timer = null;
  }
  function advance(delta) {
    state.pos = Math.max(0, Math.min(59, state.pos + delta));
    if (state.pos === 59) stopPlaying();
    renderActive();
  }
  function showTab(name) {
    state.tab = TAB_NAMES.includes(name) ? name : 'arena';
    document.querySelectorAll('.tab[data-tab]').forEach((node) => node.classList.toggle('active', node.dataset.tab === state.tab));
    TAB_NAMES.forEach((tabName) => document.getElementById(`screen-${tabName}`).classList.toggle('active', tabName === state.tab));
    renderActive();
  }
  function renderActive() {
    if (state.tab === 'arena') renderArena();
    else if (state.tab === 'replay') renderReplay();
    else if (state.tab === 'leaderboard') renderLeaderboard();
    else if (state.tab === 'compare') renderCompare();
    else renderDeveloper();
  }
  function renderArena() {
    const screen = document.getElementById('screen-arena');
    const { legNumber, idx, legObj, record } = current();
    const playedThisLeg = idx + 1;
    screen.innerHTML = `<div class="cols"><div class="col"><div class="panel ctl"><h2>Duel setup</h2><label for="arena-a">Bot A</label><select id="arena-a">${botOptions(state.aId)}</select><label for="arena-b">Bot B</label><select id="arena-b">${botOptions(state.bId)}</select><label for="arena-seed">Seed</label><input id="arena-seed" value="${state.seed}"><div class="btnrow"><button id="arena-run" class="primary">Run</button><button id="arena-play">${state.playing ? 'Pause' : 'Play'}</button><button id="arena-back">Back</button><button id="arena-step">Step</button></div></div><div class="panel"><h2>Seed + duel-log hash</h2>${hashBox(state.log)}${duelSummaryRows(state.log)}</div></div><div class="col">${renderOrderDetail('', false)}</div><div class="col"><div class="panel"><h2>Leg ${legNumber} orders (all 30)</h2><div class="scroll mini-orders"><table class="grid"><thead><tr><th>#</th><th>Size</th><th>Ceil</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Score</th></tr></thead><tbody>${orderRows(legObj, idx)}</tbody></table></div></div><div class="panel"><h2>Duel so far</h2>${legRow('Orders played', `${state.pos + 1} / 60`)}${legSummary(legObj, playedThisLeg, false)}${legRow('Final', `${state.log.totals.a}–${state.log.totals.b} · ${state.log.outcome === 'draw' ? 'draw' : `${state.log.bots[state.log.outcome]} wins`}`)}</div></div></div>`;
    const runControls = bindDuelControls('arena', 0);
    document.getElementById('arena-run').addEventListener('click', runControls);
    document.getElementById('arena-step').addEventListener('click', () => advance(1));
    document.getElementById('arena-back').addEventListener('click', () => advance(-1));
    document.getElementById('arena-play').addEventListener('click', () => {
      if (state.playing) stopPlaying();
      else { state.playing = true; state.timer = window.setInterval(() => { if (state.pos >= 59) stopPlaying(); else state.pos++; renderArena(); }, 650); }
      renderArena();
    });
    const table = screen.querySelector('.mini-orders');
    table.scrollTop = Math.max(0, idx * 24 - 60);
    void record;
  }
  function renderReplay() {
    const screen = document.getElementById('screen-replay');
    const { legNumber, idx, legObj } = current();
    screen.innerHTML = `<div class="cols"><div class="col"><div class="panel ctl"><h2>Open a finished duel</h2><label for="replay-a">Bot A</label><select id="replay-a">${botOptions(state.aId)}</select><label for="replay-b">Bot B</label><select id="replay-b">${botOptions(state.bId)}</select><label for="replay-seed">Seed</label><input id="replay-seed" value="${state.seed}"><div class="btnrow"><button id="replay-open" class="primary">Open replay</button></div></div><div class="panel"><h2>Step through orders</h2><div class="sliderrow"><button id="replay-back">Back</button><input id="replay-slider" type="range" min="0" max="59" value="${state.pos}"><button id="replay-step">Step</button></div><div class="legrow">Leg ${legNumber} · Order ${idx + 1} / 30 (step ${state.pos + 1} of 60)</div>${hashBox(state.log)}<div style="margin-top:8px"><span class="chip ${window.hashDuelLog(state.log) === state.log.hash ? 'good' : 'bad'}">${window.hashDuelLog(state.log) === state.log.hash ? 'hash verified' : 'hash invalid'}</span></div></div></div><div class="col">${renderOrderDetail('Why this order was won or lost', true)}</div><div class="col"><div class="panel"><h2>Leg ${legNumber} sequence</h2><div class="scroll seq"><table class="grid"><thead><tr><th>#</th><th>Size</th><th>Ceil</th><th>Bid A</th><th>Bid B</th><th>Winner</th><th>Score</th></tr></thead><tbody>${orderRows(legObj, idx)}</tbody></table></div></div><div class="panel"><h2>Duel summary</h2>${duelSummaryRows(state.log)}</div></div></div>`;
    bindDuelControls('replay', 16);
    document.getElementById('replay-open').addEventListener('click', () => { syncDuelFromControls(document.getElementById('replay-a').value, document.getElementById('replay-b').value, document.getElementById('replay-seed').value, 16); renderReplay(); });
    document.getElementById('replay-back').addEventListener('click', () => advance(-1));
    document.getElementById('replay-step').addEventListener('click', () => advance(1));
    document.getElementById('replay-slider').addEventListener('input', (event) => { state.pos = Number(event.target.value); renderReplay(); });
    screen.querySelector('.seq').scrollTop = Math.max(0, idx * 24 - 80);
  }
  function pairStats(first, second) {
    const row = state.leaderboardData.rows.find((item) => item.id === first.id);
    const entries = row.perSeed.filter((item) => item.opponent === second.name);
    let wins = 0, draws = 0, losses = 0, firstScore = 0, secondScore = 0;
    entries.forEach((item) => {
      if (item.outcome === 'a') wins++; else if (item.outcome === 'draw') draws++; else losses++;
      firstScore += item.score;
      secondScore += item.rival;
    });
    const total = entries.length || 1;
    return `${first.name} vs ${second.name} · ${wins}W ${draws}D ${losses}L · avg ${(firstScore / total).toFixed(1)}–${(secondScore / total).toFixed(1)}`;
  }
  function renderLeaderboard() {
    if (!state.leaderboardData) state.leaderboardData = window.roundRobinLeaderboard(window.BOT_LIST, window.LEADERBOARD_SEEDS);
    const data = state.leaderboardData;
    const pairs = [];
    for (let i = 0; i < window.BOT_LIST.length; i++) for (let j = i + 1; j < window.BOT_LIST.length; j++) pairs.push(pairStats(window.BOT_LIST[i], window.BOT_LIST[j]));
    document.getElementById('screen-leaderboard').innerHTML = `<div class="wrap"><div class="lb-head"><h2>Round-robin leaderboard — all 6 built-in bots</h2><span class="chip">seeds ${data.seeds.join(' · ')}</span><span class="chip">seats swapped inside each duel</span><span class="chip">3 pts win · 1 pt draw</span><span class="spacer"></span><span class="chip">${data.matches / 2} duels</span></div><div class="panel tablewrap"><table class="grid"><thead><tr><th>#</th><th>Bot</th><th>Kind</th><th>W</th><th>D</th><th>L</th><th>Points</th><th>Avg score</th><th>Matches</th></tr></thead><tbody>${data.rows.map((row, i) => `<tr class="${i === 0 ? 'first' : ''}"><td>${i + 1}</td><td>${esc(row.name)}</td><td>${esc(row.kind)}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td><td>${row.points}</td><td>${row.avgScore.toFixed(1)}</td><td>${row.matches}</td></tr>`).join('')}</tbody></table></div><div class="panel" style="flex:1;min-height:0"><h2>Per-pair detail — 3 duels per pair (3 seeds, seats swapped inside each duel)</h2><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:5px 14px">${pairs.map((line) => `<div class="legrow">${esc(line)}</div>`).join('')}</div></div></div>`;
  }
  function orderDescription(log, change, key, id) {
    const legObj = log.legs[change.leg - 1];
    const record = change[key];
    const winner = winnerName(log, legObj, record);
    const version = change.leg === 1 ? 'a' : 'b';
    const opponent = version === 'a' ? 'b' : 'a';
    return `${esc(id)} bid ${bidText(record.bids[version])} vs ${esc(seatName(legObj, opponent))} ${bidText(record.bids[opponent])} · winner ${esc(winner)} · score ${record.scoreAfter[version]}–${record.scoreAfter[opponent]} · cap ${record.capacityAfter[version]}–${record.capacityAfter[opponent]}`;
  }
  function renderCompare() {
    if (!state.compareData) state.compareData = window.compareBotVersions(window.BOTS[state.compareX], window.BOTS[state.compareY], window.COMPARE_OPPONENTS, window.COMPARE_SEEDS);
    const screen = document.getElementById('screen-compare');
    const selected = state.compareData.opponents.find((item) => item.opponent === state.compareOpponent) || state.compareData.opponents[0];
    const xDuel = selected.x.duels.find((item) => item.seed === 42 && item.seat === 'a');
    const yDuel = selected.y.duels.find((item) => item.seed === 42 && item.seat === 'a');
    const changed = window.changedOrders(xDuel.log, yDuel.log).sort((a, b) => Number(b.xRecord.winner !== b.yRecord.winner) - Number(a.xRecord.winner !== a.yRecord.winner) || a.leg - b.leg || a.order - b.order);
    const flips = changed.filter((item) => item.xRecord.winner !== item.yRecord.winner).length;
    const botById = (id) => window.BOTS[id].name;
    screen.innerHTML = `<div class="wrap"><div class="lb-head"><h2>Version comparison</h2><select id="cmp-x">${botOptions(state.compareX)}</select><select id="cmp-y">${botOptions(state.compareY)}</select><label for="cmp-opp">changed orders vs</label><select id="cmp-opp">${window.COMPARE_OPPONENTS.map((id) => `<option value="${id}" ${id === state.compareOpponent ? 'selected' : ''}>${esc(botById(id))}</option>`).join('')}</select><span class="chip">same 3 opponents · seeds 42 · 7 · 2026 · both seats</span></div><div class="panel tablewrap"><table class="grid"><thead><tr><th>Opponent</th><th>X W-D-L</th><th>X avg</th><th>Y W-D-L</th><th>Y avg</th><th>Δ avg (X−Y)</th><th>Δ wins</th></tr></thead><tbody>${state.compareData.opponents.map((item) => `<tr class="${item.opponent === state.compareOpponent ? 'hl' : ''}"><td>${esc(botById(item.opponent))}</td><td>${item.x.wins}-${item.x.draws}-${item.x.losses}</td><td>${item.x.avgScore.toFixed(1)}</td><td>${item.y.wins}-${item.y.draws}-${item.y.losses}</td><td>${item.y.avgScore.toFixed(1)}</td><td class="${item.delta.avgScore > 0 ? 'up' : item.delta.avgScore < 0 ? 'down' : 'flat'}">${item.delta.avgScore.toFixed(1)}</td><td>${item.delta.wins}</td></tr>`).join('')}</tbody></table></div><div class="panel changes scroll"><h2>Changed orders — ${esc(botById(state.compareX))} vs ${esc(botById(state.compareY))} against ${esc(botById(selected.opponent))}, seed 42, version in seat a: ${changed.length} changed, ${flips} winner flips</h2>${changed.map((item) => `<div class="chg"><span class="loc">Leg ${item.leg} · #${item.order}</span><span><span class="chip ${item.xRecord.winner !== item.yRecord.winner ? 'warn' : ''}">${item.xRecord.winner !== item.yRecord.winner ? 'flip' : 'bid'}</span></span><span class="xv">${orderDescription(xDuel.log, item, 'xRecord', 'X')}</span><span class="yv">${orderDescription(yDuel.log, item, 'yRecord', 'Y')}</span></div>`).join('')}</div></div>`;
    const recompute = () => { state.compareX = validBot(document.getElementById('cmp-x').value, 'taktik-x'); state.compareY = validBot(document.getElementById('cmp-y').value, 'taktik-y'); state.compareOpponent = document.getElementById('cmp-opp').value; state.compareData = null; renderCompare(); };
    document.getElementById('cmp-x').addEventListener('change', recompute);
    document.getElementById('cmp-y').addEventListener('change', recompute);
    document.getElementById('cmp-opp').addEventListener('change', recompute);
  }
  function devMeta(log) {
    return `<span class="chip">seed ${log.seed}</span><span class="chip">hash ${esc(log.hash)}</span><span class="chip">${esc(log.bots.a)} vs ${esc(log.bots.b)}</span><span class="chip">${log.totals.a}–${log.totals.b}</span><span class="chip">${log.outcome === 'draw' ? 'draw' : `${esc(log.bots[log.outcome])} wins`}</span>`;
  }
  function renderDeveloper() {
    const screen = document.getElementById('screen-developer');
    if (!state.devLog) state.devLog = state.log;
    const text = state.devText === null ? window.exportDuelLogJson(state.devLog) : state.devText;
    screen.innerHTML = `<div class="cols"><div class="col"><div class="panel" style="height:100%;display:flex;flex-direction:column"><h2>Bot interface — a bot is one function</h2><pre class="code">${esc(window.botInterfaceExample())}</pre>${legRow('Add a bot', 'add {id,name,kind,bid} to BOT_LIST in bots.js')}${legRow('Validity', 'integer > 3×size, ≤ ceiling, capacity ≥ size; null = pass')}${legRow('Determinism', 'no Math.random, Date, or network')}</div></div><div class="col"><div class="panel logview"><h2>Duel log JSON — export / import</h2><div class="meta">${devMeta(state.devLog)}</div><textarea class="io" id="dev-io">${esc(text)}</textarea><div class="btnrow"><button id="dev-download">Download JSON</button><button id="dev-copy">Copy current duel</button><button id="dev-import" class="primary">Import from box</button></div><div class="legrow" id="dev-status">${esc(state.devStatus)}</div></div></div></div>`;
    document.getElementById('dev-download').addEventListener('click', () => window.downloadTextFile(window.duelLogFilename(state.devLog), window.exportDuelLogJson(state.devLog)));
    document.getElementById('dev-copy').addEventListener('click', () => { state.devText = window.exportDuelLogJson(state.devLog); renderDeveloper(); });
    document.getElementById('dev-import').addEventListener('click', () => {
      const input = document.getElementById('dev-io').value;
      const result = window.importDuelLogJson(input);
      if (result.ok) { state.devLog = result.log; state.devText = null; state.devStatus = `Imported OK — hash verified, seed ${result.log.seed}, ${result.log.bots.a} ${result.log.totals.a}–${result.log.totals.b} ${result.log.bots.b}`; }
      else { state.devText = input; state.devStatus = `Import failed: ${result.error}`; }
      renderDeveloper();
    });
    document.getElementById('dev-io').addEventListener('input', (event) => { state.devText = event.target.value; });
  }
  function init() {
    state.log = window.runDuel(window.BOTS[state.aId], window.BOTS[state.bId], state.seed);
    state.devLog = state.log;
    document.querySelectorAll('.tab[data-tab]').forEach((button) => button.addEventListener('click', () => showTab(button.dataset.tab)));
    showTab(state.tab);
  }

  document.addEventListener('keydown', (event) => {
    if (state.tab !== 'arena' && state.tab !== 'replay') return;
    if (event.key === 'ArrowRight') { event.preventDefault(); advance(1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); advance(-1); }
  });

  init();
})();
