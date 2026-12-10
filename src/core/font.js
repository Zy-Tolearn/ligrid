// 栗格单线字体（LiGrid Mono Stroke）
// 为 3D 打印刻字设计：几何圆头笔画，字高 6 单位，0 带斜杠以区分 O。
// 输出为 CCW 多边形（胶囊体），NonZero 规则合并，可直接喂给 CrossSection。

const D2R = Math.PI / 180;
// 椭圆弧点列：圆心 (cx,cy)，半径 rx/ry，角度 a0→a1（度，可正可负方向）
function arc(cx, cy, rx, ry, a0, a1) {
  const n = Math.max(4, Math.ceil(Math.abs(a1 - a0) / 12));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (a0 + ((a1 - a0) * i) / n) * D2R;
    out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
  }
  return out;
}
const P = (...pts) => pts; // 折线
const flip = (strokes, w) => strokes.map((s) => s.map(([x, y]) => [w - x, 6 - y]));
const stadium = (w) => [
  ...arc(w / 2, 6 - w / 2, w / 2, w / 2, 180, 0),
  ...arc(w / 2, w / 2, w / 2, w / 2, 0, -180),
  [0, 6 - w / 2],
];

const six = [
  arc(2, 1.9, 2, 1.9, 0, 360),
  [[0, 1.9], ...arc(2.1, 3.9, 2.1, 2.1, 180, 42)],
];

