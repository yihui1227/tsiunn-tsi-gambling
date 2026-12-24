/* 畫面、動畫與流程 */
const $ = id => document.getElementById(id);
const money = n => (n < 0 ? '-$' : '$') + Math.abs(n);
const roundsText = n => (n === Infinity ? '∞' : String(n));
const wait = ms => new Promise(r => setTimeout(r, calm ? Math.min(ms, 250) : ms));
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let S = Logic.newState();
let table = 'dice', pick = 'odd', bet = CONFIG.MIN_BET;
let busy = false, cups = null, soundOn = true, at = 'lobby';
const sleep = ms => new Promise(r => setTimeout(r, ms));   // 猜杯的洗牌一定要看得到，不受「減少動態」影響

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

/* ---------- 三張桌子 ---------- */
const bagOdds = m => CONFIG.BAG_BALLS.find(b => b.mult === m);
const TABLES = {
  dice: { name: '骰子桌', go: '擲骰', idle: '選奇數或偶數，再擲骰',
    rule: `猜骰子朝上的點數是奇數還是偶數。猜中拿回下注 ×${CONFIG.DICE_WIN_MULT}，猜錯歸零。` },
  bag: { name: '抽袋桌', go: '抽一球', idle: CONFIG.BAG_REPLACE ? '每次抽 1 球，抽完放回' : '每次抽 1 球，抽完不放回',
    rule: `袋子裡有 ${Logic.fullBag().length} 顆球：${bagOdds(0)?.count ?? 0} 顆空包彈歸零，${bagOdds(1) ? `${bagOdds(1).count} 顆 ×1 退回本金，` : ''}其他是 ${CONFIG.BAG_BALLS.filter(b => b.mult > 1).map(b => `×${b.mult}`).join('、')}。` },
  cups: { name: '猜杯桌', go: '開始洗杯', idle: '看清楚小青蛙躲在哪',
    rule: `先看小青蛙在哪，杯子蓋上洗牌後把牠找出來。選對拿回下注 ×${CONFIG.CUP_WIN_MULT}，選錯歸零。連勝越多，洗得越快。` },
};
const LINES = {
  hello: ['挑一張桌子吧，呱。', '（盯著你，但好像又沒在看你）'],
  dice: ['奇數還是偶數？我都可以。', '骰子我舔過了，很公平。'],
  bag: [`${Logic.fullBag().length} 顆球，${CONFIG.BAG_BALLS.find(b => !b.mult)?.count ?? 0} 顆是空氣。`, '不要摸到我的零食。'],
  cups: ['眼睛要跟緊喔。', '我手短，但是很快。'],
  win: ['呱。你贏了。', '運氣不錯嘛，呱。', '我的籌碼……'],
  big: ['嗚……那是我存很久的……'],
  streak: ['又贏？你是不是偷看！', '我要生氣了，呱！'],
  bet: ['下這麼大？我喜歡。', '籌碼的味道……好香。'],
  even: ['還你啦，呱。', '這次先不吃。'],
  lose: ['籌碼好吃。', '謝謝招待，呱。', '再來一次嘛。'],
  rich: ['夠換徽章了，要收手嗎？'],
};
const line = key => LINES[key][Logic.randInt(LINES[key].length)];
const say = key => { $('speech').textContent = line(key); };

let moodTimer;
function mood(m, ms = 2400) {
  clearTimeout(moodTimer);
  $('toad-img').src = `assets/toad-${m}.webp`;
  if (m !== 'idle') moodTimer = setTimeout(() => mood('idle'), ms);
}
['smug', 'shock', 'burp', 'happy', 'angry', 'cry', 'greedy'].forEach(m => { new Image().src = `assets/toad-${m}.webp`; });

