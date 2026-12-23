/* 畫面、動畫與流程 */
const $ = id => document.getElementById(id);
const money = n => (n < 0 ? '-$' : '$') + Math.abs(n);
const roundsText = n => (n === Infinity ? '∞' : String(n));
const wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 250) : ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let S = Logic.newState();
let table = 'dice', pick = 'odd', bet = CONFIG.MIN_BET;
let busy = false, dealt = null, soundOn = true;

/* ---------- 存檔（重新整理不會弄丟儲值紀錄） ---------- */
function save() { try { localStorage.setItem(CONFIG.SAVE_KEY, JSON.stringify(S)); } catch {} }
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(CONFIG.SAVE_KEY));
    if (!s || s.finished || !s.history.length) return null;
    if (s.roundsLeft === null) s.roundsLeft = Infinity;   // JSON 存不了 Infinity
    return s;
  } catch { return null; }
}

/* ---------- 8-bit 音效 ---------- */
let audio;
function beep(notes, len = 0.08, type = 'square') {
  if (!soundOn) return;
  try {
    audio ??= new AudioContext();
    audio.resume();
    notes.forEach((f, i) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * len;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + len);
    });
  } catch {}
}
const SFX = {
  tick: () => beep([420], 0.03), win: () => beep([523, 659, 784, 1047]), lose: () => beep([294, 220, 147], 0.14),
  coin: () => beep([988, 1319], 0.09), clear: () => beep([523, 523, 659, 784, 659, 784, 1047], 0.13), burp: () => beep([110, 92, 78, 70], 0.09, 'sawtooth'),
};

/* ---------- 莊家台詞 ---------- */
const LINES = {
  hello: ['挑一張桌子，下注吧。', '（盯著你，但好像又沒在看你）'],
  dice: ['奇數還是偶數？我都可以。', '骰子我舔過了，很公平。'],
  bag: ['十顆球，六顆是空氣。', '手伸進去，不要摸我的零食。'],
  cards: ['兩張好牌，一張地雷。', '我洗牌很認真，雖然手很短。'],
  win: ['呱。你贏了。', '運氣不錯嘛，呱。', '我的籌碼……'],
  big: ['呱？！那顆球怎麼在裡面！'],
  streak: ['小蟾蜍爬上來看熱鬧了。', '連勝？我頭上越來越重了。'],
  lose: ['籌碼好吃。', '謝謝招待，呱。', '再來一次嘛。'],
  rich: ['你夠買通行證了。要收手嗎？'],
};
const say = key => { $('speech').textContent = LINES[key][Logic.randInt(LINES[key].length)]; };

