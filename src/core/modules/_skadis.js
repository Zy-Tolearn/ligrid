// IKEA SKÅDIS 洞洞板挂架
//
// 洞洞板：5 mm 厚，竖长孔 5×15 mm（两端半圆）。同一行孔距 40 mm；行距 20 mm，相邻行错开 20 mm，
// 所以同一列每 40 mm 重复一个孔。尺寸取自开源项目 SKAPA / skadisgen 的实测值。
//
// 做法：底板（BP.K）做成实心板，底面开几条前端封口的槽；挂架是一片侧面轮廓，**平躺打印**
// （层线和受力平面平行，最结实，也不要支撑）：
//   ┌───────────────────────────┐ ← 上沿插进底板的槽，底板压在上面
//   ║╲                          │
//  ╔╝ ╲                         │    挂钩：从孔里水平插入，再下落 5.5 mm 钩住板背
//  ║   ╲______________________╱
//  ║  ╱
//  ╠═╛  ← 防晃销：插进正下方 40 mm 的孔
//
// 坐标（底板构建坐标系）：底板底面 z=0，后沿 y=+Dt/2，洞洞板正面 y = Dt/2 + SK.back。
// 挂架轮廓在 (Y', Z) 平面里画，Y' = 离洞洞板正面的距离（向前为正）。
import { SYS } from '../constants.js';
import { ccw } from '../geom.js';

export const SK = {
  board: 5,       // 洞洞板厚
  slotW: 5, slotH: 15, pitch: 40, rowDy: 20,
  T: 4.6,         // 挂架厚（= 挂钩宽，比孔窄 0.4）
  back: 0.3,      // 底板后沿到洞洞板的缝
  groove: 1.6,    // 底板底面槽深
  grooveW: 5.2,   // 槽宽（挂架 4.6 + 两侧 0.3）
  grooveFront: 12,// 槽前端离底板前沿（封口，挡住底板往前滑）
  armShort: 16,   // 挂架前端比底板前沿短多少（让 4×4 底板的挂架也放得进 A1 mini）
  floor: 3.0,     // 底板实心底厚（槽在它里面）
  // 挂钩轮廓（来自 SKAPA_Enhance）：颈部穿过孔，钩舌在板背后下垂 5.5
  hookBack: -5.15, hookTip: -8.15, hookH: 10, neckBottom: 5.5,
  seat: 1.52,     // 4.6 宽的颈部落在孔底半圆上的高度
  peg: { h: 4, depth: 4.5, lift: 0.2 },  // 防晃销：插入时要和挂钩一起穿过孔，高度只能留 4
};

// 挂架 x 位置（底板坐标，居中）：都在同一行孔上，所以间距是 40 的倍数；
// 两端离底板边 ≥ 18，挂架之间 ≤ 120。
export function skadisXs(Wt) {
  const lim = Wt / 2 - 18;
  const fam0 = lim >= 40 ? Math.floor(lim / 40) * 40 : -1;        // 0, ±40, ±80…
  const fam1 = lim >= 20 ? Math.floor((lim - 20) / 40) * 40 + 20 : -1; // ±20, ±60…
  // 选外侧更靠边的那一族；一样就选有中心孔的
  const useOdd = fam1 > fam0;
  const xo = useOdd ? fam1 : fam0;
  if (xo <= 0) return [0];
  const fam = [];
  for (let x = -xo; x <= xo + 1e-6; x += 40) fam.push(x);
  let k = Math.ceil((2 * xo) / 120) + 1;
  if (useOdd && k % 2 === 1 && k < fam.length) k++;
  if (k >= fam.length) return fam;
  const pick = new Set();
  for (let i = 0; i < k; i++) {
    const t = -xo + (2 * xo * i) / (k - 1);
    pick.add(fam.reduce((b, x) => (Math.abs(x - t) < Math.abs(b - t) ? x : b), fam[0]));
  }
  return [...pick].sort((a, b) => a - b);
}

// 挂架高度关系（底板坐标 z）
export function skadisFrame(Dt) {
  const zTop = SK.groove;                       // 挂架上沿 = 槽顶
  const hookTop = zTop;                         // 挂钩顶与上沿齐平
  const neckB = hookTop - (SK.hookH - SK.neckBottom); // 颈部底
  const slotB = neckB - SK.seat;                // 上孔底
  const pegB = slotB - SK.pitch + SK.seat + SK.peg.lift;
  const zBot = pegB - 3;
  const L = Dt + SK.back - SK.armShort;         // 挂架前端 Y'
  return { zTop, hookTop, neckB, slotB, pegB, zBot, L };
}

