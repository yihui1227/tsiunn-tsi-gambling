/* 規則引擎：只管數字，不碰畫面 */
const Logic = {
  randInt(n) {                       // 0..n-1，無偏差
    const limit = Math.floor(2 ** 32 / n) * n;
    const buf = new Uint32Array(1);
    do crypto.getRandomValues(buf); while (buf[0] >= limit);
    return buf[0] % n;
  },
  fullBag() {
    return CONFIG.BAG_BALLS.flatMap(b => Array(b.count).fill(b.mult));
  },
  newState() {
    return {
      balance: CONFIG.INITIAL_BALANCE,
      roundsLeft: CONFIG.INITIAL_ROUNDS,
      roundsPlayed: 0,
      winStreak: 0,
      bestStreak: 0,
      totalCashSpent: 0,
      bag: Logic.fullBag(),
      history: [],
      finished: null,                // null | 'win' | 'quit'
    };
  },
  clampBet(s, bet) {
    const unit = CONFIG.MIN_BET;
    const max = Math.floor(s.balance / unit) * unit;
    return Math.max(unit, Math.min(max, Math.round(bet / unit) * unit));
  },
  canBet(s, bet) {
    return !s.finished && s.roundsLeft > 0 && bet >= CONFIG.MIN_BET &&
      bet % CONFIG.MIN_BET === 0 && bet <= s.balance;
  },
  needsRescue(s) {
    return !s.finished && (s.roundsLeft <= 0 || s.balance < CONFIG.MIN_BET);
  },
  canCashOut(s) { return !s.finished && s.balance >= CONFIG.TARGET; },

  /* 結算一回合：先扣 bet，再依倍率發獎金與連勝加成 */
  settle(s, { table, bet, mult, detail }) {
    if (!Logic.canBet(s, bet)) throw new Error('invalid bet');
    const before = s.balance;
    const win = mult > 1;            // 拿回超過本金才算贏
    const bonus = win && s.winStreak >= 1 ? CONFIG.STREAK_BONUS : 0;
    s.balance = Math.max(0, before - bet + bet * mult + bonus);
    s.roundsLeft -= 1;
    s.roundsPlayed += 1;
    s.winStreak = win ? s.winStreak + 1 : 0;
    s.bestStreak = Math.max(s.bestStreak, s.winStreak);
    const entry = {
      type: 'round', no: s.roundsPlayed, table, detail, bet, mult, bonus, win,
      net: s.balance - before, balance: s.balance,
    };
    s.history.push(entry);
    return entry;
  },

  rollDice(s, bet, pick) {           // pick: 'odd' | 'even'
    const face = Logic.randInt(6) + 1;
    const hit = (face % 2 ? 'odd' : 'even') === pick;
    const entry = Logic.settle(s, {
      table: '骰子', bet, mult: hit ? CONFIG.DICE_WIN_MULT : 0,
      detail: `猜${pick === 'odd' ? '奇' : '偶'}，骰出 ${face}`,
    });
    return { face, entry };
  },
  drawBall(s, bet) {
    if (!s.bag.length) s.bag = Logic.fullBag();
    const i = Logic.randInt(s.bag.length);
    const mult = s.bag[i];
    const entry = Logic.settle(s, {
      table: '抽袋', bet, mult, detail: mult ? `抽到 ×${mult} 球` : '抽到空包彈',
    });
    if (!CONFIG.BAG_REPLACE) {
      s.bag.splice(i, 1);
      if (!s.bag.length) s.bag = Logic.fullBag();
    }
    return { mult, entry };
  },
  /* 猜杯：小蟾蜍的位置由洗牌動畫真實追蹤，這裡只負責對答案 */
  pickCup(s, bet, chosen, ball) {
    const hit = chosen === ball;
    return Logic.settle(s, {
      table: '猜杯', bet, mult: hit ? CONFIG.CUP_WIN_MULT : CONFIG.CUP_LOSE_MULT,
      detail: hit ? `選${Logic.slotName(chosen)}，找到小蟾蜍了` : `選${Logic.slotName(chosen)}，小蟾蜍在${Logic.slotName(ball)}`,
    });
  },
  slotName(i) { return CONFIG.CUP_COUNT === 3 ? ['左邊', '中間', '右邊'][i] : `第 ${i + 1} 杯`; },
  cupSpeed(s) { return Math.max(CONFIG.CUP_MIN_MS, CONFIG.CUP_SWAP_MS - s.winStreak * CONFIG.CUP_STREAK_FASTER_MS); },

  topUpCost(rounds, chips) { return rounds * CONFIG.CASH_PER_ROUND + chips; },
  topUp(s, rounds, chips) {
    const cash = Logic.topUpCost(rounds, chips);
    s.roundsLeft += rounds;
    s.balance += chips;
    s.totalCashSpent += cash;
    s.history.push({ type: 'topup', rounds, chips, cash, balance: s.balance });
    return cash;
  },
};