/* ---------- 繪製 ---------- */
function render(shown = {}) {
  const balance = shown.balance ?? S.balance;
  $('balance').textContent = money(balance);
  $('target').textContent = `/ ${money(CONFIG.TARGET)}`;
  $('bar').style.width = Math.min(100, balance / CONFIG.TARGET * 100) + '%';
  $('rounds').textContent = roundsText(shown.rounds ?? S.roundsLeft);
  if (!shown.keepStreak) {
    $('streak').textContent = S.winStreak ? `${S.winStreak} 連勝` : '0';
    $('lamp').textContent = `下一場贏 +$${CONFIG.STREAK_BONUS}`;
    $('lamp').style.visibility = S.winStreak ? 'visible' : 'hidden';
    $('streak-box').classList.toggle('on', S.winStreak > 0);
    Boss.stack = S.winStreak;
    $('cashout').hidden = !Logic.canCashOut(S);
    renderLog($('log'));
    renderPool();
  }
  if (!busy) bet = Logic.clampBet(S, bet);
  $('bet').textContent = money(bet);
  const ok = !busy && Logic.canBet(S, bet);
  $('go').disabled = !ok;
  $('go').textContent = dealt ? '選一張牌' : { dice: '擲骰', bag: '抽一球', cards: '洗牌發牌' }[table];
  $('bet-down').disabled = !ok || bet <= CONFIG.MIN_BET;
  $('bet-up').disabled = !ok || bet + CONFIG.MIN_BET > S.balance;
  $('bet-half').disabled = $('bet-max').disabled = !ok;
  document.querySelectorAll('#tabs button, .opt').forEach(b => { b.disabled = busy; });
  $('cashout').disabled = $('restart').disabled = busy;
}
function renderLog(ol) {
  ol.replaceChildren(...S.history.slice().reverse().map(h => {
    const li = document.createElement('li');
    const cells = h.type === 'topup'
      ? ['＄', `儲值現金 ${money(h.cash)}（${[h.rounds && `${h.rounds} 回合`, h.chips && `籌碼 ${money(h.chips)}`].filter(Boolean).join('、')}）`, h.chips ? `+${money(h.chips)}` : '']
      : [`${h.no}.`, `${h.table} ${money(h.bet)}　${h.detail}${h.bonus ? `，連勝 +$${h.bonus}` : ''}`, (h.net > 0 ? '+' : '') + money(h.net)];
    cells.forEach((t, i) => {
      const s = document.createElement('span'); s.textContent = t;
      if (i === 2) s.className = h.type === 'topup' || h.net > 0 ? 'plus' : 'minus';
      li.append(s);
    });
    return li;
  }));
  if (!S.history.length) ol.innerHTML = '<li class="none">還沒下過注。</li>';
}
function renderPool() {
  $('pool').innerHTML = CONFIG.BAG_BALLS.map(b => {
    const n = S.bag.filter(m => m === b.mult).length;
    return `<div><div class="dots">${`<i style="background:${b.color}"></i>`.repeat(n)}</div>${b.mult ? '×' + b.mult : '空包彈'}<br>${Math.round(n / S.bag.length * 100)}%</div>`;
  }).join('');
}
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function showDie(n) {
  $('die').innerHTML = Array.from({ length: 9 }, (_, i) => `<i class="${PIPS[n].includes(i) ? 'on' : ''}"></i>`).join('');
  $('die').classList.toggle('one', n === 1);
}
function buildCards() {
  $('cards').replaceChildren(...Array.from({ length: CONFIG.CARD_WIN_COUNT + CONFIG.CARD_LOSE_COUNT }, (_, i) => {
    const c = document.createElement('button');
    c.className = 'card'; c.disabled = true; c.setAttribute('aria-label', `第 ${i + 1} 張牌`);
    c.innerHTML = '<span class="face back"><canvas></canvas></span><span class="face front"><canvas></canvas><span></span></span>';
    paintMiniToad(c.querySelector('.back canvas'));
    c.onclick = () => chooseCard(i);
    return c;
  }));
}
function selectTable(name) {
  if (busy) return;
  table = name;
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.table === name));
  document.querySelectorAll('.game').forEach(g => { g.hidden = g.dataset.game !== name; });
  clearResult(); say(name); render();
}
const RULES = {
  dice: `猜中奇偶，拿回下注 ×${CONFIG.DICE_WIN_MULT}`,
  bag: CONFIG.BAG_REPLACE ? '每次抽 1 球，抽完放回' : '每次抽 1 球，抽完不放回',
  cards: `${CONFIG.CARD_WIN_COUNT} 張幸運牌 ×${CONFIG.CARD_WIN_MULT}，${CONFIG.CARD_LOSE_COUNT} 張地雷 ×${CONFIG.CARD_LOSE_MULT}`,
};
function clearResult() {
  $('result').className = 'result'; $('result').textContent = RULES[table];
  $('ball').style.opacity = 0;
  if (table === 'cards') buildCards();
}

