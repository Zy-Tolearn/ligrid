// 几何工具：圆角矩形、环形 hull、内存回收
// M = manifold-3d 的 wasm 顶层对象（含 Manifold / CrossSection）

// ── 内存追踪 ─────────────────────────────────────────────
// manifold 对象位于 wasm 堆上，需要手动 delete。这里给所有返回
// Manifold / CrossSection 的方法打补丁，构建结束后统一释放。
let registry = null;
export function installGC(M) {
  if (M.__gewuGC) return;
  M.__gewuGC = true;
  const classes = [M.Manifold, M.CrossSection];
  const track = (r) => {
    if (!registry) return r;
    if (Array.isArray(r)) r.forEach(track);
    else if (r && classes.some((C) => r instanceof C)) registry.push(r);
    return r;
  };
  for (const C of classes) {
    for (const name of Object.getOwnPropertyNames(C)) {
      if (['length', 'name', 'prototype'].includes(name)) continue;
      const f = C[name];
      if (typeof f !== 'function') continue;
      C[name] = function (...a) { return track(f.apply(this, a)); };
    }
    for (const name of Object.getOwnPropertyNames(C.prototype)) {
      if (['constructor', 'delete'].includes(name)) continue;
      const desc = Object.getOwnPropertyDescriptor(C.prototype, name);
      if (!desc || typeof desc.value !== 'function') continue;
      const f = desc.value;
      C.prototype[name] = function (...a) { return track(f.apply(this, a)); };
    }
  }
}
export function gcScope(fn) {
  const prev = registry;
  registry = [];
  const mine = registry;
  try {
    return fn();
  } finally {
    registry = prev;
    for (const o of mine) { try { o.delete(); } catch { /* already freed */ } }
  }
}

// ── 圆角矩形 ─────────────────────────────────────────────
export function segFor(r) {
  if (r <= 0.05) return 0;
  return Math.max(3, Math.min(12, Math.ceil(r * 2.6)));
}