// 挂架轮廓（CrossSection，u = Y'，v = z）
export function bracketCS(M, Dt) {
  const f = skadisFrame(Dt);
  const y0 = 0.2;                               // 背面离洞洞板 0.2
  const a = 7;                                  // 前端臂高
  const outer = [[y0, f.zTop], [f.L, f.zTop], [f.L, f.zTop - a], [y0 + 4, f.zBot], [y0, f.zBot]];
  let body = M.CrossSection.ofPolygons([ccw(outer)]).offset(-1.2, 'Round', 2, 24).offset(1.2, 'Round', 2, 24);
  // 减重孔：内缩 5 mm 的圆角三角
  const hole = M.CrossSection.ofPolygons([ccw(outer)]).offset(-5, 'Round', 2, 24);
  if (hole.area() > 60) body = body.subtract(hole);
  const dz = f.hookTop - SK.hookH;
  const { hookBack: yb, hookTip: yt } = SK;
  const hook = M.CrossSection.ofPolygons([ccw([
    [y0 + 0.6, SK.neckBottom + dz], [y0 + 0.6, SK.hookH + dz], [yt + 1.5, SK.hookH + dz], [yt, SK.hookH - 1.5 + dz],
    [yt, 1.0 + dz], [yt + 1.0, dz], [yb, dz], [yb, SK.neckBottom + dz],
  ])]);
  const pg = SK.peg;
  const peg = M.CrossSection.ofPolygons([ccw([
    [-pg.depth + 0.6, f.pegB], [y0 + 0.6, f.pegB], [y0 + 0.6, f.pegB + pg.h], [-pg.depth + 0.6, f.pegB + pg.h], [-pg.depth, f.pegB + pg.h - 0.6], [-pg.depth, f.pegB + 0.6],
  ])]);
  return M.CrossSection.union([body, hook, peg]);
}

// 装配姿态：轮廓所在平面 = 世界 YZ，厚度沿 x 居中于 xc；Y' 向 -y
// (u,v,w) → (xc + T/2 - w, yFace - u, v)：x=-w, y=-u, z=v 的行列式为 +1（不翻法线）
export function bracketAt(M, cs, xc, yFace) {
  return cs.extrude(SK.T).transform([0, -1, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, xc + SK.T / 2, yFace, 0, 1]);
}

// 打印姿态：轮廓平放，厚度沿 z
export function bracketPrint(M, cs) {
  return cs.extrude(SK.T);
}

// 底板底面的槽（每个挂架一条，后端开口、前端封口）
export function grooveCuts(M, Wt, Dt, xs) {
  return xs.map((x) => M.Manifold.cube([SK.grooveW, Dt - SK.grooveFront + 1, SK.groove + 1])
    .translate([x - SK.grooveW / 2, -Dt / 2 + SK.grooveFront, -1]));
}

// 洞洞板示意（只显示，不打印）：板面 + 孔阵，覆盖挂架所在的列
export function boardGhost(M, Wt, Dt, xs, h) {
  const f = skadisFrame(Dt);
  const y0 = Dt / 2 + SK.back;
  const x0 = Math.min(...xs) - SK.pitch * Math.ceil((Wt / 2 + 30 + Math.min(...xs)) / SK.pitch);
  const x1 = Math.max(...xs) + SK.pitch * Math.ceil((Wt / 2 + 30 - Math.max(...xs)) / SK.pitch);
  const zb = f.slotB - SK.pitch - 26, zt = h + 52;
  const W = x1 - x0 + 20;
  let board = M.Manifold.cube([W, SK.board, zt - zb]).translate([x0 - 10, y0, zb]);
  const slots = [];
  const r = SK.slotW / 2;
  const stadium = M.CrossSection.ofPolygons([ccw(slotPoly(r, SK.slotH))]);
  for (let k = -4; k <= 8; k++) {
    const zs = f.slotB + k * SK.rowDy;
    if (zs < zb + 4 || zs + SK.slotH > zt - 4) continue;
    const off = (k & 1) ? SK.rowDy : 0;
    for (let x = x0 - 40 + off; x <= x1 + 40; x += SK.pitch) {
      if (x < x0 - 10 + 6 || x > x0 - 10 + W - 6) continue;
      slots.push(stadium.extrude(SK.board + 2).transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, x, y0 + SK.board + 1, zs, 1]));
    }
  }
  if (slots.length) board = board.subtract(M.Manifold.union(slots));
  return board;
}
function slotPoly(r, H, n = 10) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const a = Math.PI + (Math.PI * i) / n; pts.push([r * Math.cos(a), r + r * Math.sin(a)]); }
  for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([r * Math.cos(a), H - r + r * Math.sin(a)]); }
  return pts;
}
export const skadisInfo = (Wt, Dt) => {
  const xs = skadisXs(Wt);
  return { xs, n: xs.length, gap: xs.length > 1 ? xs[1] - xs[0] : 0, L: skadisFrame(Dt).L };
};
export { SYS };
