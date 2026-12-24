# 金蟾蜍地下賭場

復古 Game Boy 像素風的互動賭桌小遊戲。用 $500 滾到 $1500，從圓滾滾的非洲金蟾蜍手上贏走徽章。

純 HTML / CSS / JS，不用安裝也不用編譯：直接打開 `index.html` 就能玩。

## 在 GitHub 上玩

Settings → Pages → Source 選「Deploy from a branch」→ Branch 選 `main`、資料夾選 `/ (root)` → Save。
約一分鐘後可在 <https://yihui1227.github.io/tsiunn-tsi-gambling/> 開啟。

## 調整規則

所有數字都在 [`js/config.js`](js/config.js)：起始籌碼、目標、回合數、各桌倍率、球池、是否放回、猜杯難度、儲值價格。

## 操作

- 滑鼠或觸控直接點
- 鍵盤：方向鍵移動，`Enter` 或 `Z` 是 A 鍵，`X` 是 B 鍵（跳過／取消）
- 進度存在瀏覽器裡，不小心重新整理也能接著玩

## 檔案

| 檔案 | 內容 |
| --- | --- |
| `js/config.js` | 遊戲參數 |
| `js/logic.js` | 規則與結算 |
| `js/game.js` | 畫面、動畫、音效、流程 |
| `assets/` | 金蟾蜍、場景與道具圖（以 Canva AI 生成） |

字型：[Cubic 11 俐方體11號](https://github.com/ACh-K/Cubic-11)（SIL OFL 1.1），由 jsDelivr 載入。