// w = 字宽；s = 笔画列表
const GLYPHS = {
  ' ': { w: 2.2, s: [] },
  '0': { w: 4, s: [stadium(4), P([1.15, 1.6], [2.85, 4.4])] },
  '1': { w: 4, s: [P([0.7, 4.7], [2.3, 6], [2.3, 0]), P([0.7, 0], [3.9, 0])] },
  '2': { w: 4, s: [[...arc(2, 4, 2, 2, 162, -38), [0, 0], [4, 0]]] },
  '3': { w: 4, s: [arc(2, 4.5, 1.85, 1.5, 155, -90), arc(2, 1.5, 2, 1.5, 90, -158)] },
  '4': { w: 4, s: [P([3.1, 0], [3.1, 6], [0, 1.7], [4, 1.7])] },
  '5': { w: 4, s: [[[3.8, 6], [0.5, 6], [0.3, 3.3], ...arc(1.95, 1.95, 2.05, 1.95, 140, -150)]] },
  '6': { w: 4, s: six },
  '7': { w: 4, s: [P([0, 6], [4, 6], [1.3, 0])] },
  '8': { w: 4, s: [arc(2, 4.5, 1.7, 1.5, -90, 270), arc(2, 1.55, 2, 1.55, 90, 450)] },
  '9': { w: 4, s: flip(six, 4) },

  A: { w: 4.2, s: [P([0, 0], [2.1, 6], [4.2, 0]), P([0.75, 2], [3.45, 2])] },
  B: { w: 4, s: [[[0, 3], [2.6, 3], ...arc(2.6, 4.5, 1.4, 1.5, -90, 90), [0, 6], [0, 0], [2.6, 0], ...arc(2.6, 1.5, 1.4, 1.5, -90, 90)]] },
  C: { w: 4, s: [[...arc(2, 4, 2, 2, 22, 180), ...arc(2, 2, 2, 2, 180, 338)]] },
  D: { w: 4, s: [[[0, 0], [0, 6], [1.6, 6], ...arc(1.6, 3.6, 2.4, 2.4, 90, 0), ...arc(1.6, 2.4, 2.4, 2.4, 0, -90), [0, 0]]] },
  E: { w: 3.8, s: [P([3.8, 6], [0, 6], [0, 0], [3.8, 0]), P([0, 3.1], [3, 3.1])] },
  F: { w: 3.8, s: [P([3.8, 6], [0, 6], [0, 0]), P([0, 3.1], [3, 3.1])] },
  G: { w: 4, s: [[...arc(2, 4, 2, 2, 22, 180), ...arc(2, 2, 2, 2, 180, 360), [4, 2.9], [2.3, 2.9]]] },
  H: { w: 4, s: [P([0, 0], [0, 6]), P([4, 0], [4, 6]), P([0, 3.1], [4, 3.1])] },
  I: { w: 2.6, s: [P([1.3, 0], [1.3, 6]), P([0, 6], [2.6, 6]), P([0, 0], [2.6, 0])] },
  J: { w: 4, s: [[[1.6, 6], [4, 6], [4, 2], ...arc(2, 2, 2, 2, 0, -180)]] },
  K: { w: 4, s: [P([0, 0], [0, 6]), P([4, 6], [0, 2.1]), P([1.45, 3.5], [4, 0])] },
  L: { w: 3.7, s: [P([0, 6], [0, 0], [3.7, 0])] },
  M: { w: 4.8, s: [P([0, 0], [0, 6], [2.4, 2.2], [4.8, 6], [4.8, 0])] },
  N: { w: 4, s: [P([0, 0], [0, 6], [4, 0], [4, 6])] },
  O: { w: 4.2, s: [stadium(4.2)] },
  P: { w: 4, s: [[[0, 0], [0, 6], [2.5, 6], ...arc(2.5, 4.45, 1.5, 1.55, 90, -90), [0, 2.9]]] },
  Q: { w: 4.2, s: [stadium(4.2), P([2.6, 1.5], [4.3, -0.4])] },
  R: { w: 4, s: [[[0, 0], [0, 6], [2.5, 6], ...arc(2.5, 4.45, 1.5, 1.55, 90, -90), [0, 2.9]], P([2.1, 2.9], [4, 0])] },
  S: { w: 4, s: [[...arc(2, 4.5, 1.85, 1.5, 12, 270), ...arc(2, 1.5, 2, 1.5, 90, -168)]] },
  T: { w: 4.2, s: [P([0, 6], [4.2, 6]), P([2.1, 6], [2.1, 0])] },
  U: { w: 4, s: [[[0, 6], [0, 2], ...arc(2, 2, 2, 2, 180, 360), [4, 6]]] },
  V: { w: 4.2, s: [P([0, 6], [2.1, 0], [4.2, 6])] },
  W: { w: 5, s: [P([0, 6], [1.15, 0], [2.5, 4.2], [3.85, 0], [5, 6])] },
  X: { w: 4, s: [P([0, 0], [4, 6]), P([0, 6], [4, 0])] },
  Y: { w: 4.2, s: [P([0, 6], [2.1, 2.9], [4.2, 6]), P([2.1, 2.9], [2.1, 0])] },
  Z: { w: 4, s: [P([0, 6], [4, 6], [0, 0], [4, 0])] },

  // 小写（元器件常用：10k 4k7 100n 10u 22p 1m 4r7 2x3）
  k: { w: 3.5, s: [P([0, 0], [0, 6]), P([3.4, 4], [0, 1.35]), P([1.2, 2.3], [3.5, 0])] },
  n: { w: 3.6, s: [P([0, 0], [0, 4]), [[0, 2.4], ...arc(1.8, 2.4, 1.8, 1.6, 180, 0), [3.6, 0]]] },
  u: { w: 3.6, s: [[[0, 4], [0, 1.6], ...arc(1.8, 1.6, 1.8, 1.6, 180, 360)], P([3.6, 4], [3.6, 0])] },
  'µ': { w: 3.6, s: [[[0, -1.8], [0, 4]], [[0, 1.6], ...arc(1.8, 1.6, 1.8, 1.6, 180, 360)], P([3.6, 4], [3.6, 0])] },
  p: { w: 3.7, s: [P([0, 4], [0, -1.9]), arc(1.85, 2, 1.85, 2, 0, 360)] },
  m: { w: 5.2, s: [P([0, 0], [0, 4]), [[0, 2.6], ...arc(1.3, 2.6, 1.3, 1.4, 180, 0), [2.6, 0]], [[2.6, 2.6], ...arc(3.9, 2.6, 1.3, 1.4, 180, 0), [5.2, 0]]] },
  r: { w: 2.8, s: [P([0, 0], [0, 4]), [[0, 2.3], ...arc(1.6, 2.3, 1.6, 1.6, 180, 35)]] },
  f: { w: 3.4, s: [[[1, 0], [1, 4.6], ...arc(2.4, 4.6, 1.4, 1.4, 180, 40)], P([0, 4], [2.8, 4])] },
  x: { w: 3.2, s: [P([0, 0], [3.2, 4]), P([0, 4], [3.2, 0])] },
  'Ω': { w: 4.4, s: [[[0, 0], [1.4, 0], [1.4, 0.95], ...arc(2.2, 3.35, 2.15, 2.6, 250, -70), [3, 0.95], [3, 0], [4.4, 0]]] },

  '.': { w: 0.8, s: [P([0.4, 0])] },
  ',': { w: 1, s: [P([0.7, 0.3], [0.2, -1])] },
  ':': { w: 0.8, s: [P([0.4, 0.4]), P([0.4, 3.6])] },
  '-': { w: 3, s: [P([0.2, 2.9], [2.8, 2.9])] },
  '_': { w: 4, s: [P([0, -0.6], [4, -0.6])] },
  '+': { w: 3.6, s: [P([0, 2.9], [3.6, 2.9]), P([1.8, 1.1], [1.8, 4.7])] },
  '=': { w: 3.4, s: [P([0, 2], [3.4, 2]), P([0, 3.9], [3.4, 3.9])] },
  '/': { w: 3, s: [P([0, -0.3], [3, 6.3])] },
  '×': { w: 3.2, s: [P([0.1, 1.3], [3.1, 4.5]), P([0.1, 4.5], [3.1, 1.3])] },
  '#': { w: 4, s: [P([1.2, 0], [1.6, 6]), P([2.6, 0], [3, 6]), P([0, 2], [4, 2]), P([0, 4], [4, 4])] },
  '%': { w: 4, s: [P([0, 0], [4, 6]), arc(0.9, 5.1, 0.85, 0.85, 0, 360), arc(3.1, 0.9, 0.85, 0.85, 0, 360)] },
  '(': { w: 1.9, s: [arc(3.6, 3, 3.4, 3.6, 124, 236)] },
  ')': { w: 1.9, s: [arc(-1.7, 3, 3.4, 3.6, 56, -56)] },
  '°': { w: 2, s: [arc(1, 5, 0.9, 0.9, 0, 360)] },
  '·': { w: 0.8, s: [P([0.4, 3])] },
  '±': { w: 3.6, s: [P([0, 3.4], [3.6, 3.4]), P([1.8, 1.6], [1.8, 5.2]), P([0, 0.6], [3.6, 0.6])] },
};
const TRACK = 1.35; // 字距（单位）

