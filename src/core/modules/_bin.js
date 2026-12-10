// 盒体公共部分：脚 / 连接层 / 外壁 / 堆叠唇 / 磁铁孔 / 正面刻码
import { SYS } from '../constants.js';
import { hullRings, insetRing, rrPrism, profileSolid, pocket, extrudeYZ, union } from '../geom.js';
import { textPolys } from '../font.js';
import { socketCutter } from './bp.js';

export function binDims(gx, gy, gz, lip) {
  const W = gx * SYS.G - SYS.gap;
  const D = gy * SYS.G - SYS.gap;
  const zRim = gz * SYS.H;
  const zTop = lip ? zRim + SYS.lipTop : zRim;
  return { W, D, zRim, zTop };
}

// 隔板顶面相对口沿的高度：密封模式略高出口沿，配合盖子把每格封住
export const tDivOf = (lip, seal) => (!lip ? 0 : seal ? 0.25 : -0.6);

// 把 [a0,a1] 按 n 格、隔板厚 t 均分
export function split1D(a0, a1, n, t) {
  const w = (a1 - a0 - t * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => [a0 + i * (w + t), a0 + i * (w + t) + w]);
}

export const cellCenters = (gx, gy) => {
  const out = [];
  for (let j = 0; j < gy; j++)
    for (let i = 0; i < gx; i++) out.push([(i - (gx - 1) / 2) * SYS.G, (j - (gy - 1) / 2) * SYS.G]);
  return out;
};

/**
 * 盒壳。返回 { adds, cuts, addsAfter, cutsAfter, dims, inner, tDiv, ch }
 * 最终几何 = ((∪adds − ∪cuts) ∪ addsAfter) − ∪cutsAfter
 */
export function binShell(M, o) {
  const { gx, gy, gz, lip = true, magnets = false, seal = true, wall = 1.2, solidFill = false } = o;
  const dims = binDims(gx, gy, gz, lip);
  const { W, D, zRim, zTop } = dims;
  const tDiv = o.tDiv ?? (solidFill ? 0 : tDivOf(lip, seal));
  const adds = [], cuts = [], addsAfter = [], cutsAfter = [];

  // 脚：每格一个，三段凸体
  for (const [cx, cy] of cellCenters(gx, gy)) {
    adds.push(profileSolid(M, SYS.G - SYS.gap, SYS.G - SYS.gap, SYS.rOut, SYS.foot, cx, cy));
  }
  // 连接层 + 外壁实体
  adds.push(rrPrism(M, W, D, SYS.rOut, SYS.footH, zTop));

  // 堆叠唇空腔
  if (lip) {
    const tip = SYS.lipTip; // 2.6
    const t0 = Math.max(tDiv, 0);
    const R = (inset, t) => insetRing(W, D, SYS.rOut, inset, zRim + t);
    cuts.push(hullRings(M, [R(tip - t0, t0), R(1.9, 0.7)]));
    cuts.push(hullRings(M, [R(1.9, 0.7), R(1.9, 2.5)]));
    cuts.push(hullRings(M, [R(1.9, 2.5), R(1.9 - (SYS.lipTop + 0.3 - 2.5), SYS.lipTop + 0.3)]));
    if (tDiv < 0) cuts.push(hullRings(M, [R(tip, tDiv), R(tip, 0.71)]));
  } else {
    // 无唇：口沿顶面 0.4 倒角，手感更好
  }

  // 让位槽：底板格与格之间的脊和四格交汇处的小柱顶到 z=5.0，
  // 而多格盒的连接层底面在 z=4.75。在连接层底面掏出对应的让位，使盒子完全落座在倒角上。
  if (gx > 1 || gy > 1) {
    const slab = rrPrism(M, W + 2, D + 2, 1, SYS.footH, SYS.plate.h + 0.25);
    const holes = M.Manifold.union(cellCenters(gx, gy).map(([cx, cy]) => socketCutter(M, cx, cy, 0, -1, 0.15)));
    cutsAfter.push(slab.subtract(holes));
  }

  // 磁铁孔（盒脚底部）
  if (magnets) {
    for (const [cx, cy] of cellCenters(gx, gy)) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        cutsAfter.push(
          M.Manifold.cylinder(SYS.magnet.h + 0.01, SYS.magnet.d / 2, SYS.magnet.d / 2, 28)
            .translate([cx + sx * SYS.magnet.off, cy + sy * SYS.magnet.off, -0.01]),
        );
      }
    }
  }

  const inner = { x0: -W / 2 + wall, x1: W / 2 - wall, y0: -D / 2 + wall, y1: D / 2 - wall, z0: SYS.baseH };
  const ch = lip ? Math.max(0, SYS.lipTip - wall) : 0;
  return { adds, cuts, addsAfter, cutsAfter, dims, inner, tDiv, ch, wall };
}

