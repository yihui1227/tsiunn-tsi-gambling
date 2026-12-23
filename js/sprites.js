/* 所有圖像都在這裡用程式畫成像素，共用同一組色盤 */
const PAL = {
  ink: '#2b2110', brown: '#6d411a', shade: '#bf8a35', gold: '#e3b454', light: '#f5d987',
  cream: '#fbf0c4', creamShade: '#e2cd8c', white: '#fffdf0', olive: '#7f9440',
  oliveDark: '#465522', orange: '#e0702b',
};
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => v / 16 - 0.47);

/* 金蟾蜍。cx = 中心 x、base = 底部 y、s = 大小
   opt: squash(0/1 呼吸)、mood('idle'|'blink'|'smug'|'shock'|'burp')、lookX、lookY */
function drawToad(g, cx, base, s, opt = {}) {
  const mood = opt.mood || 'idle';
  const rx = 50 * s + (opt.squash ? 1 : 0), rt = 38 * s - (opt.squash ? 1 : 0), rb = 22 * s;
  const cy = Math.round(base - rb);
  const ell = (x, y, ex, ey, a, b) => ((x - ex) / a) ** 2 + ((y - ey) / b) ** 2;
  const body = (x, y) => ell(x, y, cx, cy, rx, y < cy ? rt : rb) <= 1;
  const arm = (x, y) =>
    ell(x, y, cx - 45 * s, cy + 11 * s, 8 * s, 6.5 * s) <= 1 ||
    ell(x, y, cx + 39 * s, cy + 14 * s, 9 * s, 6.5 * s) <= 1;
  const solid = (x, y) => body(x, y) || arm(x, y);
  const mouthY = x => cy + 7 * s * (1 - ((x - cx) / rx) ** 2);
  const eyes = [[cx - 30 * s, cy - 6 * s], [cx + 17 * s, cy - 6 * s]];
  const er = 10.5 * s, pr = (mood === 'shock' ? 2.6 : 5) * s;
  const lx = (opt.lookX || 0) * s, ly = (opt.lookY ?? -1) * s;

  for (let y = Math.floor(cy - rt - 2); y <= base + 2; y++) {
    for (let x = Math.floor(cx - rx - 4); x <= cx + rx + 4; x++) {
      if (!solid(x, y)) continue;
      const u = (x - cx) / rx, v = (y - cy) / rt;
      const d = BAYER[(y & 3) * 4 + (x & 3)];
      const lum = -0.55 * u - 0.75 * v - 0.12 + d * 0.38;
      let c = lum > 0.5 ? PAL.light : lum < -0.32 ? PAL.shade : PAL.gold;

      if (arm(x, y)) c = d > 0.2 ? PAL.shade : PAL.gold;
      else if (y > mouthY(x)) c = y > cy + rb * 0.72 + d * 5 * s || u > 0.78 + d * 0.2 ? PAL.creamShade : PAL.cream;
      else {
        if (ell(x, y, cx + 25 * s, cy - 26 * s, 9 * s, 4.5 * s) <= 1 ||
            ell(x, y, cx + 39 * s, cy - 12 * s, 5 * s, 4.5 * s) <= 1) c = PAL.shade;
        if (s > 0.5 && Math.abs(x - (cx - 7 * s + (cy - y) * 0.22)) < 0.5) c = PAL.shade;
      }
      if (body(x, y) && Math.abs(y - mouthY(x)) < 0.6 && s > 0.2) c = PAL.brown;

      if (mood === 'burp') {
        const m = ell(x, y, cx - 6 * s, mouthY(cx) + 2 * s, 13 * s, 7.5 * s);
        if (m <= 1) c = m > 0.68 ? PAL.ink : PAL.brown;
      }
      for (const [ex, ey] of eyes) {
        const e = ell(x, y, ex, ey, er, er);
        if (e > 1) continue;
        const lid = mood === 'blink' || (mood === 'smug' && y < ey - 1 * s);
        if (lid) {
          c = PAL.gold;
          if (Math.abs(y - (mood === 'blink' ? Math.round(ey + 2 * s) : Math.round(ey - 1 * s) - 1)) < 0.6) c = PAL.ink;
        } else {
          c = e > 0.8 && s > 0.5 ? PAL.creamShade : PAL.white;
          if (ell(x, y, ex + lx, ey + ly, pr, pr) <= 1) c = PAL.brown;
        }
      }
      if (!solid(x - 1, y) || !solid(x + 1, y) || !solid(x, y - 1) || !solid(x, y + 1)) c = PAL.ink;
      g.fillStyle = c;
      g.fillRect(x, y, 1, 1);
    }
  }
}

