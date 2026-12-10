// BX 分格盒 —— 元器件 / 小零件主力盒
import { SYS } from '../constants.js';
import { binShell, binDims, split1D, outerSides, pocket, tabWedge, frontCode, finish } from './_bin.js';
import { fitText } from '../font.js';
import { boxHinge, hingeSegs, HG } from './_hinge.js';

export const BX = {
  type: 'BX',
  name: '分格盒',
  en: 'Bin',
  desc: '按格数生成的分格收纳盒，带标签斜台、舀口、堆叠唇；可配盖子密封，或做成翻盖合页盒，适合贴片元件。',
  params: [
    { key: 'gx', label: '宽', short: 'W', unit: '格', type: 'int', min: 1, max: 8, def: 2, group: '尺寸' },
    { key: 'gy', label: '深', short: 'D', unit: '格', type: 'int', min: 1, max: 8, def: 1, group: '尺寸' },
    { key: 'gz', label: '高', short: 'H', unit: '层', type: 'int', min: 2, max: 20, def: 3, group: '尺寸' },
    { key: 'cols', label: '列', short: '↔', unit: '列', type: 'int', min: 1, max: 16, def: 4, group: '分格' },
    { key: 'rows', label: '行', short: '↕', unit: '行', type: 'int', min: 1, max: 16, def: 2, group: '分格' },
    { key: 'labels', label: '分格标签', type: 'labels', def: [], group: '分格' },
    { key: 'tab', label: '标签台', type: 'select', options: [['back', '后'], ['front', '前'], ['none', '无']], def: 'back', group: '标签', when: (p) => !p.hinge },
    { key: 'tabDepth', label: '台深', short: 'T', unit: 'mm', type: 'float', min: 4, max: 16, step: 0.5, def: 7.5, group: '标签', when: (p) => p.tab !== 'none' && !p.hinge },
    { key: 'engrave', label: '标签刻字', type: 'bool', def: true, group: '标签', when: (p) => p.tab !== 'none' && !p.hinge },
    { key: 'sideCode', label: '正面刻字', type: 'bool', def: true, group: '标签' },
    { key: 'front', label: '正面内容', type: 'select', options: [['auto', '自动'], ['addr', '位置码 + 内容'], ['code', '栗格码']], def: 'auto', group: '标签', when: (p) => p.sideCode, hint: '自动：底板开了「整套叠放」就刻位置码和盖面标题（如 B·A1 R 0402，叠起来从正面认），否则刻栗格码' },
    { key: 'scoop', label: '舀口', short: 'S', unit: 'mm', type: 'float', min: 0, max: 20, step: 0.5, def: 6, group: '腔体' },
    { key: 'fillet', label: '底圆角', short: 'F', unit: 'mm', type: 'float', min: 0, max: 4, step: 0.1, def: 1.2, group: '腔体' },
    { key: 'corner', label: '竖圆角', short: 'R', unit: 'mm', type: 'float', min: 0.2, max: 4, step: 0.1, def: 1.2, group: '腔体' },
    { key: 'wall', label: '外壁', short: '┃', unit: 'mm', type: 'float', min: 0.95, max: 3, step: 0.05, def: 1.2, group: '腔体' },
    { key: 'div', label: '隔板', short: '│', unit: 'mm', type: 'float', min: 0.6, max: 3, step: 0.05, def: 0.8, group: '腔体' },
    { key: 'hinge', label: '翻盖合页', type: 'bool', def: false, group: '结构', hint: '后沿做合页，配 LD.H 翻盖；标签刻在盖子上。销子用一截 1.75 耗材' },
    { key: 'lip', label: '堆叠唇', type: 'bool', def: true, group: '结构', when: (p) => !p.hinge },
    { key: 'seal', label: '盖子密封', type: 'bool', def: true, group: '结构', when: (p) => p.lip && !p.hinge, hint: '隔板略高出口沿 0.25mm，配合 LD 盖子把每格独立封住，0402 也不串格' },
    { key: 'magnets', label: '底部磁铁', type: 'bool', def: false, group: '结构', hint: '每格 4 个 6×2mm 磁铁' },
  ],
  flags: { H: ['hinge', true], M: ['magnets', true], N: ['lip', false], P: ['tab', 'none'] },

  layout(p) {
    const { W, D, zRim } = binDims(p.gx, p.gy, p.gz, p.lip);
    const wall = p.wall;
    const inner = { x0: -W / 2 + wall, x1: W / 2 - wall, y0: -D / 2 + wall, y1: D / 2 - wall };
    const xs = split1D(inner.x0, inner.x1, p.cols, p.div);
    const ys = split1D(inner.y0, inner.y1, p.rows, p.div);
    const cells = [];
    // 计数：小键盘顺序 —— 前排左起为 1，向右递增，再向后一排
    ys.forEach(([y0, y1], r) => xs.forEach(([x0, x1], c) => cells.push({ i: cells.length, c, r, x0, x1, y0, y1 })));
    return { W, D, zRim, inner, cells };
  },

  build(M, p, ctx = {}) {
    // 翻盖：不要堆叠唇，隔板顶与口沿齐平（盖板直接压在上面，每格封死）；口沿内侧加 45° 承台
    const s = binShell(M, p.hinge ? { ...p, lip: false, tDiv: 0 } : { ...p });
    if (p.hinge) s.ch = HG.ledge;
    const { zRim } = s.dims;
    const { cells, inner } = this.layout(p);
    const zDiv = zRim + s.tDiv;
    // 翻盖时后沿让给合页，标签改刻在盖子上
    const tab = p.hinge ? 'none' : p.tab; // 翻盖盒：标签刻在盖面上
    const tabSide = tab === 'back' ? 'b' : tab === 'front' ? 'f' : null;
    const scoopSide = tabSide === 'b' ? 'f' : tabSide === 'f' ? 'b' : 'f';
    const textCuts = [];

    for (const cell of cells) {
      const sides = outerSides(cell, { ...inner });
      s.cuts.push(pocket(M, {
        ...cell, z0: inner.z0 ?? SYS.baseH, z1: zDiv,
        rc: p.corner, rf: p.fillet, rs: p.scoop, scoop: p.scoop > 0 ? scoopSide : null,
        ch: s.ch, chSides: sides,
      }));
      if (tabSide) {
        const tw = tabWedge(M, cell, tabSide, zDiv, p.tabDepth, SYS.baseH);
        if (tw) {
          s.addsAfter.push(tw.solid);
          const label = (p.labels || [])[cell.i];
          if (p.engrave && label && String(label).trim()) {
            // 靠外壁处被堆叠唇遮挡的部分不可见，排字时让开
            const sL = sides.l ? s.ch : 0, sR = sides.r ? s.ch : 0;
            const sB = (tabSide === 'b' && sides.b) || (tabSide === 'f' && sides.f) ? s.ch : 0;
            const vis = tw.dt - sB;
            const boxW = cell.x1 - cell.x0 - sL - sR - 1.6;
            const boxD = vis - 1.3;
            const tp = fitText(String(label), boxW, boxD, { maxHeight: 5.5, minHeight: 2.6, minStroke: 0.55 });
            if (tp && tp.polys.length) {
              const cy = tw.yb - tw.k * (sB + vis / 2);
              const cx = (cell.x0 + sL + cell.x1 - sR) / 2;
              textCuts.push(
                M.CrossSection.ofPolygons(tp.polys, 'NonZero').extrude(0.61).translate([cx, cy, zDiv - 0.6]),
              );
            }
          }
        }
      }
    }
    s.cutsAfter.push(...textCuts);
    if (p.hinge) boxHinge(M, s);
    if (p.sideCode) s.cutsAfter.push(frontCode(M, s, p._front || ctx.code || '', p._front ? { height: 4, fallback: p._frontShort } : {}));
    return { model: finish(M, s) };
  },

  info(p) {
    const { W, D, zRim, zTop } = binDims(p.gx, p.gy, p.gz, p.lip && !p.hinge);
    const { cells } = this.layout(p);
    const c = cells[0];
    const lines = [
      `${p.cols * p.rows} 格 · 每格 ${(c.x1 - c.x0).toFixed(1)}×${(c.y1 - c.y0).toFixed(1)} mm`,
      `内腔深 ${(p.gz * SYS.H - SYS.baseH).toFixed(1)} mm`,
    ];
    if (p.hinge) lines.push(`翻盖合页 ${hingeSegs(W).n} 节，配 LD-${p.gx}x${p.gy}.H；销子：1.75 耗材剪 ${Math.round(W)} mm`);
    return {
      size: [W, D, p.hinge ? zRim + HG.T : zTop],
      lines,
      warnings: (c.x1 - c.x0 < 6 || c.y1 - c.y0 < 6) ? ['分格小于 6mm，镊子不好夹取'] : [],
    };
  },
};