/* ---------- 一回合 ---------- */
function begin() {
  clearResult();
  busy = true;
  render({ balance: S.balance - bet, rounds: S.roundsLeft - 1, keepStreak: true });   // 畫面先扣注
}
async function play() {
  if (busy || !Logic.canBet(S, bet)) return;
  begin();
  if (table === 'dice') {
    const { face, entry } = Logic.rollDice(S, bet, pick); save();   // 結果先存檔，重新整理也躲不掉
    const die = $('die');
    if (!calm) die.animate([
      { transform: 'translate(-90px,-50px) rotate(-360deg)' }, { transform: 'translate(-50px,30px) rotate(-210deg)' },
      { transform: 'translate(-10px,-34px) rotate(-90deg)' }, { transform: 'translate(14px,20px) rotate(0)' },
      { transform: 'translate(6px,-10px) rotate(0)' }, { transform: 'none' }], { duration: 1250, easing: 'ease-out' });
    for (let i = 0, last = 0; i < 12; i++) {
      last = last % 6 + 1 + Logic.randInt(5); last = (last - 1) % 6 + 1;
      showDie(last); SFX.tick(); await wait(55 + i * 9);
    }
    showDie(face); await wait(350);
    finish(entry);
  } else if (table === 'bag') {
    const { mult, entry } = Logic.drawBall(S, bet); save();
    if (!calm) $('bag').animate([0, -9, 8, -7, 9, -5, 0].map((r, i) => ({ transform: `translate(${r}px,${i % 2 ? -5 : 0}px) rotate(${r}deg)` })), { duration: 480, iterations: 2 });
    for (let i = 0; i < 6; i++) { SFX.tick(); await wait(160); }
    const ball = $('ball');
    ball.textContent = mult ? `×${mult}` : '空';
    ball.style.background = CONFIG.BAG_BALLS.find(b => b.mult === mult).color;
    ball.style.opacity = 1;
    ball.animate([{ transform: 'translate(-94px,10px)' }, { transform: 'translate(-70px,-50px)', offset: .4 }, { transform: 'translateY(16px)', offset: .8 }, { transform: 'none' }], { duration: 560, easing: 'steps(14)' });
    await wait(700);
    finish(entry);
  } else {
    dealt = Logic.dealCards();     // 牌面在這裡就決定好了，之後不再更動
    render({ balance: S.balance - bet, rounds: S.roundsLeft - 1, keepStreak: true });
    const cards = [...$('cards').children];
    for (let k = 0; k < 5; k++) {
      const a = Logic.randInt(cards.length), b = (a + 1 + Logic.randInt(cards.length - 1)) % cards.length;
      const dx = cards[b].offsetLeft - cards[a].offsetLeft;
      SFX.tick();
      if (!calm) [[a, dx, -14], [b, -dx, 14]].forEach(([i, x, y]) => cards[i].animate(
        [{ transform: 'none' }, { transform: `translate(${x / 2}px,${y}px)` }, { transform: `translate(${x}px,0)` }], { duration: 210, easing: 'ease-in-out' }));
      await wait(225);
    }
    cards.forEach(c => { c.disabled = false; c.classList.add('live'); });
    $('result').textContent = '選一張翻開';
    cards[Math.floor(cards.length / 2)].focus({ preventScroll: true });
  }
}
async function chooseCard(i) {
  if (!dealt) return;
  const layout = dealt; dealt = null;
  const entry = Logic.pickCard(S, bet, layout, i); save();
  const cards = [...$('cards').children];
  cards.forEach((c, k) => {
    c.disabled = true; c.classList.remove('live');
    const win = layout[k] === 'win', front = c.querySelector('.front');
    front.classList.add(layout[k]);
    paintMap(front.querySelector('canvas'), MAPS[win ? 'star' : 'mine']);
    front.querySelector('span').textContent = `×${win ? CONFIG.CARD_WIN_MULT : CONFIG.CARD_LOSE_MULT}`;
  });
  SFX.tick(); cards[i].classList.add('flip');
  await wait(900);
  cards.forEach((c, k) => { if (k !== i) c.classList.add('flip', 'dim'); });
  await wait(500);
  finish(entry);
}
async function finish(e) {
  const r = $('result');
  r.className = `result show ${e.win ? 'win' : 'lose'}`;
  r.textContent = e.win ? `贏了！淨賺 +${money(e.net)}` : `沒中，${money(e.net)}`;
  if (e.bonus) r.append(Object.assign(document.createElement('small'), { textContent: `含連勝加成 +$${e.bonus}` }));
  render();
  if (e.win) { SFX.win(); coins(); Boss.set('shock'); } else { SFX.lose(); Boss.set('smug'); }
  say(Logic.canCashOut(S) ? 'rich' : !e.win ? 'lose' : e.mult >= 5 ? 'big' : S.winStreak > 1 ? 'streak' : 'win');
  const rescue = Logic.needsRescue(S);
  await wait(rescue ? 1700 : 500);
  busy = false; render();
  if (rescue) openRescue(); else $('go').focus({ preventScroll: true });
}
function coins() {
  if (calm) return;
  for (let i = 0; i < 12; i++) {
    const c = document.createElement('i'), x = (i - 5.5) * 22;
    $('burst').append(c);
    c.animate([{ transform: 'none' }, { transform: `translate(${x * .6}px,-${50 + i * 17 % 50}px)`, offset: .4 }, { transform: `translate(${x}px,80px)` }],
      { duration: 900, easing: 'steps(14)' }).onfinish = () => c.remove();
  }
}