/* 小圖示用字元點陣 */
const GLYPH = { k: PAL.ink, b: PAL.brown, s: PAL.shade, g: PAL.gold, l: PAL.light, c: PAL.cream, w: PAL.white, o: PAL.olive, d: PAL.oliveDark, r: PAL.orange };
const MAPS = {
  bag: [
    '.....kk..kk.....', '....krrkkrrk....', '.....krrrrk.....', '......kggk......',
    '.....kggggk.....', '....krrrrrrk....', '.....kooook.....', '...kkooooookk...',
    '..koolooooodok..', '.koolooooooodok.', '.kolooggggoodok.', 'koolooogoooooddk',
    'koooooggggoooddk', 'kooooooogooooddk', 'kooooggggooooddk', '.koooooooooodddk',
    '.kdoooooooddddk.', '..kkddddddddkk..', '....kkkkkkkk....'],
  star: [
    '.......kk.......', '......kggk......', '......kggk......', '.....kglggk.....',
    '.....kglggk.....', 'kkkkkgllggkkkkkk', 'kgllllllggggggsk', '.kgllllggggggsk.',
    '..kglkggggkgsk..', '...kgkggggkgk...', '...kggggggggk...', '..kggggkkgggsk..',
    '..kgggkrrkgssk..', '.kgggskkkkgssk..', '.kgskk....kkssk.', '.kkk........kkk.'],
  mine: [
    '.......kk.......', '.......kk...r...', '..kk.kkkkkkr....', '..kkkddddddk....',
    '...kdlldddddk...', '..kdlldddddddk..', '..kdlddddddddk..', 'kkkddwwddwwddkkk',
    'kkkddwkddwkddkkk', '..kddddddddddk..', '..kdddkkkkdddk..', '...kdkddddkdk...',
    '..kkkddddddkkk..', '..kk.kkkkkk.kk..', '.......kk.......', '.......kk.......'],
};
function paintMap(canvas, map) {
  canvas.width = Math.max(...map.map(r => r.length));
  canvas.height = map.length;
  const g = canvas.getContext('2d');
  map.forEach((row, y) => [...row].forEach((ch, x) => {
    if (GLYPH[ch]) { g.fillStyle = GLYPH[ch]; g.fillRect(x, y, 1, 1); }
  }));
}
/* 賭場徽章：金幣外框 + 金蟾蜍 */
function paintBadge(canvas) {
  canvas.width = canvas.height = 48;
  const g = canvas.getContext('2d');
  for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) {
    const r = Math.hypot(x - 23.5, y - 23.5);
    if (r > 23.5) continue;
    g.fillStyle = r > 22 ? PAL.ink : r > 18.5 ? (x + y < 46 ? PAL.light : PAL.shade) : r > 17.3 ? PAL.brown : PAL.olive;
    g.fillRect(x, y, 1, 1);
  }
  drawToad(g, 24, 32, 0.3);
}
function paintMiniToad(canvas) {
  canvas.width = 34; canvas.height = 24;
  drawToad(canvas.getContext('2d'), 17, 22, 0.3);
}

/* 舞台上的關主：待機呼吸、眨眼、表情；每連勝一場頭上多疊一隻小蟾蜍（最多 3 隻） */
const Boss = {
  mood: 'idle', stack: 0, tick: 0, until: 0,
  init(canvas) {
    this.canvas = canvas; canvas.width = 112; canvas.height = 94;
    this.draw();
    setInterval(() => { this.tick++; this.draw(); }, 250);
  },
  set(mood, ms = 2200) { this.mood = mood; this.until = Date.now() + ms; this.draw(); },
  draw() {
    const g = this.canvas.getContext('2d');
    g.clearRect(0, 0, 112, 94);
    if (this.mood !== 'idle' && Date.now() > this.until) this.mood = 'idle';
    const t = this.tick, squash = (t >> 2) & 1;
    let mood = this.mood;
    if (mood === 'idle' && t % 17 === 0) mood = 'blink';
    const lookX = this.mood === 'idle' ? [0, 0, 0, -2, 0, 0, 2, 0][(t >> 3) & 7] : 0;
    drawToad(g, 56, 92, 0.88, { mood, squash, lookX });
    for (let i = 0; i < Math.min(3, this.stack); i++) {
      const sway = ((t >> 1) + i) & 1;
      drawToad(g, 54 + (i % 2 ? 2 : -1) + sway, 42 + squash - i * 13, 0.28);
    }
  },
};
