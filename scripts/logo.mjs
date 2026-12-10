// 栗格图标的光栅化：exe 图标（ICO）和 Linux 包的图标（PNG）从这里画，几何和网页用的 SVG 是同一份（src/core/logo.js）。
// 不依赖浏览器：贝塞尔展平成折线，每个像素 4×4 超采样，按 SVG 的绘制顺序逐层叠（带透明度）。
//   node scripts/logo.mjs        → 重新生成 app/logo-mark.svg、docs/images/logo.svg
//   node scripts/logo.mjs --png  → 另外画 out/logo-16/32/256.png 看效果
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG } from '../src/node/render.js';
import { LOGO, LOGO_COLORS, logoSVG } from '../src/core/logo.js';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const COL = Object.fromEntries(Object.entries(LOGO_COLORS).map(([k, v]) => [k, hex(v)]));

// 三次贝塞尔展平
function flatten({ start, curves }, n = 40) {
  const pts = [start];
  let [x0, y0] = start;
  for (const [x1, y1, x2, y2, x3, y3] of curves) {
    for (let i = 1; i <= n; i++) {
      const t = i / n, u = 1 - t;
      pts.push([u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]);
    }
    [x0, y0] = [x3, y3];
  }
  return pts;
}
const inside = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const segDist2 = (x, y, ax, ay, bx, by) => {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l)) : 0;
  const px = ax + t * dx - x, py = ay + t * dy - y;
  return px * px + py * py;
};
const near = (pts, x, y, r) => {
  const r2 = r * r;
  for (let i = 1; i < pts.length; i++) if (segDist2(x, y, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]) <= r2) return true;
  return false;
};
// 以 (0,0) 为中心、半边长 h、圆角 r 的圆角方块
const inRound = (dx, dy, h, r) => {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (ax > h || ay > h) return false;
  const qx = Math.max(ax - (h - r), 0), qy = Math.max(ay - (h - r), 0);
  return qx * qx + qy * qy <= r * r;
};
// 半透明叠加（straight alpha）
const over = (d, rgb, a) => {
  const oa = a + d[3] * (1 - a);
  if (!oa) return [0, 0, 0, 0];
  return [0, 1, 2].map((i) => (rgb[i] * a + d[i] * d[3] * (1 - a)) / oa).concat(oa);
};

const BODY = flatten(LOGO.body);
const xs = BODY.map((p) => p[0]), ys = BODY.map((p) => p[1]);
const BB = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
const H = LOGO.brick.size / 2, R = LOGO.brick.radius;
// 高光弧：M a Q b c（相对砖中心）
const GLOSS = (() => {
  const n = LOGO.brick.gloss.d.match(/-?\d+(\.\d+)?/g).map(Number);
  const pts = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push([u * u * n[0] + 2 * u * t * n[2] + t * t * n[4], u * u * n[1] + 2 * u * t * n[3] + t * t * n[5]]); }
  return pts;
})();
const LF = LOGO.lifted;
const LCOL = hex(LOGO.bricks[LF.index][2]);
const cosL = Math.cos((-LF.rot * Math.PI) / 180), sinL = Math.sin((-LF.rot * Math.PI) / 180);

// 一块砖的颜色（含高光），点已经换到砖中心坐标
let GLOSS_ON = true;
const brickAt = (rgb, gloss, dx, dy) => {
  let o = [...rgb, 1];
  if (gloss && GLOSS_ON && near(GLOSS, dx, dy, LOGO.brick.gloss.width / 2)) o = over(o, COL.gloss, LOGO.brick.gloss.opacity);
  return o;
};