export function glyphFor(ch) {
  if (GLYPHS[ch]) return GLYPHS[ch];
  if (ch === 'μ') return GLYPHS['µ'];
  const up = ch.toUpperCase();
  if (GLYPHS[up]) return GLYPHS[up];
  return null;
}
export const isSupported = (ch) => !!glyphFor(ch);

// 单行宽度（单位）；track = 字距（单位）
export function lineUnits(str, track = TRACK) {
  let w = 0, n = 0;
  for (const ch of str) {
    const g = glyphFor(ch);
    if (!g) continue;
    w += g.w; n++;
  }
  return n ? w + track * (n - 1) : 0;
}

// 字距（单位）。给了 gap（mm）时，笔画加粗后相邻两个字之间至少还留 gap 宽，不会粘成一团
const trackFor = (height, stroke, gap) => (gap == null ? TRACK : Math.max(TRACK, (stroke + gap) * 6 / height));

// 胶囊多边形（CCW）
function capsule(p, q, r, seg = 5) {
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const L = Math.hypot(dx, dy);
  const out = [];
  if (L < 1e-6) {
    const n = seg * 2 + 2;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push([p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)]);
    }
    return out;
  }
  const a = Math.atan2(dy, dx);
  for (let i = 0; i <= seg; i++) {
    const t = a - Math.PI / 2 + (Math.PI * i) / seg;
    out.push([q[0] + r * Math.cos(t), q[1] + r * Math.sin(t)]);
  }
  for (let i = 0; i <= seg; i++) {
    const t = a + Math.PI / 2 + (Math.PI * i) / seg;
    out.push([p[0] + r * Math.cos(t), p[1] + r * Math.sin(t)]);
  }
  return out;
}

// 任意折线 → 胶囊多边形（刻度线等）
export function strokePolys(strokes, r) {
  const out = [];
  for (const st of strokes) {
    if (st.length === 1) out.push(capsule(st[0], st[0], r));
    for (let i = 0; i < st.length - 1; i++) out.push(capsule(st[i], st[i + 1], r));
  }
  return out;
}

