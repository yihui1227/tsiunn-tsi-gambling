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
    rule: `袋子裡有 ${Logic.fullBag().length} 顆球：${bagOdds(0)?.count ?? 0} 顆空包彈歸零，其他是 ${CONFIG.BAG_BALLS.filter(b => b.mult).map(b => `×${b.mult}`).join('、')}。抽到幾倍就拿回幾倍。` },
  cups: { name: '猜杯桌', go: '開始洗杯', idle: '看清楚球在哪個杯子',
    rule: `先看球在哪裡，杯子蓋上洗牌後把它找出來。選對拿回下注 ×${CONFIG.CUP_WIN_MULT}，選錯歸零。連勝越多，洗得越快。` },
};
const LINES = {
  hello: ['挑一張桌子吧，呱。', '（盯著你，但好像又沒在看你）'],
  dice: ['奇數還是偶數？我都可以。', '骰子我舔過了，很公平。'],
  bag: ['十顆球，六顆是空氣。', '不要摸到我的零食。'],
  cups: ['眼睛要跟緊喔。', '我手短，但是很快。'],
  win: ['呱。你贏了。', '運氣不錯嘛，呱。', '我的籌碼……'],
  big: ['呱？！那顆球怎麼在裡面！'],
  streak: ['小蟾蜍爬上來看熱鬧了。', '我頭上越來越重了。'],
  lose: ['籌碼好吃。', '謝謝招待，呱。', '再來一次嘛。'],
  rich: ['夠買通行證了，要收手嗎？'],
};
const line = key => LINES[key][Logic.randInt(LINES[key].length)];
const say = key => { $('speech').textContent = line(key); };

let moodTimer;
function mood(m, ms = 2400) {
  clearTimeout(moodTimer);
  $('toad-img').src = `assets/toad-${m}.png`;
  if (m !== 'idle') moodTimer = setTimeout(() => mood('idle'), ms);
}
['smug', 'shock', 'burp'].forEach(m => { new Image().src = `assets/toad-${m}.png`; });