/* ---------- 對話框 ---------- */
function openBox(html) {
  $('overlay').innerHTML = `<div class="box" role="dialog" aria-modal="true">${html}</div>`;
  $('overlay').hidden = false; $('view').inert = true; $('overlay').scrollTop = 0;
}
function closeBox() {
  $('overlay').hidden = true; $('overlay').replaceChildren(); $('view').inert = false;
  $('go').focus({ preventScroll: true });
}
function portrait(mood) {
  const c = $('portrait'); c.width = 112; c.height = 68;
  drawToad(c.getContext('2d'), 56, 65, 1, { mood });
}
function openIntro() {
  const text = `你在 28 號道路抄近路時，不小心誤闖了『金蟾蜍地下賭場』！
莊家是一隻圓滾滾、眼神空洞的非洲金蟾蜍。
想活著離開？先用 ${money(CONFIG.INITIAL_BALANCE)} 滾到 ${money(CONFIG.TARGET)} 買通行證吧！`;
  openBox(`<canvas class="portrait" id="portrait"></canvas>
    <div class="story"><span class="ghost"></span><span id="typed" aria-hidden="true"></span></div>
    <div class="row" style="margin-top:14px"><button data-b id="skip">跳過</button><button class="primary" id="next">顯示全文</button></div>`);
  portrait();
  $('overlay').querySelector('.ghost').textContent = text;
  let i = 0;
  const all = () => { clearInterval(timer); i = text.length; $('typed').textContent = text; $('next').textContent = '進場'; $('skip').hidden = true; $('next').focus(); };
  const timer = setInterval(() => {
    $('typed').textContent = text.slice(0, ++i);
    if (i % 3 === 0 && audio) SFX.tick();
    if (i >= text.length) all();
  }, 45);
  const enter = () => { clearInterval(timer); SFX.coin(); closeBox(); say('hello'); };
  $('skip').onclick = enter;
  $('next').onclick = () => (i < text.length ? all() : enter());
  $('next').focus();
  if (calm) all();
}
function openResume(saved) {
  openBox(`<h1>上一局還沒結束</h1>
    <p>籌碼 ${money(saved.balance)}，剩餘 ${roundsText(saved.roundsLeft)} 回合，已儲值現金 ${money(saved.totalCashSpent)}。</p>
    <div class="row"><button id="fresh">重新開始</button><button class="primary" id="keep">繼續這一局</button></div>`);
  $('keep').onclick = () => { S = saved; closeBox(); render(); say('hello'); if (Logic.needsRescue(S)) openRescue(); };
  $('fresh').onclick = reset;
  $('keep').focus();
}
function openRestart() {
  openBox(`<h1>重新開始？</h1><p>這一局的籌碼、紀錄和儲值金額（${money(S.totalCashSpent)}）都會清掉。</p>
    <div class="row"><button id="yes">清掉重來</button><button class="primary" data-b id="no">繼續玩</button></div>`);
  $('yes').onclick = reset; $('no').onclick = closeBox; $('no').focus();
}
function reset() {
  S = Logic.newState(); bet = CONFIG.MIN_BET; busy = false; dealt = null;
  save(); selectTable('dice'); openIntro();
}
function openRescue() {
  const noRounds = S.roundsLeft <= 0, noChips = S.balance < CONFIG.MIN_BET, rich = Logic.canCashOut(S);
  let r = noRounds ? 1 : 0, c = noChips ? CONFIG.MIN_BET : 0;
  const why = noRounds && noChips ? '回合和籌碼都用完了' : noRounds ? '回合用完了' : '籌碼不夠下注了';
  openBox(`<h1>${why}</h1>
    <p>${rich ? '籌碼已經達標，可以直接收手，也可以加購回合繼續拚。' : '金蟾蜍推來一台收銀機。儲值就能繼續玩。'}</p>
    <div class="shop"><div>買回合<br><small>現金 ${money(CONFIG.CASH_PER_ROUND)} / 1 回合</small></div>
      <div class="ctl"><button id="r-" aria-label="減少回合">-</button><output id="r"></output><button id="r+" aria-label="增加回合">+</button></div></div>
    <div class="shop"><div>買籌碼<br><small>現金 1：1 兌換</small></div>
      <div class="ctl"><button id="c0">清除</button><output id="c"></output>${CONFIG.CHIP_QUICK_ADD.map(n => `<button data-chip="${n}">+$${n}</button>`).join('')}</div></div>
    <div class="total"><span>請把現金放進收銀機</span><b id="sum"></b></div>
    <p id="need" role="status"></p>
    <div class="row"><button id="leave">${rich ? '收手領獎勵' : '放棄離場'}</button><button class="primary" id="pay">確認儲值</button></div>`);
  const draw = () => {
    $('r').textContent = r; $('c').textContent = money(c); $('sum').textContent = money(Logic.topUpCost(r, c));
    $('r-').disabled = r === 0; $('c0').disabled = c === 0;
    const lackR = S.roundsLeft + r <= 0, lackC = S.balance + c < CONFIG.MIN_BET;
    $('pay').disabled = lackR || lackC;
    $('need').textContent = lackR ? '至少要買 1 回合才能繼續。' : lackC ? `籌碼至少要有 ${money(CONFIG.MIN_BET)} 才能下注。`
      : `儲值後：籌碼 ${money(S.balance + c)}，剩餘 ${roundsText(S.roundsLeft + r)} 回合。`;
  };
  $('r-').onclick = () => { r--; draw(); };
  $('r+').onclick = () => { r++; draw(); };
  $('c0').onclick = () => { c = 0; draw(); };
  $('overlay').querySelectorAll('[data-chip]').forEach(b => { b.onclick = () => { c += +b.dataset.chip; SFX.tick(); draw(); }; });
  $('pay').onclick = () => { Logic.topUp(S, r, c); save(); SFX.coin(); clearResult(); closeBox(); render(); say('hello'); };
  $('leave').onclick = () => endGame(rich ? 'win' : 'quit');
  draw(); (rich ? $('leave') : $('pay')).focus();
}
function endGame(kind) {
  S.finished = kind; save(); render();
  const win = kind === 'win';
  openBox(`<div class="trophy"><canvas class="portrait" id="portrait"></canvas>${win ? '<canvas class="badge" id="badge"></canvas>' : ''}</div>
    <h1>${win ? '恭喜過關！' : '挑戰失敗'}</h1>
    <p>${win ? '金蟾蜍打了個嗝，把通行證塞進你手裡。獲得賭場徽章，前往下一關！' : '金蟾蜍打了個哈欠，把你推回 28 號道路。下次再來。'}</p>
    <dl><dt>最終籌碼</dt><dd>${money(S.balance)}</dd><dt>總回合數</dt><dd>${S.roundsPlayed}</dd>
      <dt>最高連勝</dt><dd>${S.bestStreak}</dd><dt>累積儲值現金</dt><dd>${money(S.totalCashSpent)}</dd></dl>
    <ol id="end-log" tabindex="0" aria-label="每回合紀錄"></ol>
    <div class="row"><button class="primary" id="again">再玩一次</button></div>`);
  portrait(win ? 'burp' : 'smug');
  if (win) { paintBadge($('badge')); SFX.burp(); setTimeout(SFX.clear, 500); }
  renderLog($('end-log'));
  $('again').onclick = reset; $('again').focus({ preventScroll: true });
}

