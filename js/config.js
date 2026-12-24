/* ============================================================
   遊戲參數：想調難度、倍率、回合數，只要改這個檔案
   ============================================================ */
const CONFIG = {
  INITIAL_BALANCE: 500,
  TARGET: 1500,
  MIN_BET: 100,          // 最低下注，也是下注單位
  INITIAL_ROUNDS: 6,     // 初始回合數；填 Infinity 就是無限回合
  STREAK_BONUS: 100,     // 連勝時，再贏一場額外獎金

  // A. 骰子桌
  DICE_WIN_MULT: 2,

  // B. 抽袋桌：mult = 倍率、count = 顆數、color = 球的顏色
  BAG_BALLS: [
    { mult: 0, count: 3, color: '#cfc79a' },
    { mult: 1, count: 3, color: '#8fb3a6' },   // ×1 = 退回本金，不算贏，連勝中斷
    { mult: 2, count: 3, color: '#7f9440' },
    { mult: 3, count: 1, color: '#e0702b' },
  ],
  BAG_REPLACE: true,     // true = 放回重抽；false = 不放回（抽完 10 顆才重新裝滿）

  // C. 猜杯桌：先亮出小青蛙的位置，蓋上杯子洗牌，再選一個杯子
  CUP_COUNT: 3,
  CUP_WIN_MULT: 2,
  CUP_LOSE_MULT: 0,         // 填 -1 = 除了沒收下注，再倒賠一份
  CUP_SHOW_MS: 1100,        // 開頭亮出小青蛙多久
  CUP_SWAPS: 12,            // 洗幾次；越多越難
  CUP_SWAP_MS: 210,         // 每次交換幾毫秒；越小越難
  CUP_STREAK_FASTER_MS: 20, // 每多一連勝，每次交換再快幾毫秒
  CUP_MIN_MS: 140,          // 最快不會低於這個速度
  CUP_ROTATE_CHANCE: 0.35,  // 三個杯子同時換位的機率（0～1）
  CUP_FAKE_CHANCE: 0.25,    // 假動作（走一半又退回）的機率（0～1）

  // 儲值
  CASH_PER_ROUND: 200,   // 現金 $200 = 1 回合
  CHIP_QUICK_ADD: [100, 500],
  TOPUP_PASSWORD: 'admin', // 儲值要輸入的密碼（寫在網頁裡，看得懂程式碼的人找得到）

  SAVE_KEY: 'golden-toad-casino-v4',
};