// 对靠外壁的面加顶部倒角（给堆叠唇提供 45° 支撑）
export function outerSides(cell, inner, eps = 0.05) {
  return {
    l: Math.abs(cell.x0 - inner.x0) < eps,
    r: Math.abs(cell.x1 - inner.x1) < eps,
    f: Math.abs(cell.y0 - inner.y0) < eps,
    b: Math.abs(cell.y1 - inner.y1) < eps,
  };
}

// 正面刻字（外壁正面，左下角）：默认刻栗格码；整套叠放时刻位置码 + 内容。
// 放不下先把字高降到 3.2，再放不下换 o.fallback（短文字），都不行就不刻
export function frontCode(M, shell, text, o = {}) {
  if (!text) return null;
  const { W, D, zRim } = shell.dims;
  const depth = o.depth ?? 0.35;
  const tries = [];
  for (const t of [text, o.fallback].filter(Boolean)) for (const h of [...new Set([o.height ?? 3.2, 3.2])]) tries.push([t, h]);
  let tp = null, h = 3.2;
  for (const [t, hh] of tries) {
    if (SYS.baseH + 0.6 + hh > zRim - 0.5) continue;
    const q = textPolys(t, { height: hh, stroke: o.stroke ?? (hh > 3.5 ? 0.65 : 0.55), align: 'left' });
    if (q.polys.length && q.width <= W - 10) { tp = q; h = hh; break; }
  }
  if (!tp) return null;
  const zMid = SYS.baseH + 0.6 + h / 2;
  const cs = M.CrossSection.ofPolygons(tp.polys, 'NonZero');
  // (u,v) = (x,z)，沿 +y 拉伸
  const y0 = -D / 2 - 0.02, y1 = -D / 2 + depth;
  return cs.extrude(y1 - y0)
    .transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, y1, 0, 1])
    .translate([-W / 2 + 5.2, 0, zMid]);
}

// 合成最终实体
export function finish(M, s) {
  let m = union(M, s.adds);
  const c = union(M, s.cuts);
  if (c) m = m.subtract(c);
  const a2 = union(M, s.addsAfter);
  if (a2) m = m.add(a2);
  const c2 = union(M, s.cutsAfter);
  if (c2) m = m.subtract(c2);
  return m;
}

// 标签斜台（Gridfinity 风格 45° 台）。side: 'b' 后 / 'f' 前
export function tabWedge(M, cell, side, zTop, depth, floorZ) {
  const avail = zTop - floorZ - 1.0;
  let dt = Math.min(depth, (cell.y1 - cell.y0) * 0.62);
  if (dt + 1.2 > avail) dt = avail - 1.2;
  if (dt < 3) return null;
  const k = side === 'b' ? 1 : -1;
  const yb = side === 'b' ? cell.y1 : cell.y0;
  // YZ 多边形：(y, z)
  const poly = [
    [yb + k * 0.6, zTop],
    [yb - k * dt, zTop],
    [yb - k * dt, zTop - 1.2],
    [yb + k * 0.6, zTop - 1.2 - dt - 0.6],
  ];
  return { solid: extrudeYZ(M, poly, cell.x0 - 0.6, cell.x1 + 0.6), dt, yb, k };
}

export { pocket };