/* ---------- 操作：滑鼠／觸控、鍵盤方向鍵、機身按鍵 ---------- */
function press(key) {
  const scope = $('overlay').hidden ? $('view') : $('overlay');
  if (key === 'b') { scope.querySelector('[data-b]')?.click(); return; }
  const active = scope.contains(document.activeElement) ? document.activeElement : null;
  const list = [...scope.querySelectorAll('button:not(:disabled)')].filter(b => b.offsetParent);
  if (!active) { (scope.querySelector('.primary:not(:disabled), .go:not(:disabled)') || list[0])?.focus(); return; }
  if (key === 'a') { active.click(); return; }
  const mid = el => { const q = el.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };
  const [ax, ay] = mid(active), vert = key === 'up' || key === 'down', sign = key === 'up' || key === 'left' ? -1 : 1;
  let best, score = Infinity;
  for (const b of list) {
    if (b === active) continue;
    const [x, y] = mid(b), main = (vert ? y - ay : x - ax) * sign, cross = Math.abs(vert ? x - ax : y - ay);
    if (main < 6 || (!vert && cross > 60)) continue;
    const v = main + cross * (vert ? 0.4 : 2);
    if (v < score) { score = v; best = b; }
  }
  best?.focus();
}
addEventListener('keydown', e => {
  const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', z: 'a', x: 'b', Escape: 'b' }[e.key];
  if (!k || e.ctrlKey || e.metaKey || e.altKey || (e.repeat && (k === 'a' || k === 'b'))) return;
  e.preventDefault(); press(k);
});
document.querySelectorAll('[data-key]').forEach(b => {
  b.addEventListener('pointerdown', e => e.preventDefault());
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', () => press(b.dataset.key));
});
document.querySelectorAll('#tabs button').forEach(b => { b.onclick = () => { SFX.tick(); selectTable(b.dataset.table); }; });
document.querySelectorAll('.opt').forEach(b => {
  b.onclick = () => { pick = b.dataset.pick; SFX.tick(); document.querySelectorAll('.opt').forEach(o => o.setAttribute('aria-pressed', o === b)); };
});
const setBet = v => { bet = Logic.clampBet(S, v); SFX.tick(); render(); };
$('bet-down').onclick = () => setBet(bet - CONFIG.MIN_BET);
$('bet-up').onclick = () => setBet(bet + CONFIG.MIN_BET);
$('bet-half').onclick = () => setBet(S.balance / 2);
$('bet-max').onclick = () => setBet(S.balance);
$('go').onclick = play;
$('cashout').onclick = () => { if (!busy && Logic.canCashOut(S)) endGame('win'); };
$('restart').onclick = openRestart;
$('sound').onclick = () => {
  soundOn = !soundOn; $('sound').setAttribute('aria-pressed', soundOn); $('sound').textContent = `音效 ${soundOn ? '開' : '關'}`; SFX.tick();
};

/* ---------- 啟動 ---------- */
Boss.init($('boss'));
paintMap($('bag'), MAPS.bag);
{ const c = document.createElement('canvas'); paintBadge(c); document.querySelector('link[rel=icon]').href = c.toDataURL(); }
showDie(5); clearResult(); render(); say('hello');
{ const saved = load(); saved ? openResume(saved) : openIntro(); }
