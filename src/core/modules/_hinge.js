// 翻盖合页：BX.H 盒体一侧 + LD.H 盖子一侧，共用同一套坐标
//
// 侧视（y 向后，z 向上），盖子合上时：
//
//          盖板 T=2            节   挡墙
//   ═══════════════════════╗ ╭───╮ ┃▌
//                          ║ │ ● │ ┃▌   ● 轴心 (yA, zA)，销子 = 1.75 耗材
//   ───────────────────────╨┐╰───╯╌┃▌ ← 口沿 zRim
//        分格              ╰╲  托底  ▌
//                             ╲45°   ▌
//
// · 节顶与盖顶齐平，合页全部在 42 网格占位之内，相邻盒子互不干涉。
// · 掀开时盖子顶面转到后挡墙上沿停住（约 103°），重心过了竖直线，盖子自己立得住。
// · 盒节与盖节沿宽度方向交错；盒节在两端，与侧壁连成一体，销子从侧面穿入。
import { SYS } from '../constants.js';
import { rrPrism, extrudeYZ, union } from '../geom.js';

export const HG = SYS.hinge;

// 合页关键坐标（盒子局部坐标；盖子传 zRim = 0）
export function hingeFrame(W, D, zRim) {
  const { T, R, stop, gap, cr } = HG;
  const yA = D / 2 - stop - gap - R;       // 轴心
  const zA = zRim + T - R;
  const yP = yA - R - cr;                  // 盖板后沿（盒节所在段）
  const rr = R + cr + 0.8;                 // 托底包住节槽的外半径：槽外至少留 0.8 壁
  const yB = yA - rr;                      // 托底前沿
  return { yA, zA, yP, yB, rr, zRim, zTop: zRim + T };
}

// 节的分段：盖节 n 段居中均布，其余全给盒节（两端盒节与侧壁相连）
export function hingeSegs(W) {
  const n = Math.max(2, Math.round(W / 21));
  const lid = [];
  for (let i = 0; i < n; i++) {
    const c = -W / 2 + (W * (2 * i + 1)) / (2 * n);
    lid.push([c - HG.seg / 2, c + HG.seg / 2]);
  }
  const box = [];
  let x = -W / 2;
  for (const [a, b] of lid) { box.push([x, a - HG.cx]); x = b + HG.cx; }
  box.push([x, W / 2]);
  return { lid, box, n };
}

// 沿 x 的圆柱
export const cylX = (M, r, x0, x1, y, z, seg = 48) =>
  M.Manifold.cylinder(x1 - x0, r, r, seg).rotate([0, 90, 0]).translate([x0, y, z]);

// 张角 → 盖子绕轴旋转的变换（供干涉检查 / 视图动画）
export function lidOpenTransform(M, model, W, D, angleDeg) {
  const { yA, zA } = hingeFrame(W, D, 0);
  return model.translate([0, -yA, -zA]).rotate([-angleDeg, 0, 0]).translate([0, yA, zA]);
}

/**
 * 在盒壳 s 上加合页（盒体一侧）。s 为 binShell() 的返回值，需已按无唇构建。
 */
export function boxHinge(M, s) {
  const { W, D, zRim } = s.dims;
  const f = hingeFrame(W, D, zRim);
  const { lid, box } = hingeSegs(W);
  const { T, R, stop, cr, cx, holeBox } = HG;

  // 1. 托底：前面竖直，下面沿节槽外圆转到 45°，再 45° 斜回后壁 —— 包住节槽、不用支撑、尽量少占分格
  const yw = s.inner.y1 + 0.6;
  const pts = [[yw, zRim], [f.yB, zRim], [f.yB, f.zA]];
  for (let k = 1; k <= 6; k++) {
    const a = Math.PI + (k / 6) * (Math.PI / 4); // 180° → 225°
    pts.push([f.yA + f.rr * Math.cos(a), f.zA + f.rr * Math.sin(a)]);
  }
  const [yT, zT] = pts[pts.length - 1];
  pts.push([yw, zT - (yw - yT)]);
  // 太矮的盒子：托底截在盒底面上
  const poly = pts.map(([y, z]) => [y, Math.max(z, SYS.baseH)]).filter((q, i, arr) => i === 0 || q[0] !== arr[i - 1][0] || q[1] !== arr[i - 1][1]);
  s.addsAfter.push(extrudeYZ(M, poly, s.inner.x0 - 0.6, s.inner.x1 + 0.6));

  // 2. 口沿以上：后挡墙 + 盒节，都裁在盒外形里
  const outer = rrPrism(M, W, D, SYS.rOut, zRim - 4, zRim + T);
  const wallBack = M.Manifold.cube([W + 2, stop + 1, T + 0.02]).translate([-W / 2 - 1, D / 2 - stop, zRim - 0.01]);
  const knuckles = box.map(([a, b]) => cylX(M, R, a, b, f.yA, f.zA));
  s.addsAfter.push(union(M, [wallBack, ...knuckles]).intersect(outer));

  // 3. 盖节的转动槽 + 销孔
  for (const [a, b] of lid) s.cutsAfter.push(cylX(M, R + cr, a - cx, b + cx, f.yA, f.zA));
  s.cutsAfter.push(cylX(M, holeBox / 2, -W / 2 - 1, W / 2 + 1, f.yA, f.zA, 24));

  // 4. 前沿指甲槽：外壁上沿掏一道斜口，指甲从这里勾住盖子前沿
  const gw = Math.min(18, W * 0.4);
  const y0 = -D / 2 - 0.1, y1 = -D / 2 + 1.2;
  s.cutsAfter.push(extrudeYZ(M, [[y0, zRim + 0.01], [y1, zRim + 0.01], [y1, zRim - 0.5], [y0, zRim - 2.0]], -gw / 2, gw / 2));
  return f;
}