// 512 画布里一个点的颜色 [r,g,b,a]
function colorAt(X, Y, tile) {
  let c = [0, 0, 0, 0];
  let x = X, y = Y;
  if (tile) {
    const { radius: r, scale, dy } = LOGO.tile;
    if (inRound(X - 256, Y - 256, 256, r)) c = [...COL.cream, 1];
    const t = 256 - 256 * scale;
    x = (X - t) / scale; y = (Y - t - dy) / scale;
  }
  const half = LOGO.stroke / 2;
  if (x >= BB.x0 - half && x <= BB.x1 + half && y >= BB.y0 - half && y <= BB.y1 + half) {
    const inB = inside(BODY, x, y);
    if (inB || near(BODY, x, y, half)) c = [...COL.ink, 1];
    if (inB && !near(BODY, x, y, LOGO.grout)) {
      for (let i = 0; i < LOGO.bricks.length; i++) {
        const [bx, by, col, gl] = LOGO.bricks[i];
        if (!inRound(x - bx, y - by, H, R)) continue;
        c = i === LF.index ? [...COL.hole, 1] : brickAt(hex(col), gl, x - bx, y - by);
        break;
      }
    }
  }
  // 抽出来的那块：先投影，再砖（带描边）
  const px = x - LF.to[0], py = y - LF.to[1];
  const lx = px * cosL - py * sinL, ly = px * sinL + py * cosL;
  const [sx, sy, so] = LF.shadow, w = LF.stroke / 2;
  if (inRound(lx - sx, ly - sy, H, R)) c = over(c, COL.ink, so);
  if (inRound(lx, ly, H + w, R + w)) c = inRound(lx, ly, H - w, R - w) ? brickAt(LCOL, 1, lx, ly) : [...COL.ink, 1];
  return c;
}

// small：16、24 px 这种小图标去掉米白底（栗子占满整格）、去掉砖面高光，不然糊成一团
export function drawLogo(S, { tile = true, small = false } = {}) {
  if (small) tile = false;
  GLOSS_ON = !small;
  const SS = 4, N = S * SS;
  const rgba = new Uint8Array(S * S * 4);
  const acc = new Float32Array(S * S * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const c = colorAt(((i + 0.5) / N) * 512, ((j + 0.5) / N) * 512, tile);
    if (!c[3]) continue;
    const k = (Math.floor(j / SS) * S + Math.floor(i / SS)) * 4;
    acc[k] += c[0] * c[3]; acc[k + 1] += c[1] * c[3]; acc[k + 2] += c[2] * c[3]; acc[k + 3] += c[3];
  }
  for (let k = 0; k < S * S; k++) {
    const a = acc[k * 4 + 3];
    if (!a) continue;
    rgba[k * 4] = Math.round(acc[k * 4] / a); rgba[k * 4 + 1] = Math.round(acc[k * 4 + 1] / a); rgba[k * 4 + 2] = Math.round(acc[k * 4 + 2] / a);
    rgba[k * 4 + 3] = Math.round((a / (SS * SS)) * 255);
  }
  return encodePNG({ rgba, width: S, height: S });
}
// ICO：每个尺寸一张 PNG（Vista 起支持）
export function makeIco(sizes) {
  const pngs = sizes.map((s) => drawLogo(s, { small: s <= 24 }));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let off = head.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    head[e] = s >= 256 ? 0 : s; head[e + 1] = s >= 256 ? 0 : s; head[e + 2] = 0; head[e + 3] = 0;
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(pngs[i].length, e + 8); head.writeUInt32LE(off, e + 12);
    off += pngs[i].length;
  });
  return Buffer.concat([head, ...pngs]);
}

// 直接运行：写出网页和 README 用的 SVG
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = [
    ['app/logo-mark.svg', logoSVG({ tile: false, size: 32 })],
    ['docs/images/logo.svg', logoSVG({ tile: true, size: 96 })],
  ];
  for (const [f, svg] of out) { fs.writeFileSync(path.join(root, f), svg + '\n'); console.log('  →', f); }
  if (process.argv.includes('--png')) {
    fs.mkdirSync(path.join(root, 'out'), { recursive: true });
    for (const s of [16, 24, 32, 48, 256]) { const f = `out/logo-${s}.png`; fs.writeFileSync(path.join(root, f), drawLogo(s, { small: s <= 24 })); console.log('  →', f); }
    const f = 'out/logo-mark-64.png'; fs.writeFileSync(path.join(root, f), drawLogo(64, { tile: false })); console.log('  →', f);
  }
}