/**
 * 文字 → 多边形
 * @param {string} text  支持 \n 或 | 换行
 * @param {object} o { height: 字高 mm, stroke: 笔画宽 mm, align: 'center'|'left'|'right', lineGap: 行距倍数, gap: 字间最小留白 mm }
 * @returns {{ polys: number[][][], width: number, height: number }} 以 (0,0) 为文本块中心
 */
export function textPolys(text, o = {}) {
  const height = o.height ?? 4;
  const stroke = o.stroke ?? Math.max(0.5, height * 0.15);
  const track = trackFor(height, stroke, o.gap);
  const s = height / 6;
  const r = stroke / 2;
  const lines = String(text).split(/\n|\|/).map((l) => l.trim()).filter((l) => l.length);
  if (!lines.length) return { polys: [], width: 0, height: 0 };
  const lineH = 6 * (o.lineGap ?? 1.55);
  const blockH = 6 + lineH * (lines.length - 1);
  const polys = [];
  let maxW = 0;
  lines.forEach((line, li) => {
    const wU = lineUnits(line, track);
    maxW = Math.max(maxW, wU);
    let x = o.align === 'left' ? 0 : o.align === 'right' ? -wU : -wU / 2;
    const y0 = blockH / 2 - 6 - li * lineH; // 本行基线（单位）
    for (const ch of line) {
      const g = glyphFor(ch);
      if (!g) continue;
      for (const st of g.s) {
        const pts = st.map(([px, py]) => [(x + px) * s, (y0 + py) * s]);
        if (pts.length === 1) polys.push(capsule(pts[0], pts[0], r));
        for (let i = 0; i < pts.length - 1; i++) polys.push(capsule(pts[i], pts[i + 1], r));
      }
      x += g.w + track;
    }
  });
  return { polys, width: maxW * s + stroke, height: blockH * s + stroke, lines: lines.length };
}

/**
 * 在给定框内能排多大：先按单行，放不下时按空格折行。只算尺寸，不出多边形。
 * o: { maxHeight, minHeight, minStroke, strokeRatio, gap }
 * @returns {{ t: string, h: number, stroke: number } | null} t = 实际排的文字（可能折了行），h = 字高；框是空的返回 null
 */
export function fitSize(text, boxW, boxH, o = {}) {
  const maxH = o.maxHeight ?? 5;
  const minH = o.minHeight ?? 2.4;
  const strokeRatio = o.strokeRatio ?? 0.15;
  const minStroke = o.minStroke ?? 0.5;
  const strokeAt = (h) => Math.max(minStroke, h * strokeRatio);
  const tryLayout = (t) => {
    const lines = String(t).split(/\n|\|/).filter((l) => l.trim().length);
    if (!lines.length) return null;
    const hU = 6 + 6 * 1.55 * (lines.length - 1);
    // 字高 h 时：宽 = 行宽(单位)*h/6 + 笔画，高 = hU*h/6 + 笔画；笔画和字距都随 h 变，二分找最大的 h
    const fits = (h) => {
      const st = strokeAt(h), tr = trackFor(h, st, o.gap);
      const wU = Math.max(...lines.map((l) => lineUnits(l, tr)));
      return wU * h / 6 + st <= boxW + 1e-9 && hU * h / 6 + st <= boxH + 1e-9;
    };
    if (fits(maxH)) return { t, h: maxH };
    let lo = 0, hi = maxH;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (fits(m)) lo = m; else hi = m; }
    return { t, h: lo };
  };
  let best = tryLayout(text);
  if (!best) return null;
  if (best.h < minH && !/\n|\|/.test(text) && /\s/.test(text.trim())) {
    const alt = tryLayout(text.trim().replace(/\s+/, '\n'));
    if (alt && alt.h > best.h) best = alt;
  }
  return { ...best, stroke: strokeAt(best.h) };
}

/**
 * 在给定框内自动排字：先按单行尝试，放不下则缩小，最小字高 minH，仍放不下时按空格折行。
 * 小于 0.8×minH 就不排了（返回 null）。
 */
export function fitText(text, boxW, boxH, o = {}) {
  const minH = o.minHeight ?? 2.4;
  const best = fitSize(text, boxW, boxH, o);
  if (!best || best.h < minH * 0.8) return null; // 实在放不下
  const out = textPolys(best.t, { height: best.h, stroke: best.stroke, align: o.align || 'center', gap: o.gap });
  out.cap = best.h; // 实际字高，便于同一面上统一字号
  return out;
}
