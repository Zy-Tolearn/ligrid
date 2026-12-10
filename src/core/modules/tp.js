// TP 编带架 —— 剪断的贴片编带竖插，左侧刻度栏按槽计数
import { SYS } from '../constants.js';
import { binShell, binDims, pocket, frontCode, finish } from './_bin.js';
import { textPolys, strokePolys } from '../font.js';

function slotPlan(p) {
  const depth = p.tape - p.expose;
  const gzMin = Math.max(2, Math.ceil((SYS.baseH + 1.2 + depth) / SYS.H));
  const gz = p.gz > 0 ? Math.max(p.gz, gzMin) : gzMin;
  const { W, D, zRim } = binDims(p.gx, p.gy, gz, p.lip);
  const wall = 1.2;
  const inner = { x0: -W / 2 + wall, x1: W / 2 - wall, y0: -D / 2 + wall, y1: D / 2 - wall };
  const pitch = p.slot + p.div;
  const n = Math.max(1, Math.floor((inner.y1 - inner.y0 - 1.2 + p.div) / pitch));
  const span = n * pitch - p.div;
  const yStart = (inner.y0 + inner.y1) / 2 - span / 2;
  const lastNum = p.start + n - 1;
  const digits = String(Math.max(lastNum, p.start)).length;
  const railW = p.rail ? 4.6 + digits * 2.15 : 0;
  const slots = Array.from({ length: n }, (_, i) => ({
    i, num: p.start + i,
    x0: inner.x0 + railW + (p.rail ? 0.4 : 0), x1: inner.x1,
    y0: yStart + i * pitch, y1: yStart + i * pitch + p.slot,
  }));
  return { gz, W, D, zRim, inner, slots, depth, railW };
}

export const TP = {
  type: 'TP',
  name: '编带架',
  en: 'Tape Rack',
  desc: '剪断的贴片编带竖着插进窄槽，露出上沿方便抽取；左侧刻度栏每槽一刻、逢 5 标数字。',
  params: [
    { key: 'gx', label: '宽', short: 'W', unit: '格', type: 'int', min: 1, max: 8, def: 2, group: '尺寸' },
    { key: 'gy', label: '深', short: 'D', unit: '格', type: 'int', min: 1, max: 8, def: 2, group: '尺寸' },
    { key: 'gz', label: '高', short: 'H', unit: '层', type: 'int', min: 0, max: 12, def: 0, group: '尺寸', hint: '0 = 按编带宽度自动取最低' },
    { key: 'tape', label: '编带宽', type: 'select', options: [[8, '8'], [12, '12'], [16, '16'], [24, '24']], def: 8, group: '编带', num: true },
    { key: 'slot', label: '槽宽', short: '⊔', unit: 'mm', type: 'float', min: 1.2, max: 6, step: 0.1, def: 2.2, group: '编带' },
    { key: 'div', label: '隔片', short: '│', unit: 'mm', type: 'float', min: 0.6, max: 2, step: 0.05, def: 0.9, group: '编带' },
    { key: 'expose', label: '露出', short: '↑', unit: 'mm', type: 'float', min: 0, max: 8, step: 0.5, def: 3, group: '编带', hint: '编带高出口沿的量，方便捏取' },
    { key: 'rail', label: '刻度栏', type: 'bool', def: true, group: '计数' },
    { key: 'start', label: '起始编号', short: '#', type: 'int', min: 0, max: 999, def: 1, group: '计数', when: (p) => p.rail, hint: '多个编带架连续编号时改这里' },
    { key: 'sideCode', label: '正面刻字', type: 'bool', def: true, group: '计数' },
    { key: 'front', label: '正面内容', type: 'select', options: [['auto', '自动'], ['addr', '位置码 + 内容'], ['code', '栗格码']], def: 'auto', group: '计数', when: (p) => p.sideCode, hint: '自动：底板开了「整套叠放」就刻位置码和盖面标题（如 B·A1 R 0402，叠起来从正面认），否则刻栗格码' },
    { key: 'lip', label: '堆叠唇', type: 'bool', def: false, group: '结构' },
    { key: 'magnets', label: '底部磁铁', type: 'bool', def: false, group: '结构' },
  ],
  flags: { M: ['magnets', true], L: ['lip', true] },

  plan: slotPlan,

  build(M, p, ctx = {}) {
    const plan = slotPlan(p);
    const s = binShell(M, { gx: p.gx, gy: p.gy, gz: plan.gz, lip: p.lip, magnets: p.magnets, solidFill: true, tDiv: 0 });
    const { zRim } = s.dims;
    // 外壁柱体本身是实心的：直接从口沿往下切槽
    const fillTop = zRim;
    const z0 = fillTop - plan.depth;
    for (const sl of plan.slots) {
      s.cuts.push(pocket(M, { x0: sl.x0, x1: sl.x1, y0: sl.y0, y1: sl.y1, z0, z1: fillTop + 0.02, rc: Math.min(p.slot / 2 - 0.02, 1.2), rf: 0 }));
    }
    // 刻度
    if (p.rail) {
      const strokes = [];
      const xR = plan.inner.x0 + plan.railW;
      const nums = [];
      for (const sl of plan.slots) {
        const yc = (sl.y0 + sl.y1) / 2;
        const major = sl.num % 5 === 0;
        strokes.push([[xR - (major ? 3.0 : 1.5), yc], [xR - 0.2, yc]]);
        if (major || sl.i === 0) nums.push([sl.num, yc]);
      }
      const polys = strokePolys(strokes, 0.28);
      for (const [num, yc] of nums) {
        const tp = textPolys(String(num), { height: 2.6, stroke: 0.5, align: 'right' });
        for (const poly of tp.polys) polys.push(poly.map(([x, y]) => [x + xR - 3.6, y + yc]));
      }
      if (polys.length) {
        s.cutsAfter.push(M.CrossSection.ofPolygons(polys, 'NonZero').extrude(0.51).translate([0, 0, fillTop - 0.5]));
      }
    }
    if (p.sideCode) s.cutsAfter.push(frontCode(M, s, p._front || ctx.code || '', p._front ? { height: 4, fallback: p._frontShort } : {}));
    return { model: finish(M, s) };
  },

  info(p) {
    const plan = slotPlan(p);
    const { W, D, zTop } = binDims(p.gx, p.gy, plan.gz, p.lip);
    return {
      size: [W, D, zTop],
      lines: [
        `${plan.slots.length} 槽 · 编号 ${p.start}–${p.start + plan.slots.length - 1}`,
        `槽长 ${(plan.slots[0].x1 - plan.slots[0].x0).toFixed(1)} mm · 槽深 ${plan.depth.toFixed(1)} mm · 高 ${plan.gz} 层`,
      ],
      warnings: p.gz > 0 && p.gz < plan.gz ? [`高度不足，已自动提到 ${plan.gz} 层`] : [],
    };
  },
};
