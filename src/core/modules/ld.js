// LD 盖子 —— 插入堆叠唇的塞盖；平顶可刻字，或顶面做成小底板继续堆叠
import { SYS } from '../constants.js';
import { hullRings, insetRing, rrPrism, profileSolid, union } from '../geom.js';
import { binDims, cellCenters } from './_bin.js';
import { fitSize, textPolys } from '../font.js';
import { socketCutter } from './bp.js';
import { BX } from './bx.js';
import { HG, hingeFrame, hingeSegs, cylX } from './_hinge.js';

const CLR = 0.25; // 塞子与唇的单边间隙

// 盖面刻字。盖子顶面朝下打印，字落在最先打的几层，第一层压扁会把细笔画和窄字距挤没，
// 所以笔画至少 0.9 mm、字间至少留 0.5 mm、刻 0.8 mm 深。
// 字高不到 warnH 在 check 里提醒写短一点；不到 floorH 就不刻了（刻出来也是一团）。
export const LID_TEXT = { stroke: 0.9, gap: 0.5, depth: 0.8, warnH: 3, floorH: 2.6, line: 0.7, lineDepth: 0.6 };
const T_ = LID_TEXT;
const shortLabel = (s) => `「${String(s).replace(/\n/g, '|')}」`;
const advice = (s) => (/[|\n\s]/.test(String(s).trim()) ? '写短一点' : '写短一点，或用 | 分两行');
// 排一段字，顺手记下字太小 / 放不下
function placeText(issues, what, text, boxW, boxH, o) {
  const fit = boxW > 1 && boxH > 1 ? fitSize(text, boxW, boxH, { minHeight: T_.warnH, minStroke: T_.stroke, gap: T_.gap, ...o }) : null;
  if (!fit || fit.h < T_.floorH) {
    issues.push(`${what}${shortLabel(text)}放不下，没刻上去，${advice(text)}`);
    return null;
  }
  if (fit.h < T_.warnH - 0.05) issues.push(`${what}${shortLabel(text)}只能刻 ${fit.h.toFixed(1)} mm 高，打出来可能看不清，${advice(text)}`);
  const tp = textPolys(fit.t, { height: fit.h, stroke: fit.stroke, gap: T_.gap, align: o.align || 'center' });
  return tp.polys.length ? tp : null;
}

// 平顶盖的刻字
function flatText(p) {
  const issues = [];
  const text = String(p.text || '').trim();
  if (p.style === 'stack' || !text) return { tp: null, issues };
  const { W, D } = binDims(p.gx, p.gy, 1, true);
  const tp = placeText(issues, '刻字', text, W - 12, D - 12, { maxHeight: 8, strokeRatio: 0.13 });
  return { tp, issues };
}

// 翻盖盖面：前沿标题、分格线、每格标签。只排版不建模型，check 也用它报字太小。
// p._host = 所在 BX 盒的参数（由项目布局注入）
function hingeText(p) {
  const { W, D } = binDims(p.gx, p.gy, 1, false);
  const f = hingeFrame(W, D, 0);
  const marks = [], lines = [], issues = [];
  const host = p._host;
  const labels = (host?.labels || []).filter((x) => String(x || '').trim());
  const title = String(p.text || '').trim();
  const lw = T_.line;
  if (host) {
    const hp = { ...host, gx: p.gx, gy: p.gy };
    const { cells, inner } = BX.layout(hp);
    const yEnd = f.yB - 0.4; // 后排分格在盖面上可见到托底前沿为止
    // 前沿标题条：左对齐，下面一道分隔线
    let yStart = inner.y0;
    if (title && labels.length) {
      const sh = 7;
      const tp = placeText(issues, '标题', title, W - 12, sh - 1.4, { maxHeight: 4.2, align: 'left' });
      if (tp) marks.push({ tp, x: -W / 2 + 5.2, y: -D / 2 + 1.5 + sh / 2 });
      yStart = -D / 2 + 1.5 + sh;
      lines.push([inner.x0 + 1.2, yStart - lw / 2, inner.x1 - 1.2, yStart + lw / 2]);
      yStart += lw / 2;
    }
    if (p.grid && cells.length > 1) {
      const cols = [...new Set(cells.map((k) => k.c))].length;
      const rows = [...new Set(cells.map((k) => k.r))].length;
      for (let i = 0; i < cols - 1; i++) {
        const a = cells.find((k) => k.c === i && k.r === 0), b = cells.find((k) => k.c === i + 1 && k.r === 0);
        const x = (a.x1 + b.x0) / 2;
        lines.push([x - lw / 2, Math.max(inner.y0 + 1.2, yStart), x + lw / 2, yEnd - 1.2]);
      }
      for (let j = 0; j < rows - 1; j++) {
        const a = cells.find((k) => k.r === j && k.c === 0), b = cells.find((k) => k.r === j + 1 && k.c === 0);
        const y = (a.y1 + b.y0) / 2;
        if (y > yStart + 2) lines.push([inner.x0 + 1.2, y - lw / 2, inner.x1 - 1.2, y + lw / 2]);
      }
    }
    // 每格标签：统一成同一字高，整面看起来齐；个别太长的标签单独缩小，不拖累别的格子
    const boxes = cells.map((k) => {
      const label = String((host.labels || [])[k.i] || '').trim();
      const y0 = Math.max(k.y0, yStart), y1 = Math.min(k.y1, yEnd);
      return { label, i: k.i, x: (k.x0 + k.x1) / 2, y: (y0 + y1) / 2, w: k.x1 - k.x0 - 2.4, d: y1 - y0 - 2.4 };
    }).filter((b) => b.label);
    const opt = { maxHeight: 6, minHeight: T_.warnH, minStroke: T_.stroke, gap: T_.gap };
    const sizes = boxes.map((b) => (b.w > 2 && b.d > 2 ? fitSize(b.label, b.w, b.d, opt)?.h || 0 : 0));
    const hU = Math.min(opt.maxHeight, ...sizes.filter((h) => h >= T_.warnH - 0.05));
    boxes.forEach((b) => {
      const what = `第 ${b.i + 1} 格标签`;
      if (b.w <= 2 || b.d <= 2) return void issues.push(`${what}${shortLabel(b.label)}所在的格子被标题条 / 合页挡住了，没刻`);
      const tp = placeText(issues, what, b.label, b.w, b.d, { ...opt, maxHeight: hU });
      if (tp) marks.push({ tp, x: b.x, y: b.y });
    });
  }
  if (!labels.length && title) {
    const y1 = f.yB - 3, y0 = -D / 2 + 5;
    const tp = placeText(issues, '刻字', title, W - 12, y1 - y0, { maxHeight: 8, strokeRatio: 0.13 });
    if (tp) marks.push({ tp, x: 0, y: (y0 + y1) / 2 });
  }
  return { marks, lines, issues };
}

