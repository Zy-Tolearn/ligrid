// CU 定制盒 —— 实心盒体 + 任意凹槽。用于"拍照 → 量尺寸 → 出模型"
import { SYS } from '../constants.js';
import { binShell, binDims, pocket, frontCode, finish } from './_bin.js';
import { fitText } from '../font.js';

export const CU = {
  type: 'CU',
  name: '定制盒',
  en: 'Custom',
  desc: '实心盒体上按物体形状挖槽：矩形、圆形、长圆槽、指槽。适合工具、模块、特定器件。',
  params: [
    { key: 'gx', label: '宽', short: 'W', unit: '格', type: 'int', min: 1, max: 8, def: 2, group: '尺寸' },
    { key: 'gy', label: '深', short: 'D', unit: '格', type: 'int', min: 1, max: 8, def: 1, group: '尺寸' },
    { key: 'gz', label: '高', short: 'H', unit: '层', type: 'int', min: 2, max: 20, def: 3, group: '尺寸' },
    { key: 'pockets', label: '凹槽', type: 'pockets', def: [
      { shape: 'rect', x: -18, y: 0, w: 30, d: 22, depth: 10, r: 2, label: '' },
      { shape: 'circle', x: 22, y: 0, w: 20, depth: 8 },
    ], group: '凹槽', hint: 'x/y 为凹槽中心相对盒中心的偏移（mm），右、后为正' },
    { key: 'sideCode', label: '正面刻字', type: 'bool', def: true, group: '标签' },
    { key: 'front', label: '正面内容', type: 'select', options: [['auto', '自动'], ['addr', '位置码 + 内容'], ['code', '栗格码']], def: 'auto', group: '标签', when: (p) => p.sideCode, hint: '自动：底板开了「整套叠放」就刻位置码和盖面标题（如 B·A1 R 0402，叠起来从正面认），否则刻栗格码' },
    { key: 'lip', label: '堆叠唇', type: 'bool', def: true, group: '结构' },
    { key: 'magnets', label: '底部磁铁', type: 'bool', def: false, group: '结构' },
  ],
  flags: { M: ['magnets', true], N: ['lip', false] },

  build(M, p, ctx = {}) {
    const s = binShell(M, { gx: p.gx, gy: p.gy, gz: p.gz, lip: p.lip, magnets: p.magnets, solidFill: true, tDiv: 0 });
    const { zRim, W, D } = s.dims;
    const zMin = SYS.baseH - 1.0;
    for (const k of p.pockets || []) {
      const depth = Math.max(0.6, Math.min(+k.depth || 5, zRim - zMin));
      const z0 = zRim - depth;
      const x = +k.x || 0, y = +k.y || 0;
      if (k.shape === 'circle' || k.shape === 'finger') {
        const r = Math.max(0.5, (+k.w || 10) / 2);
        const seg = Math.max(24, Math.min(96, Math.round(r * 6)));
        let c = M.Manifold.cylinder(depth + 0.03, r, r, seg).translate([x, y, z0]);
        if (k.shape === 'finger') {
          // 指槽：底部球面，方便手指伸入
          const sph = M.Manifold.sphere(r, seg).scale([1, 1, Math.min(1, depth / r)]).translate([x, y, zRim]);
          c = sph;
        }
        s.cuts.push(c);
      } else {
        const w = Math.max(1, +k.w || 10), d = Math.max(1, +k.d || 10);
        const rc = k.shape === 'slot' ? Math.min(w, d) / 2 - 0.01 : Math.max(0.2, +k.r || 1);
        s.cuts.push(pocket(M, { x0: x - w / 2, x1: x + w / 2, y0: y - d / 2, y1: y + d / 2, z0, z1: zRim + 0.02, rc, rf: Math.min(k.fillet ?? 0.8, depth * 0.4) }));
      }
      if (k.label && String(k.label).trim()) {
        // 标签刻在凹槽前沿外侧
        const d = k.shape === 'circle' || k.shape === 'finger' ? +k.w : +k.d;
        const tp = fitText(String(k.label), Math.max(8, (+k.w || 10)), 4.5, { maxHeight: 3.6, minHeight: 2.4, minStroke: 0.5 });
        const ty = y - d / 2 - 3.2;
        if (tp && ty > -D / 2 + 3) s.cutsAfter.push(M.CrossSection.ofPolygons(tp.polys, 'NonZero').extrude(0.51).translate([x, ty, zRim - 0.5]));
      }
    }
    if (p.sideCode) s.cutsAfter.push(frontCode(M, s, p._front || ctx.code || '', p._front ? { height: 4, fallback: p._frontShort } : {}));
    return { model: finish(M, s) };
  },

  info(p) {
    const { W, D, zTop, zRim } = binDims(p.gx, p.gy, p.gz, p.lip);
    const warnings = [];
    for (const [i, k] of (p.pockets || []).entries()) {
      const hw = (k.shape === 'circle' || k.shape === 'finger' ? +k.w : +k.w) / 2;
      const hd = (k.shape === 'circle' || k.shape === 'finger' ? +k.w : +k.d) / 2;
      if (Math.abs(+k.x) + hw > W / 2 - 1.2 || Math.abs(+k.y) + hd > D / 2 - 1.2) warnings.push(`凹槽 ${i + 1} 超出盒内壁`);
      if (+k.depth > zRim - SYS.baseH + 1) warnings.push(`凹槽 ${i + 1} 太深，已限制到 ${(zRim - SYS.baseH + 1).toFixed(1)}mm`);
    }
    return { size: [W, D, zTop], lines: [`${(p.pockets || []).length} 个凹槽 · 可挖深度 ≤ ${(zRim - SYS.baseH + 1).toFixed(1)} mm`], warnings };
  },
};