/* ---------- 換頁 ---------- */
function goLobby() {
  at = 'lobby'; $('lobby').hidden = false; $('room').hidden = true;
  showTable(null); render();
}
function showTable(name) {
  document.querySelectorAll('.spot').forEach(b => b.setAttribute('aria-pressed', b.dataset.table === name));
  $('lobby').classList.toggle('picked', !!name);
  if (!name) {
    $('talk').innerHTML = `<p>${line('hello')}</p><div class="row"><button id="open-log">紀錄</button><button id="sound"></button><button id="restart">重來</button></div>`;
    const label = () => { $('sound').textContent = `音效 ${soundOn ? '開' : '關'}`; };
    label();
    $('sound').onclick = () => { soundOn = !soundOn; label(); SFX.tick(); };
    $('open-log').onclick = openLog; $('restart').onclick = openRestart;
    return;
  }
  const t = TABLES[name];
  $('talk').innerHTML = `<div><h2>${t.name}</h2><p>${t.rule}</p></div><div class="row"><button data-b id="other">換一桌</button><button class="primary" id="sit">坐下來玩</button></div>`;
  $('other').onclick = () => { showTable(null); document.querySelector(`.spot[data-table=${name}]`).focus(); };
  $('sit').onclick = () => { SFX.coin(); enterRoom(name); };
  $('sit').focus({ preventScroll: true });
}
function enterRoom(name) {
  table = name; at = 'room';
  $('lobby').hidden = true; $('room').hidden = false;
  document.querySelectorAll('[data-game]').forEach(g => { g.hidden = g.dataset.game !== name; });
  $('room-name').textContent = TABLES[name].name; $('room-rule').textContent = TABLES[name].rule;
  clearResult(); mood('idle'); say(name); render();
  if (Logic.needsRescue(S)) openRescue(); else $('go').focus({ preventScroll: true });
}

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
    $('cashout').hidden = !Logic.canCashOut(S);
    renderPool();
  }
  if (!busy) bet = Logic.clampBet(S, bet);
  $('bet').textContent = money(bet);
  const ok = !busy && Logic.canBet(S, bet);
  $('go').disabled = !ok;
  $('go').textContent = cups?.live ? '選一個杯子' : TABLES[table].go;
  $('bet-down').disabled = !ok || bet <= CONFIG.MIN_BET;
  $('bet-up').disabled = !ok || bet + CONFIG.MIN_BET > S.balance;
  $('bet-half').disabled = $('bet-max').disabled = !ok;
  document.querySelectorAll('.opt').forEach(b => { b.disabled = busy; });
  $('cashout').disabled = $('back').disabled = busy;
}
function renderLog(ol) {
  ol.replaceChildren(...S.history.slice().reverse().map(h => {
    const li = document.createElement('li');
    const cells = h.type === 'topup'
      ? ['＄', `儲值現金 ${money(h.cash)}（${[h.rounds && `${h.rounds} 回合`, h.chips && `籌碼 ${money(h.chips)}`].filter(Boolean).join('、')}）`, h.chips ? `+${money(h.chips)}` : '']
      : [`${h.no}.`, `${h.table} ${money(h.bet)}　${h.detail}${h.bonus ? `，連勝 +$${h.bonus}` : ''}`, (h.net > 0 ? '+' : '') + money(h.net)];
    cells.forEach((t, i) => {
      const s = document.createElement('span'); s.textContent = t;
      if (i === 2) s.className = h.type === 'topup' || h.net > 0 ? 'plus' : h.net < 0 ? 'minus' : '';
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
function clearResult() {
  $('result').className = 'result'; $('result').textContent = TABLES[table].idle;
  $('ball').style.opacity = 0;
  if (table === 'cups') buildCups();
}

/* ---------- 像素立體骰：在很小的畫布上算 3D，再放大成硬邊像素 ---------- */
const DIE = { w: 132, h: 92, size: 25, tilt: -50 };
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const UP = { 1: [90, 0], 2: [0, 0], 3: [0, -90], 4: [0, 90], 5: [180, 0], 6: [-90, 0] };   // 讓該面朝上的 [繞X, 繞Z]
const FACES = [   // n = 點數、N = 法線、U/V = 貼圖方向（相對兩面相加為 7）
  { n: 1, N: [0, 0, 1], U: [1, 0, 0], V: [0, 1, 0] }, { n: 6, N: [0, 0, -1], U: [-1, 0, 0], V: [0, 1, 0] },
  { n: 3, N: [1, 0, 0], U: [0, 0, -1], V: [0, 1, 0] }, { n: 4, N: [-1, 0, 0], U: [0, 0, 1], V: [0, 1, 0] },
  { n: 2, N: [0, -1, 0], U: [1, 0, 0], V: [0, 0, 1] }, { n: 5, N: [0, 1, 0], U: [1, 0, 0], V: [0, 0, -1] },
];
const TEX = Object.fromEntries(FACES.map(({ n }) => [n, Array.from({ length: 289 }, (_, i) => {   // 17×17 貼圖
  const x = i % 17, y = Math.floor(i / 17), r = n === 1 ? 2 : 1;
  const pip = PIPS[n].some(p => Math.abs(x - (4 + p % 3 * 4)) <= r && Math.abs(y - (4 + Math.floor(p / 3) * 4)) <= r);
  return pip ? (n === 1 ? 2 : 1) : x === 0 || y === 0 || x === 16 || y === 16 ? 3 : 0;
})]));
const SHADES = [['#fffbe6', '#2b2110', '#a83c14', '#d9c27c'], ['#ecdca0', '#2b2110', '#8c300e', '#bf9f58'], ['#cdb26a', '#231a0b', '#74270b', '#94733a']];
const rad = d => d * Math.PI / 180;
const mul = (a, b) => a.map((_, i) => { const r = Math.floor(i / 3) * 3, c = i % 3; return a[r] * b[c] + a[r + 1] * b[c + 3] + a[r + 2] * b[c + 6]; });
const app = (m, v) => [0, 3, 6].map(r => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]);
const rotX = d => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const rotY = d => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rotZ = d => { const c = Math.cos(rad(d)), s = Math.sin(rad(d)); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const diePose = (n, yaw, spin = 0) => mul(rotY(yaw + spin * 150), mul(rotX(UP[n][0] + spin * 360), mul(rotY(spin * 190), rotZ(UP[n][1] - spin * 300))));

function drawDie(pose, px = 0, lift = 0) {
  const g = $('die').getContext('2d'), { w, h, size: s } = DIE;
  const img = g.createImageData(w, h), solid = new Uint8Array(w * h);
  const cx = Math.round(w / 2 + px), ground = 54, cy = Math.round(ground - lift);
  const put = (i, hex, a = 255) => { const v = parseInt(hex.slice(1), 16); img.data.set([v >> 16, v >> 8 & 255, v & 255, a], i * 4); };
  const sw = Math.max(9, 25 - lift * .16), sh = sw * .62;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = ((x - cx) / sw) ** 2 + ((y - ground - 9) / sh) ** 2;
    if (e < .8 || (e < 1 && (x + y) % 2)) put(y * w + x, '#0f1a05', 150);
  }
  const m = mul(rotX(DIE.tilt), pose);
  for (const f of FACES) {
    const N = app(m, f.N); if (N[2] <= .02) continue;            // 背對鏡頭的面不畫
    const U = app(m, f.U), V = app(m, f.V), det = U[0] * V[1] - U[1] * V[0];
    const light = -N[1] * .75 - N[0] * .3 + N[2] * .25, tone = SHADES[light > .55 ? 0 : light > .12 ? 1 : 2];
    const ox = cx + N[0] * s / 2, oy = cy + N[1] * s / 2;
    for (let y = Math.max(0, cy - s); y < Math.min(h, cy + s); y++) for (let x = Math.max(0, cx - s); x < Math.min(w, cx + s); x++) {
      const dx = x + .5 - ox, dy = y + .5 - oy;
      const u = (dx * V[1] - dy * V[0]) / det / s + .5, v = (dy * U[0] - dx * U[1]) / det / s + .5;
      if (u < 0 || v < 0 || u >= 1 || v >= 1) continue;
      put(y * w + x, tone[TEX[f.n][Math.floor(v * 17) * 17 + Math.floor(u * 17)]]); solid[y * w + x] = 1;
    }
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {       // 外框
    const i = y * w + x;
    if (!solid[i] && ((x && solid[i - 1]) || (x < w - 1 && solid[i + 1]) || (y && solid[i - w]) || (y < h - 1 && solid[i + w]))) put(i, '#2b2110');
  }
  g.putImageData(img, 0, 0);
}
async function rollDie(face) {
  const yaw = (Logic.randInt(2) ? 1 : -1) * (22 + Logic.randInt(16)), end = diePose(face, yaw);
  if (calm) { drawDie(end); return wait(250); }
  const hops = [[0, .34, 40], [.34, .62, 26], [.62, .82, 12], [.82, .93, 4]], T = 1500, start = performance.now();
  let hop = 0;
  for (let t = 0; t < 1;) {
    t = Math.min(1, (performance.now() - start) / T);
    const k = hops.findIndex(([a, b]) => t >= a && t < b), [a, b, high] = hops[k] || [0, 1, 0];
    const p = (t - a) / (b - a), lift = k < 0 ? 0 : k === 0 ? high * (1 - p * p) : high * 4 * p * (1 - p);
    if (k !== hop) { SFX.tick(); hop = k; }
    const ease = Math.min(1, t / .93), spin = (1 - ease) ** 2 * 2.2;
    drawDie(diePose(face, yaw, spin), -62 * (1 - ease) ** 1.7, lift);
    await sleep(33);
  }
  drawDie(end); await wait(300);
}

/* ---------- 猜杯：每個杯子的位置都真的在移動，跟得上就找得到 ---------- */
const slotN = i => i - (CONFIG.CUP_COUNT - 1) / 2;
const nextFrame = () => Promise.race([new Promise(r => requestAnimationFrame(r)), sleep(40)]);
function placeCup(c, n, y = 0, k = 1) {
  c.style.setProperty('--n', n); c.style.setProperty('--y', `${y}px`); c.style.setProperty('--k', k);
}
/* 杯子只建立一次，每局只是放回原位，不會重新載入圖片 */
function buildCups() {
  if (!cups) {
    const pea = new Image(); pea.className = 'pea'; pea.src = 'assets/frog.webp'; pea.alt = '';
    const list = Array.from({ length: CONFIG.CUP_COUNT }, (_, i) => {
      const c = document.createElement('button');
      c.className = 'cup'; c.innerHTML = '<img src="assets/cup.webp" alt="">';
      c.onclick = () => chooseCup(i);
      return c;
    });
    $('cups').replaceChildren(pea, ...list);
    cups = { pea, list };
  }
  Object.assign(cups, { slot: cups.list.map((_, i) => i), ball: 0, live: false });
  cups.pea.style.visibility = 'hidden';
  cups.list.forEach((c, i) => { c.className = 'cup'; c.disabled = true; c.style.zIndex = ''; placeCup(c, slotN(i)); });
}
function placePea() {
  cups.pea.style.setProperty('--n', slotN(cups.slot[cups.ball]));
  cups.pea.style.visibility = 'visible';
}
/* 一次換位：moves = [[杯子, 目的位置], …]，可以兩杯互換或三杯同時輪轉；fake = 走到一半又退回去 */
async function moveCups(moves, ms, fake) {
  const { list, slot } = cups;
  const run = moves.map(([i, to], k) => ({ c: list[i], i, to, A: slotN(slot[i]), B: slotN(to), y: [26, -20, 6][k % 3], k: [.08, -.08, 0][k % 3], z: [3, 1, 2][k % 3] }));
  run.forEach(m => { m.c.style.zIndex = m.z; });
  SFX.tick();
  for (let p = 0, last = performance.now(); p < 1;) {
    await nextFrame();
    const now = performance.now();
    p = Math.min(1, p + Math.min(now - last, 50) / ms); last = now;   // 裝置卡頓時變慢，不會跳格
    const arc = Math.sin(p * Math.PI), q = fake ? arc * .45 : p;
    run.forEach(m => placeCup(m.c, m.A + (m.B - m.A) * q, m.y * arc, 1 + m.k * arc));
  }
  run.forEach(m => { if (!fake) slot[m.i] = m.to; placeCup(m.c, slotN(slot[m.i])); m.c.style.zIndex = ''; });
}
async function shuffleCups(ms) {
  const n = CONFIG.CUP_COUNT, { slot } = cups, chance = p => Logic.randInt(100) < p * 100;
  let lastPair = '';
  for (let k = 0; k < CONFIG.CUP_SWAPS; k++) {
    if (n >= 3 && chance(CONFIG.CUP_ROTATE_CHANCE)) {      // 三杯一起輪轉
      const a = Logic.randInt(n), b = (a + 1 + Logic.randInt(n - 1)) % n;
      let c; do c = Logic.randInt(n); while (c === a || c === b);
      await moveCups([[a, slot[b]], [b, slot[c]], [c, slot[a]]], ms * 1.15);
      lastPair = '';
      continue;
    }
    let a, b, pair;
    do { a = Logic.randInt(n); b = (a + 1 + Logic.randInt(n - 1)) % n; pair = [a, b].sort().join(); } while (n > 2 && pair === lastPair);   // 不會馬上換回來
    const swap = [[a, slot[b]], [b, slot[a]]];
    if (chance(CONFIG.CUP_FAKE_CHANCE)) await moveCups(swap, ms, true);
    await moveCups(swap, ms);
    lastPair = pair;
  }
}
async function playCups() {
  const n = CONFIG.CUP_COUNT, ms = Logic.cupSpeed(S);
  cups.ball = Logic.randInt(n);
  $('result').textContent = '小青蛙在這裡，看好了';
  placePea(); cups.list.forEach(c => c.classList.add('up')); await sleep(CONFIG.CUP_SHOW_MS);
  cups.list.forEach(c => c.classList.remove('up')); await sleep(420);
  cups.pea.style.visibility = 'hidden';
  $('result').textContent = '洗杯中……';
  await shuffleCups(ms);
  cups.live = true;
  cups.list.forEach((c, i) => {
    c.disabled = false; c.classList.add('live');
    c.setAttribute('aria-label', `${Logic.slotName(cups.slot[i])}的杯子`);
  });
  $('result').textContent = '小青蛙在哪個杯子？';
  $('go').textContent = '選一個杯子';
  cups.list[cups.slot.indexOf(Math.floor(n / 2))].focus({ preventScroll: true });
}
async function chooseCup(i) {
  if (!cups?.live) return;
  cups.live = false;
  const entry = Logic.pickCup(S, bet, cups.slot[i], cups.slot[cups.ball]); save();
  cups.list.forEach(c => { c.disabled = true; c.classList.remove('live'); });
  placePea(); SFX.tick(); cups.list[i].classList.add('up');
  await sleep(750);
  if (i !== cups.ball) { cups.list[cups.ball].classList.add('up'); await sleep(450); }
  finish(entry);
}

/* ---------- 一回合 ---------- */
async function play() {
  if (busy || !Logic.canBet(S, bet)) return;
  clearResult();
  busy = true;
  render({ balance: S.balance - bet, rounds: S.roundsLeft - 1, keepStreak: true });   // 畫面先扣注
  if (bet >= S.balance / 2) { mood('greedy', 9000); say('bet'); } else mood('idle');
  if (table === 'dice') {
    const { face, entry } = Logic.rollDice(S, bet, pick); save();   // 結果先存檔，重新整理也躲不掉
    await rollDie(face);
    finish(entry, `骰出 ${face}，`);
  } else if (table === 'bag') {
    const { mult, entry } = Logic.drawBall(S, bet); save();
    if (!calm) $('bag').animate([0, -9, 8, -7, 9, -5, 0].map((r, i) => ({ transform: `translate(${r}px,${i % 2 ? -5 : 0}px) rotate(${r}deg)` })), { duration: 480, iterations: 2 });
    for (let i = 0; i < 6; i++) { SFX.tick(); await wait(160); }
    const ball = $('ball');
    ball.textContent = mult ? `×${mult}` : '空';
    ball.style.background = bagOdds(mult).color;
    ball.style.opacity = 1;
    ball.animate([{ transform: 'translate(-100px,10px)' }, { transform: 'translate(-74px,-60px)', offset: .4 }, { transform: 'translateY(16px)', offset: .8 }, { transform: 'none' }], { duration: 560, easing: 'steps(14)' });
    await wait(700);
    finish(entry);
  } else await playCups();
}
async function finish(e, prefix = '') {
  const r = $('result'), even = e.mult === 1;   // ×1：退回本金
  r.className = `result show ${e.win ? 'win' : even ? '' : 'lose'}`;
  r.textContent = prefix + (e.win ? `贏 +${money(e.net)}` : even ? '退回本金' : `沒中 ${money(e.net)}`);
  if (e.bonus) r.append(Object.assign(document.createElement('small'), { textContent: `含連勝加成 +$${e.bonus}` }));
  render();
  if (e.win) { SFX.win(); coins(); } else if (even) SFX.tick(); else SFX.lose();
  const huge = e.bet >= (S.balance - e.net) / 2;   // 這一把押了一半以上
  mood(even ? 'idle' : e.win ? (Logic.canCashOut(S) || e.mult >= 3 || huge ? 'cry' : S.winStreak > 1 ? 'angry' : 'shock') : huge ? 'happy' : 'smug', 4000);
  say(Logic.canCashOut(S) ? 'rich' : even ? 'even' : !e.win ? 'lose' : e.mult >= 3 || huge ? 'big' : S.winStreak > 1 ? 'streak' : 'win');
  const rescue = Logic.needsRescue(S);
  await wait(rescue ? 1700 : 500);
  busy = false; render();
  if (rescue) openRescue(); else $('go').focus({ preventScroll: true });
}
function coins() {
  if (calm) return;
  for (let i = 0; i < 12; i++) {
    const c = document.createElement('i'), x = (i - 5.5) * 26;
    $('burst').append(c);
    c.animate([{ transform: 'none' }, { transform: `translate(${x * .6}px,-${50 + i * 17 % 50}px)`, offset: .4 }, { transform: `translate(${x}px,140px)` }],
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
  (at === 'room' ? $('go') : document.querySelector('.spot')).focus({ preventScroll: true });
}
const portrait = mood => `<img class="portrait" src="assets/toad-${mood}.webp" alt="">`;
function openIntro() {
  const text = `第二關的徽章，就在 28 號道路的『金蟾蜍地下賭場』裡。
你打聽到入口，推開門走了進去。
莊家是一隻圓滾滾、眼神空洞的非洲金蟾蜍，徽章就在牠手上。
想要徽章？先用 ${money(CONFIG.INITIAL_BALANCE)} 滾到 ${money(CONFIG.TARGET)}，把它贏到手！`;
  openBox(`${portrait('idle')}
    <div class="story"><span class="ghost"></span><span id="typed" aria-hidden="true"></span></div>
    <div class="row" style="margin-top:14px"><button data-b id="skip">跳過</button><button class="primary" id="next">顯示全文</button></div>`);
  $('overlay').querySelector('.ghost').textContent = text;
  let i = 0;
  const all = () => { clearInterval(timer); i = text.length; $('typed').textContent = text; $('next').textContent = '進場'; $('skip').hidden = true; $('next').focus(); };
  const timer = setInterval(() => {
    $('typed').textContent = text.slice(0, ++i);
    if (i % 3 === 0 && audio) SFX.tick();
    if (i >= text.length) all();
  }, 45);
  const enter = () => { clearInterval(timer); SFX.coin(); closeBox(); };
  $('skip').onclick = enter;
  $('next').onclick = () => (i < text.length ? all() : enter());
  $('next').focus();
  if (calm) all();
}
function openResume(saved) {
  openBox(`<h1>上一局還沒結束</h1>
    <p>籌碼 ${money(saved.balance)}，剩餘 ${roundsText(saved.roundsLeft)} 回合，已儲值現金 ${money(saved.totalCashSpent)}。</p>
    <div class="row"><button id="fresh">重新開始</button><button class="primary" id="keep">繼續這一局</button></div>`);
  $('keep').onclick = () => { S = saved; closeBox(); render(); if (Logic.needsRescue(S)) openRescue(); };
  $('fresh').onclick = reset;
  $('keep').focus();
}
function openLog() {
  openBox(`<h1>紀錄</h1><ol class="long" id="log" tabindex="0"></ol><div class="row"><button class="primary" data-b id="no">關閉</button></div>`);
  renderLog($('log')); $('no').onclick = closeBox; $('no').focus();
}
function openRestart() {
  openBox(`<h1>重新開始？</h1><p>這一局的籌碼、紀錄和儲值金額（${money(S.totalCashSpent)}）都會清掉。</p>
    <div class="row"><button id="yes">清掉重來</button><button class="primary" data-b id="no">繼續玩</button></div>`);
  $('yes').onclick = reset; $('no').onclick = closeBox; $('no').focus();
}
function reset() {
  S = Logic.newState(); bet = CONFIG.MIN_BET; busy = false; if (cups) buildCups();
  save(); goLobby(); openIntro();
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
    <label class="pass"><span>儲值密碼</span><input id="pass" class="masked" type="text" name="staff-code" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" data-bwignore data-form-type="other" placeholder="請工作人員輸入"></label>
    <div class="row"><button id="leave">${rich ? '收手領獎勵' : '放棄離場'}</button><button class="primary" id="pay">確認儲值</button></div>`);
  const draw = () => {
    $('need').className = '';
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
  $('pass').onkeydown = e => { if (e.key === 'Enter' && !$('pay').disabled) $('pay').click(); };
  $('pay').onclick = () => {
    if ($('pass').value !== CONFIG.TOPUP_PASSWORD) {
      $('need').className = 'err'; $('need').textContent = $('pass').value ? '密碼不對，請再輸入一次。' : '請先輸入儲值密碼。';
      SFX.lose(); $('pass').value = ''; $('pass').focus(); return;
    }
    $('pass').value = '';
    Logic.topUp(S, r, c); save(); SFX.coin(); if (at === 'room') { clearResult(); say(table); } closeBox(); render(); };
  $('leave').onclick = () => endGame(rich ? 'win' : 'quit');
  draw(); (rich ? $('leave') : $('r+')).focus();
}
function endGame(kind) {
  S.finished = kind; save(); render();
  const win = kind === 'win';
  openBox(`<div class="trophy">${portrait(win ? 'burp' : 'happy')}${win ? '<img class="badge" src="assets/badge.webp" alt="賭場徽章">' : ''}</div>
    <h1>${win ? '恭喜過關！' : '挑戰失敗'}</h1>
    <p>${win ? '金蟾蜍打了個嗝，不甘願地把賭場徽章塞進你手裡。徽章到手，前往下一關！' : '金蟾蜍笑到肚子一直抖，把你推回 28 號道路。徽章還在牠手上，再來挑戰吧！'}</p>
    <dl><dt>最終籌碼</dt><dd>${money(S.balance)}</dd><dt>總回合數</dt><dd>${S.roundsPlayed}</dd>
      <dt>最高連勝</dt><dd>${S.bestStreak}</dd><dt>累積儲值現金</dt><dd>${money(S.totalCashSpent)}</dd></dl>
    <ol id="end-log" tabindex="0" aria-label="每回合紀錄"></ol>
    <div class="row"><button class="primary" id="again">再玩一次</button></div>`);
  if (win) { SFX.burp(); setTimeout(SFX.clear, 500); }
  renderLog($('end-log'));
  $('again').onclick = reset; $('again').focus({ preventScroll: true });
}

/* ---------- 操作：滑鼠／觸控、鍵盤方向鍵、機身按鍵 ---------- */
function press(key) {
  const scope = $('overlay').hidden ? $('view') : $('overlay');
  if (key === 'b') { [...scope.querySelectorAll('[data-b]')].find(b => b.offsetParent)?.click(); return; }
  const active = scope.contains(document.activeElement) ? document.activeElement : null;
  const list = [...scope.querySelectorAll('button:not(:disabled), input')].filter(b => b.offsetParent);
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
  if (e.target.matches('input') && !['ArrowUp', 'ArrowDown'].includes(e.key)) return;   // 正在打密碼
  if (!k || e.ctrlKey || e.metaKey || e.altKey || (e.repeat && (k === 'a' || k === 'b'))) return;
  e.preventDefault(); press(k);
});
document.querySelectorAll('[data-key]').forEach(b => {
  b.addEventListener('pointerdown', e => e.preventDefault());
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', () => press(b.dataset.key));
});
document.querySelectorAll('.spot').forEach(b => { b.onclick = () => { SFX.tick(); showTable(b.dataset.table); }; });
$('back').onclick = () => { if (!busy) { SFX.tick(); goLobby(); } };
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
/* ---------- 啟動 ---------- */
drawDie(diePose(5, 30)); goLobby();
{ const saved = load(); saved ? openResume(saved) : openIntro(); }

buildCups();   // 開場就先擺好杯子，圖片會提早載入