// 返回 CCW 点列 [[x,y],...]；矩形 [x0,x1]×[y0,y1]，圆角 r
export function rrPoints(x0, y0, x1, y1, r, seg) {
  const w = x1 - x0, d = y1 - y0;
  r = Math.max(0, Math.min(r, w / 2 - 1e-4, d / 2 - 1e-4));
  const n = seg ?? segFor(r);
  if (n === 0 || r < 0.05) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const pts = [];
  const corners = [
    [x1 - r, y0 + r, -90], // 右前
    [x1 - r, y1 - r, 0],   // 右后
    [x0 + r, y1 - r, 90],  // 左后
    [x0 + r, y0 + r, 180], // 左前
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = ((a0 + (90 * i) / n) * Math.PI) / 180;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

// 居中圆角矩形 CrossSection
export function rrCS(M, w, d, r, cx = 0, cy = 0) {
  return M.CrossSection.ofPolygons([rrPoints(cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2, r)]);
}

// 圆角矩形柱体：z0 → z1
export function rrPrism(M, w, d, r, z0, z1, cx = 0, cy = 0) {
  return rrCS(M, w, d, r, cx, cy).extrude(z1 - z0).translate([0, 0, z0]);
}

// ── 环形 hull ────────────────────────────────────────────
// ring: { x0, y0, x1, y1, r, z }  → 所有环的凸包（用于脚、插座、口袋等凸体）
export function hullRings(M, rings) {
  const pts = [];
  for (const g of rings) {
    for (const [x, y] of rrPoints(g.x0, g.y0, g.x1, g.y1, g.r)) pts.push([x, y, g.z]);
  }
  return M.Manifold.hull(pts);
}

// 居中外形 W×D 的内缩环
export function insetRing(W, D, rOut, inset, z, cx = 0, cy = 0) {
  return {
    x0: cx - W / 2 + inset, x1: cx + W / 2 - inset,
    y0: cy - D / 2 + inset, y1: cy + D / 2 - inset,
    r: Math.max(0.3, rOut - inset), z,
  };
}

// 由轮廓 [[inset,z],...] 生成分段凸体（每相邻两环一段，避免非凸轮廓被 hull 填平）
export function profileSolid(M, W, D, rOut, profile, cx = 0, cy = 0) {
  const parts = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [i0, z0] = profile[i], [i1, z1] = profile[i + 1];
    if (z1 - z0 < 1e-6) continue;
    parts.push(hullRings(M, [insetRing(W, D, rOut, i0, z0, cx, cy), insetRing(W, D, rOut, i1, z1, cx, cy)]));
  }
  return M.Manifold.union(parts);
}

export const union = (M, list) => {
  const l = list.filter(Boolean);
  if (!l.length) return null;
  return l.length === 1 ? l[0] : M.Manifold.union(l);
};

// ── 口袋（分格腔体）─────────────────────────────────────
// p = { x0,x1,y0,y1,z0,z1, rc 竖向圆角, rf 底部圆角, rs 舀口半径, scoop:'f'|'b'|null,
//       ch 顶部倒角(给堆叠唇做支撑), chSides:{l,r,f,b} }
export function pocket(M, p) {
  const { x0, x1, y0, y1, z0, z1 } = p;
  const w = x1 - x0, d = y1 - y0, h = z1 - z0;
  const rc = p.rc ?? 1.5;
  const R = { l: p.rf || 0, r: p.rf || 0, f: p.rf || 0, b: p.rf || 0 };
  if (p.scoop && p.rs > 0) R[p.scoop] = Math.max(R[p.scoop], p.rs);
  // 限制圆角不超过腔体
  const lim = (v, span) => Math.max(0, Math.min(v, span));
  R.l = lim(R.l, Math.min(w * 0.45, h * 0.85));
  R.r = lim(R.r, Math.min(w * 0.45, h * 0.85));
  R.f = lim(R.f, Math.min(d * (R.b > 0 ? 0.45 : 0.9), h * 0.85));
  R.b = lim(R.b, Math.min(d * 0.45, h * 0.85));

  const chS = p.chSides || {};
  const ch = Math.max(0, p.ch || 0);
  const chActive = ch > 0 && (chS.l || chS.r || chS.f || chS.b);

  // 采样高度：每个圆角各自的弧度网格合并
  const hs = new Set([0]);
  for (const k of ['l', 'r', 'f', 'b']) {
    const Rk = R[k];
    if (Rk <= 0) continue;
    const n = Math.max(4, Math.min(10, Math.ceil(Rk * 1.2)));
    for (let i = 1; i <= n; i++) hs.add(+(Rk * (1 - Math.cos((i / n) * Math.PI / 2))).toFixed(4));
  }
  const inset = (Rk, hh) => (Rk <= 0 || hh >= Rk ? 0 : Rk - Math.sqrt(Math.max(0, Rk * Rk - (Rk - hh) ** 2)));
  const top = chActive ? z1 - ch : z1;
  const rings = [];
  for (const hh of [...hs].sort((a, b) => a - b)) {
    const z = z0 + hh;
    if (z >= top) continue;
    rings.push({
      x0: x0 + inset(R.l, hh), x1: x1 - inset(R.r, hh),
      y0: y0 + inset(R.f, hh), y1: y1 - inset(R.b, hh),
      r: rc, z,
    });
  }
  rings.push({ x0, x1, y0, y1, r: rc, z: top });
  if (chActive) {
    rings.push({
      x0: x0 + (chS.l ? ch : 0), x1: x1 - (chS.r ? ch : 0),
      y0: y0 + (chS.f ? ch : 0), y1: y1 - (chS.b ? ch : 0),
      r: Math.max(0.3, rc - ch * 0.3), z: z1,
    });
  }
  return hullRings(M, rings);
}

// 多边形（2D 点列）在 YZ 平面拉伸成沿 X 的柱体：x0→x1
// CrossSection 的 (u,v) 对应 (y,z)，拉伸方向 w 对应 +x：(u,v,w) → (w+x0, u, v)
// 这是轮换置换（行列式 +1），不会翻转法线。
export function extrudeYZ(M, polyYZ, x0, x1) {
  const cs = M.CrossSection.ofPolygons([ccw(polyYZ)]);
  // Mat4 列主序
  return cs.extrude(x1 - x0).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x0, 0, 0, 1]);
}
// 同理：在 XZ 平面拉伸成沿 +Y 的柱体：(u,v,w) → (u, w+y0, v) 是奇置换，需要镜像修正
export function extrudeXZ(M, polyXZ, y0, y1) {
  // 先在 (u, v) 上沿 -Y 拉伸：(u,v,w) → (u, -w, v) 行列式 = +1
  const cs = M.CrossSection.ofPolygons([ccw(polyXZ)]);
  return cs.extrude(y1 - y0).transform([1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, y1, 0, 1]);
}
export function ccw(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return a < 0 ? [...poly].reverse() : poly;
}