export const LD = {
  type: 'LD',
  name: '盖子',
  en: 'Lid',
  desc: '塞进堆叠唇的盖子。平顶款可刻内容；叠放款顶面是一块小底板，上面还能再放盒子；翻盖款配合页盒 BX.H，掀开不离身。',
  params: [
    { key: 'gx', label: '宽', short: 'W', unit: '格', type: 'int', min: 1, max: 8, def: 2, group: '尺寸' },
    { key: 'gy', label: '深', short: 'D', unit: '格', type: 'int', min: 1, max: 8, def: 1, group: '尺寸' },
    { key: 'style', label: '顶面', type: 'select', options: [['flat', '平顶'], ['stack', '叠放'], ['hinge', '翻盖']], def: 'flat', group: '样式' },
    { key: 'thick', label: '顶厚', short: 'T', unit: 'mm', type: 'float', min: 1.2, max: 4, step: 0.1, def: 2, group: '样式', when: (p) => p.style === 'flat' },
    { key: 'grip', label: '拉手', type: 'bool', def: true, group: '样式' },
    { key: 'grid', label: '分格线', type: 'bool', def: true, group: '样式', when: (p) => p.style === 'hinge', hint: '盖面刻出盒内分格，标签按格对齐' },
    { key: 'text', label: '顶面刻字', type: 'text', def: '', group: '样式', when: (p) => p.style !== 'stack', hint: '支持 A–Z 0–9 k n u p m Ω µ . - / + %，用 | 换行；翻盖有分格标签时作为前沿标题' },
  ],
  flags: { S: ['style', 'stack'], H: ['style', 'hinge'] },

  build(M, p) {
    if (p.style === 'hinge') return this.buildHinge(M, p);
    const { W, D } = binDims(p.gx, p.gy, 1, true);
    // 局部坐标：z=0 为盒口沿（t=0）
    const tStart = 0.25 + 0.2; // 密封隔板顶 + 0.2 间隙 —— 对密封 / 非密封盒都适用
    const plug = profileSolid(M, W, D, SYS.rOut, [
      [SYS.lipTip - tStart + CLR, tStart],
      [1.9 + CLR, 0.7],
      [1.9 + CLR, 2.5],
      [1.9 - (SYS.lipTop - 2.5) + CLR, SYS.lipTop],
    ]);
    const zA = SYS.lipTop;
    const parts = [plug];
    let top;
    if (p.style === 'stack') {
      const T = 1.2;
      parts.push(rrPrism(M, W, D, SYS.rOut, zA, zA + T + SYS.plate.h));
      top = zA + T + SYS.plate.h;
    } else {
      const T = p.thick;
      const c = 0.6;
      parts.push(hullRings(M, [
        insetRing(W, D, SYS.rOut, 0, zA),
        insetRing(W, D, SYS.rOut, 0, zA + T - c),
        insetRing(W, D, SYS.rOut, c, zA + T),
      ]));
      top = zA + T;
    }
    let m = union(M, parts);
    if (p.grip) {
      // 指甲槽：顶板前沿底面掏一个浅槽，盖子与口沿之间留出缝隙，不超出 42 网格占位
      const gw = Math.min(20, W * 0.36);
      const nd = p.style === 'stack' ? 0.6 : Math.min(1.0, p.thick - 0.8);
      m = m.subtract(rrPrism(M, gw, 4.6, 1.4, zA - 0.02, zA + nd, 0, -D / 2 + 0.6));
      if (p.style !== 'stack') {
        // 顶面提示线
        const hw = T_.line / 2;
        const bar = M.CrossSection.ofPolygons([[[-gw / 2 + 3, -hw], [gw / 2 - 3, -hw], [gw / 2 - 3, hw], [-gw / 2 + 3, hw]]]);
        const bd = Math.min(T_.lineDepth, p.thick - 0.6);
        m = m.subtract(bar.extrude(bd + 0.01).translate([0, -D / 2 + 3.2, top - bd]));
      }
    }
    if (p.style === 'stack') {
      const zS = zA + 1.2;
      const cut = union(M, cellCenters(p.gx, p.gy).map(([cx, cy]) => socketCutter(M, cx, cy, zS, zS)));
      m = m.subtract(cut);
    } else {
      const { tp } = flatText(p);
      if (tp) {
        const dep = Math.min(T_.depth, p.thick - 0.6); // 顶板至少留 0.6
        m = m.subtract(M.CrossSection.ofPolygons(tp.polys, 'NonZero').extrude(dep + 0.01).translate([0, 0, top - dep]));
      }
    }
    return { model: m, flipForPrint: p.style !== 'stack' };
  },

  // 翻盖：盖板平放在口沿上（局部 z=0 为口沿），后沿交错的节套在销子上
  // p._host = 所在 BX 盒的参数（由项目布局注入），用来按格对齐标签和分格线
  buildHinge(M, p) {
    const { W, D } = binDims(p.gx, p.gy, 1, false);
    const f = hingeFrame(W, D, 0);
    const { T, R, holeLid } = HG;
    const c = 0.6;
    let plate = hullRings(M, [
      insetRing(W, D, SYS.rOut, 0, 0),
      insetRing(W, D, SYS.rOut, 0, T - c),
      insetRing(W, D, SYS.rOut, c, T),
    ]);
    plate = plate.intersect(M.Manifold.cube([W + 2, f.yP + D / 2 + 1, T + 2]).translate([-W / 2 - 1, -D / 2 - 1, -1]));
    const { lid } = hingeSegs(W);
    const knuckles = lid.map(([a, b]) => cylX(M, R, a, b, f.yA, f.zA)
      .add(M.Manifold.cube([b - a, f.yA - f.yP + 0.01, T]).translate([a, f.yP - 0.01, 0])));
    let m = union(M, [plate, ...knuckles]);
    m = m.subtract(cylX(M, holeLid / 2, -W / 2 - 1, W / 2 + 1, f.yA, f.zA, 24));

    const cuts = [];
    if (p.grip) {
      // 前沿底面浅槽：只在外壁正上方，配合盒子外壁的斜口，指甲能勾住；不影响各格密封
      const gw = Math.min(18, W * 0.4);
      cuts.push(rrPrism(M, gw, 2.4, 0.6, -0.02, 0.6, 0, -D / 2));
    }
    const { marks, lines } = hingeText(p);
    for (const { tp, x, y } of marks) {
      cuts.push(M.CrossSection.ofPolygons(tp.polys, 'NonZero').extrude(T_.depth + 0.01).translate([x, y, T - T_.depth]));
    }
    for (const [x0, y0, x1, y1] of lines) {
      if (x1 - x0 > 0.01 && y1 - y0 > 0.01) cuts.push(M.Manifold.cube([x1 - x0, y1 - y0, T_.lineDepth + 0.01]).translate([x0, y0, T - T_.lineDepth]));
    }
    if (cuts.length) m = m.subtract(union(M, cuts));
    return { model: m, flipForPrint: true };
  },

  info(p) {
    const { W, D } = binDims(p.gx, p.gy, 1, true);
    if (p.style === 'hinge') {
      return {
        size: [W, D, HG.T + (HG.R - HG.T) + HG.R],
        lines: ['翻盖：掀开约 103° 靠住后挡墙，自己立得住', `销子：1.75 耗材剪 ${Math.round(W)} mm，从盒子侧面穿入`, '打印时顶面朝下（自动翻转），不用支撑'],
        warnings: [],
      };
    }
    const h = p.style === 'stack' ? SYS.lipTop - 0.45 + 1.2 + SYS.plate.h : SYS.lipTop - 0.45 + p.thick;
    return {
      size: [W, D, h],
      lines: [p.style === 'stack' ? '顶面为小底板，可继续叠放盒子' : '平顶，打印时顶面朝下（自动翻转）'],
      warnings: flatText(p).issues,
    };
  },

  // 盖面字太小 / 放不下（翻盖要带上所在盒子的参数 _host，由项目布局注入；平顶盖的在 info 里）
  textIssues(p) {
    return p.style === 'hinge' ? hingeText(p).issues : [];
  },
};