/* ---------- 換頁 ---------- */
function goLobby() {
  at = 'lobby'; $('lobby').hidden = false; $('room').hidden = true;
  showTable(null); render();
}
function showTable(name) {
  document.querySelectorAll('.spot').forEach(b => b.setAttribute('aria-pressed', b.dataset.table === name));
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
    renderPool(); renderStack();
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
/* 每連勝一場，頭上多疊一隻小蟾蜍（最多 3 隻） */
function renderStack() {
  $('toad').querySelectorAll('.mini').forEach(m => m.remove());
  for (let i = 0; i < Math.min(3, S.winStreak); i++) {
    const m = new Image(); m.className = 'mini'; m.src = 'assets/toad-idle.png'; m.alt = '';
    m.style.bottom = `${92 + i * 23}%`; m.style.left = `${33 + (i % 2) * 4}%`;
    $('toad').append(m);
  }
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
function clearResult() {
  $('result').className = 'result'; $('result').textContent = TABLES[table].idle;
  $('ball').style.opacity = 0;
  if (table === 'cups') buildCups();
}

/* ---------- 立體骰：六個面的方塊，擲出的點數轉到正上方 ---------- */
const PIPS = { 1: [4], 2: [2, 6], 3: [2, 4, 6], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const UP = { 1: [90, 0], 2: [0, 0], 3: [0, -90], 4: [0, 90], 5: [180, 0], 6: [-90, 0] };   // [rotateX, rotateZ]
function buildCube() {
  $('cube').innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<i class="f${n}">${PIPS[n].map(p => `<b style="grid-area:${Math.floor(p / 3) + 1}/${p % 3 + 1}"></b>`).join('')}</i>`).join('');
  poseCube(5, -28);
}
const cubePose = (n, spin = 0) => `rotateX(${UP[n][0] + spin * 360}deg) rotateY(${spin * 180}deg) rotateZ(${UP[n][1] - spin * 360}deg)`;
function poseCube(n, yaw) {
  $('cube').style.transform = cubePose(n);
  $('throw').style.transform = `translate3d(0, 0, 0) rotateY(${yaw}deg)`;
  $('shadow').style.transform = `translateY(37px) rotateY(${yaw}deg) rotateX(90deg)`;
}
async function rollCube(face) {
  const yaw = (Logic.randInt(2) ? 1 : -1) * (20 + Logic.randInt(16));
  poseCube(face, yaw);
  if (calm) return wait(250);
  const ms = 1500, at3 = (x, y, z, r) => `translate3d(${x}px, ${y}px, ${z}px) rotateY(${yaw + r}deg)`;
  $('cube').animate([{ transform: cubePose(face, 4) }, { transform: cubePose(face) }], { duration: ms * .86, easing: 'cubic-bezier(.2, .6, .35, 1)' });
  $('throw').animate([
    { transform: at3(-190, -150, 60, -200), easing: 'ease-in' }, { transform: at3(-95, 0, 30, -120), offset: .28, easing: 'ease-out' },
    { transform: at3(-40, -84, 10, -70), offset: .46, easing: 'ease-in' }, { transform: at3(0, 0, 0, -30), offset: .64, easing: 'ease-out' },
    { transform: at3(8, -26, 0, -12), offset: .75, easing: 'ease-in' }, { transform: at3(4, 0, 0, 0), offset: .86 }, { transform: at3(0, 0, 0, 0) }], { duration: ms });
  $('shadow').animate([{ opacity: 0 }, { opacity: .1, offset: .55 }, { opacity: .5 }], { duration: ms });
  for (const t of [420, 540, 330]) { await wait(t); SFX.tick(); }
  await wait(450);
}

/* ---------- 猜杯：每個杯子的位置都真的在移動，跟得上就找得到 ---------- */
const slotX = i => `calc(var(--gap) * ${i - (CONFIG.CUP_COUNT - 1) / 2})`;
function buildCups() {
  const pea = new Image(); pea.className = 'pea'; pea.src = 'assets/ball.png'; pea.alt = ''; pea.style.visibility = 'hidden';
  const list = Array.from({ length: CONFIG.CUP_COUNT }, (_, i) => {
    const c = document.createElement('button');
    c.className = 'cup'; c.disabled = true; c.innerHTML = '<img src="assets/cup.png" alt="">';
    c.style.transform = `translateX(${slotX(i)})`;
    c.onclick = () => chooseCup(i);
    return c;
  });
  $('cups').replaceChildren(pea, ...list);
  cups = { pea, list, slot: list.map((_, i) => i), ball: 0, live: false };
}
function placePea() {
  cups.pea.style.transform = `translateX(${slotX(cups.slot[cups.ball])})`;
  cups.pea.style.visibility = 'visible';
}
async function swapCups(a, b, ms) {
  const { list, slot } = cups, from = [slot[a], slot[b]];
  [slot[a], slot[b]] = [slot[b], slot[a]];
  [[a, from[0], from[1], 26, 1.08, 3], [b, from[1], from[0], -20, .92, 1]].forEach(([i, s, e, y, k, z]) => {
    list[i].style.zIndex = z;
    list[i].style.transform = `translateX(${slotX(e)})`;
    list[i].animate([
      { transform: `translate(${slotX(s)}, 0px) scale(1)` },
      { transform: `translate(${slotX((s + e) / 2)}, ${y}px) scale(${k})` },
      { transform: `translate(${slotX(e)}, 0px) scale(1)` }], { duration: ms, easing: 'linear' });
  });
  SFX.tick(); await sleep(ms + 25);
}
async function playCups() {
  const n = CONFIG.CUP_COUNT, ms = Logic.cupSpeed(S);
  cups.ball = Logic.randInt(n);
  $('result').textContent = '球在這裡，看好了';
  placePea(); cups.list.forEach(c => c.classList.add('up')); await sleep(1300);
  cups.list.forEach(c => c.classList.remove('up')); await sleep(420);
  cups.pea.style.visibility = 'hidden';
  $('result').textContent = '洗杯中……';
  for (let k = 0; k < CONFIG.CUP_SWAPS; k++) {
    const a = Logic.randInt(n), b = (a + 1 + Logic.randInt(n - 1)) % n;
    await swapCups(a, b, ms);
  }
  cups.live = true;
  cups.list.forEach((c, i) => {
    c.disabled = false; c.classList.add('live'); c.style.zIndex = '';
    c.setAttribute('aria-label', `${Logic.slotName(cups.slot[i])}的杯子`);
  });
  $('result').textContent = '球在哪個杯子？';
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
  if (table === 'dice') {
    const { face, entry } = Logic.rollDice(S, bet, pick); save();   // 結果先存檔，重新整理也躲不掉
    await rollCube(face);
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
  const r = $('result');
  r.className = `result show ${e.win ? 'win' : 'lose'}`;
  r.textContent = prefix + (e.win ? `贏 +${money(e.net)}` : `沒中 ${money(e.net)}`);
  if (e.bonus) r.append(Object.assign(document.createElement('small'), { textContent: `含連勝加成 +$${e.bonus}` }));
  render();
  if (e.win) { SFX.win(); coins(); mood('shock'); } else { SFX.lose(); mood('smug'); }
  say(Logic.canCashOut(S) ? 'rich' : !e.win ? 'lose' : e.mult >= 5 ? 'big' : S.winStreak > 1 ? 'streak' : 'win');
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
const portrait = mood => `<img class="portrait" src="assets/toad-${mood}.png" alt="">`;
function openIntro() {
  const text = `你在 28 號道路抄近路時，不小心誤闖了『金蟾蜍地下賭場』！
莊家是一隻圓滾滾、眼神空洞的非洲金蟾蜍。
想活著離開？先用 ${money(CONFIG.INITIAL_BALANCE)} 滾到 ${money(CONFIG.TARGET)} 買通行證吧！`;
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
  S = Logic.newState(); bet = CONFIG.MIN_BET; busy = false; cups = null;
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
  $('pay').onclick = () => { Logic.topUp(S, r, c); save(); SFX.coin(); if (at === 'room') { clearResult(); say(table); } closeBox(); render(); };
  $('leave').onclick = () => endGame(rich ? 'win' : 'quit');
  draw(); (rich ? $('leave') : $('pay')).focus();
}
function endGame(kind) {
  S.finished = kind; save(); render();
  const win = kind === 'win';
  openBox(`<div class="trophy">${portrait(win ? 'burp' : 'smug')}${win ? '<img class="badge" src="assets/badge.png" alt="賭場徽章">' : ''}</div>
    <h1>${win ? '恭喜過關！' : '挑戰失敗'}</h1>
    <p>${win ? '金蟾蜍打了個嗝，把通行證塞進你手裡。獲得賭場徽章，前往下一關！' : '金蟾蜍打了個哈欠，把你推回 28 號道路。下次再來。'}</p>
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
buildCube(); goLobby();
{ const saved = load(); saved ? openResume(saved) : openIntro(); }
