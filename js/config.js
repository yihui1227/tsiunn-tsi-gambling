/* ============================================================
   遊戲參數：想調難度、倍率、回合數，只要改這個檔案
   ============================================================ */
const CONFIG = {
  INITIAL_BALANCE: 500,
  TARGET: 1500,
  MIN_BET: 100,          // 最低下注，也是下注單位
  INITIAL_ROUNDS: 10,    // 初始回合數；填 Infinity 就是無限回合
  STREAK_BONUS: 100,     // 連勝時，再贏一場額外獎金

  // A. 骰子桌
  DICE_WIN_MULT: 2,

  // B. 抽袋桌：mult = 倍率、count = 顆數、color = 球的顏色
  BAG_BALLS: [
    { mult: 0, count: 6, color: '#cfc79a' },
    { mult: 2, count: 2, color: '#7f9440' },
    { mult: 3, count: 1, color: '#e3b454' },
    { mult: 5, count: 1, color: '#e0702b' },
  ],
  BAG_REPLACE: true,     // true = 放回重抽；false = 不放回（抽完 10 顆才重新裝滿）

  // C. 翻牌桌
  CARD_WIN_COUNT: 2,
  CARD_WIN_MULT: 2,
  CARD_LOSE_COUNT: 1,
  CARD_LOSE_MULT: 0,     // 填 -1 = 除了沒收下注，再倒賠一份

  // 儲值
  CASH_PER_ROUND: 200,   // 現金 $200 = 1 回合
  CHIP_QUICK_ADD: [100, 500],

  SAVE_KEY: 'golden-toad-casino-v1',
};
