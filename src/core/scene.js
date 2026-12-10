// 项目 / 场景：把零件按棋盘坐标摆到底板上，计算位置码
import { SYS, colLetter, printerOf } from './constants.js';
import { MODULES, normalize, formatCode, parseCode } from './index.js';
import { binDims } from './modules/_bin.js';
import { plateDims } from './modules/bp.js';
import { TP } from './modules/tp.js';
import { isSupported } from './font.js';

let _seq = 0;
export const newId = (type) => `${type.toLowerCase()}${Date.now().toString(36).slice(-4)}${(_seq++).toString(36)}`;

// 项目条目：{ id, type, params, at:[col,row], on?: parentId, color?, name?, hidden? }
export function normItem(it) {
  let type = it.type, params = it.params || {};
  if (!type && it.code) ({ type, params } = { ...parseCode(it.code), params: { ...parseCode(it.code).params, ...params } });
  else if (it.code) params = { ...parseCode(it.code).params, ...params };
  const p = normalize(type, params);
  return { id: it.id || newId(type), type, params: p, at: it.at || [0, 0], on: it.on || null, color: it.color || defaultColor(type), name: it.name || '', hidden: !!it.hidden };
}
// 默认色 = 「经典」主题：底板深灰、盒身象牙白、盖子冰蓝（拓竹官方 PLA，见 themes.js）
export const defaultColor = (t) => ({ BP: '#545454', BX: '#FFFFFF', LD: '#A3D8E1', TP: '#FFFFFF', CU: '#FFFFFF' }[t] || '#FFFFFF');

export function footprint(item) {
  const p = item.params;
  if (item.type === 'BP') { const d = plateDims(p); return { gx: d.gx, gy: d.gy, W: d.Wt, D: d.Dt }; }
  return { gx: p.gx, gy: p.gy, W: p.gx * SYS.G - SYS.gap, D: p.gy * SYS.G - SYS.gap };
}

export function rimOf(item) {
  const p = item.params;
  if (item.type === 'TP') return binDims(p.gx, p.gy, TP.plan(p).gz, p.lip).zRim;
  if (item.type === 'BX' || item.type === 'CU') return binDims(p.gx, p.gy, p.gz, p.lip).zRim;
  return 0;
}
export function topOf(item) {
  const p = item.params;
  if (item.type === 'BP') return plateDims(p).h;
  if (item.type === 'LD') return p.style === 'hinge' ? SYS.hinge.T : p.style === 'stack' ? SYS.lipTop + 1.2 + SYS.plate.h : SYS.lipTop + p.thick;
  if (item.type === 'TP') return binDims(p.gx, p.gy, TP.plan(p).gz, p.lip).zTop;
  if (item.type === 'BX' && p.hinge) return binDims(p.gx, p.gy, p.gz, false).zRim + SYS.hinge.T;
  return binDims(p.gx, p.gy, p.gz, p.lip).zTop;
}

/**
 * 计算每个条目的世界坐标（中心 x,y 与底面 z），以及位置码。
 * 世界原点 = 底板网格 A1 格的左前角；x 向右，y 向后，z 向上。
 */
export function layout(project) {
  const items = project.items.map(normItem);
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const plate = items.find((i) => i.type === 'BP');
  const letter = (plate?.params.letter || project.letter || 'A').trim();
  const floorZ = plate ? plateDims(plate.params).fz : 0;
  const pos = {};
  const resolve = (it, depth = 0) => {
    if (pos[it.id]) return pos[it.id];
    if (depth > 8) return (pos[it.id] = { x: 0, y: 0, z: 0 });
    const fp = footprint(it);
    if (it.type === 'BP') {
      return (pos[it.id] = { x: (fp.gx * SYS.G) / 2, y: (fp.gy * SYS.G) / 2, z: 0 });
    }
    const parent = it.on && byId[it.on];
    if (parent) {
      const pp = resolve(parent, depth + 1);
      let z;
      if (parent.type === 'LD') z = pp.z + topOf(parent) - SYS.plate.h + 0.0;
      else if (it.type === 'LD') z = pp.z + rimOf(parent);
      else z = pp.z + rimOf(parent) + (parent.params.seal && parent.params.lip ? 0.25 : -0.35);
      return (pos[it.id] = { x: pp.x, y: pp.y, z });
    }
    const [c, r] = it.at;
    return (pos[it.id] = { x: (c + fp.gx / 2) * SYS.G, y: (r + fp.gy / 2) * SYS.G, z: it.type === 'LD' ? 0 : floorZ });
  };
  items.forEach((i) => resolve(i));
  const addr = (it) => {
    if (it.type === 'BP') return letter;
    const base = it.on && byId[it.on] ? byId[it.on] : it;
    const root = base.on && byId[base.on] ? byId[base.on] : base;
    return `${letter}·${colLetter(root.at[0])}${root.at[1] + 1}${it.on ? (it.type === 'LD' ? '盖' : '↑') : ''}`;
  };
  // 构建参数：翻盖需要知道所在盒子的分格和标签，才能在盖面上对齐刻字；
  // 正面刻「位置码 + 内容」的盒子需要知道自己的位置码和盖面标题
  const bparams = (it) => {
    const host = it.on && byId[it.on];
    if (it.type === 'LD' && it.params.style === 'hinge' && host?.type === 'BX') {
      return { ...it.params, gx: host.params.gx, gy: host.params.gy, _host: host.params };
    }
    if (['BX', 'CU', 'TP'].includes(it.type) && it.params.sideCode && frontMode(it, plate) === 'addr') {
      const lid = items.find((c) => c.on === it.id && c.type === 'LD');
      const short = engravable(addr(it));
      const title = engravable(lid?.params.text || '') || engravable(it.name || '');
      return { ...it.params, _front: title ? `${short} ${title}` : short, _frontShort: short };
    }
    return it.params;
  };
  return items.map((it) => ({ ...it, code: formatCode(it.type, it.params), pos: pos[it.id], address: addr(it), size: footprint(it), top: topOf(it), bparams: bparams(it) }));
}

// 盒子正面刻什么：auto = 底板开了「整套叠放」就刻位置码 + 内容，否则刻栗格码
export const frontMode = (it, plate) => (it.params.front && it.params.front !== 'auto' ? it.params.front : plate?.params.stack ? 'addr' : 'code');
// 只留刻得出来的字（中文、↑ 这些去掉），多个空格并一个
const engravable = (s) => [...String(s || '')].filter((c) => c === ' ' || isSupported(c)).join('').replace(/\s+/g, ' ').trim();

// 占位冲突检测（同层、同一底板上的重叠）
export function overlaps(laid) {
  const ground = laid.filter((i) => i.type !== 'BP' && !i.on && !i.hidden);
  const out = [];
  for (let a = 0; a < ground.length; a++) for (let b = a + 1; b < ground.length; b++) {
    const A = ground[a], B = ground[b];
    const ax0 = A.at[0], ax1 = A.at[0] + A.size.gx, ay0 = A.at[1], ay1 = A.at[1] + A.size.gy;
    const bx0 = B.at[0], bx1 = B.at[0] + B.size.gx, by0 = B.at[1], by1 = B.at[1] + B.size.gy;
    if (ax0 < bx1 && bx0 < ax1 && ay0 < by1 && by0 < ay1) out.push([A.id, B.id]);
  }
  return out;
}

export function firstFree(laid, plate, gx, gy) {
  const W = plate ? plateDims(plate.params).gx : 6, D = plate ? plateDims(plate.params).gy : 4;
  const ground = laid.filter((i) => i.type !== 'BP' && !i.on);
  for (let r = 0; r <= D - gy; r++) for (let c = 0; c <= W - gx; c++) {
    const hit = ground.some((B) => c < B.at[0] + B.size.gx && B.at[0] < c + gx && r < B.at[1] + B.size.gy && B.at[1] < r + gy);
    if (!hit) return [c, r];
  }
  return [W, 0];
}

// 项目级提醒：热床放不下、翻盖与合页盒没配对
export function projectWarnings(laid, project) {
  const pr = printerOf(project);
  const byId = Object.fromEntries(laid.map((i) => [i.id, i]));
  const out = [];
  const plate = laid.find((i) => i.type === 'BP');
  for (const it of laid) {
    if (it.hidden) continue;
    const { W, D } = it.size;
    if (plate && it.type !== 'BP' && !it.on) {
      const pg = plate.size;
      if (it.at[0] < 0 || it.at[1] < 0 || it.at[0] + it.size.gx > pg.gx || it.at[1] + it.size.gy > pg.gy) {
        out.push({ id: it.id, msg: `${it.address} ${it.code} 超出底板（${pg.gx}×${pg.gy}）`, kind: 'outside' });
      }
    }
    if (W > pr.bed - 2 || D > pr.bed - 2) {
      out.push({ id: it.id, msg: `${it.address} ${it.code} 外形 ${Math.round(W)}×${Math.round(D)} mm，放不进 ${pr.name} 热床（${pr.bed} mm）` });
    }
    if (it.type === 'LD' && it.params.style === 'hinge') {
      const h = it.on && byId[it.on];
      if (!h || h.type !== 'BX' || !h.params.hinge) out.push({ id: it.id, msg: `${it.address} 翻盖 LD.H 要盖在合页盒 BX.H 上` });
      else if (h.params.gx !== it.params.gx || h.params.gy !== it.params.gy) out.push({ id: it.id, msg: `${it.address} 翻盖尺寸 ${it.params.gx}×${it.params.gy} 与盒子 ${h.params.gx}×${h.params.gy} 不一致（构建时按盒子）` });
      // 盖面标签字太小 / 放不下（平顶盖的在 info 里报）
      for (const m of MODULES.LD.textIssues(it.bparams || it.params)) out.push({ id: it.id, msg: `${it.address} ${m}`, kind: 'text' });
    }
    if (it.type === 'BX' && it.params.hinge) {
      for (const c of laid) if (c.on === it.id && !(c.type === 'LD' && c.params.style === 'hinge')) {
        out.push({ id: c.id, msg: `${c.address} 合页盒上只能装翻盖 LD.H` });
      }
    }
  }
  // 整套叠放：上一套的底板压在这套的盖子上，各摞顶面要齐平，否则会翘
  if (plate?.params.stack) {
    const tops = stacks(laid).map((s) => Math.max(...s.map((i) => i.pos.z + i.top)));
    if (tops.length && Math.max(...tops) - Math.min(...tops) > 0.5) {
      const hs = [...new Set(tops.map((t) => +t.toFixed(1)))].sort((a, b) => a - b);
      out.push({ id: plate.id, msg: `整套叠放：顶面高低不一（${hs.join(' / ')} mm），上一套的底板压上去会翘，把盒子做成一样高`, kind: 'stack' });
    }
  }
  // 抽屉限高：一摞（底板上的盒子 + 叠在它上面的所有零件）最高点不能超过抽屉内高
  const dh = plate?.params.dh || 0;
  if (dh > 0) {
    for (const s of stacks(laid)) {
      const top = s.reduce((a, i) => (a && a.pos.z + a.top >= i.pos.z + i.top ? a : i), null);
      const h = top.pos.z + top.top;
      if (h > dh + 0.05) out.push({ id: top.id, msg: `${s[0].address} 这一摞高 ${h.toFixed(1)} mm，超过抽屉限高 ${+dh.toFixed(1)} mm`, kind: 'height' });
    }
  }
  return out;
}

// 每一摞：[底板上的那个零件, ...叠在它上面的（含盖子）]
export function stacks(laid) {
  const kids = new Map();
  for (const i of laid) if (i.on) { if (!kids.has(i.on)) kids.set(i.on, []); kids.get(i.on).push(i); }
  return laid.filter((i) => i.type !== 'BP' && !i.on && !i.hidden).map((root) => {
    const out = [root];
    for (let k = 0; k < out.length && k < 64; k++) out.push(...(kids.get(out[k].id) || []).filter((c) => !c.hidden));
    return out;
  });
}

// 摊开：叠在别的盒子（或叠放盖）上的盒子挪到底板右边的空地上，其余不动。
// 返回 { laid, cols, rows }：laid 和 layout() 同构（id、位置码不变，挪过的零件 on 置空、moved = true），
// cols × rows 是底板加旁边空地一共占的格数。摊开只用来看，不改项目。
export function spreadLayout(project, laid = layout(project)) {
  const plate = laid.find((i) => i.type === 'BP');
  const byId = new Map(laid.map((i) => [i.id, i]));
  const ground = laid.filter((i) => i.type !== 'BP' && !i.on && !i.hidden);
  const W = plate ? plate.size.gx : Math.max(1, ...ground.map((i) => i.at[0] + i.size.gx));
  const D = plate ? plate.size.gy : Math.max(1, ...ground.map((i) => i.at[1] + i.size.gy));
  // 要挪的：不是盖子、叠在别的零件上
  const moving = laid.filter((i) => i.on && i.type !== 'LD' && i.type !== 'BP' && byId.has(i.on) && !i.hidden)
    .sort((a, b) => a.address.localeCompare(b.address, 'zh') || a.pos.z - b.pos.z);
  if (!moving.length) return { laid, cols: W, rows: D };
  // 旁边空地：底板右边空一格开始，宽度够放最宽的那个，大致排成方形
  const area = moving.reduce((s, i) => s + i.size.gx * i.size.gy, 0);
  const AW = Math.max(...moving.map((i) => i.size.gx), Math.ceil(Math.sqrt(area)), Math.min(W, 4));
  const x0 = W + 1, taken = [];
  const free = (c, r, gx, gy) => !taken.some(([a, b, w, d]) => c < a + w && a < c + gx && r < b + d && b < r + gy);
  const spot = new Map();
  for (const it of moving) {
    let at = null;
    for (let r = 0; !at && r < 200; r++) for (let c = x0; c <= x0 + AW - it.size.gx; c++) if (free(c, r, it.size.gx, it.size.gy)) { at = [c, r]; break; }
    taken.push([...at, it.size.gx, it.size.gy]);
    spot.set(it.id, at);
  }
  const copy = { ...project, items: project.items.map((i) => (spot.has(i.id) ? { ...i, on: null, at: spot.get(i.id) } : i)) };
  const floorZ = plate ? plateDims(plate.params).fz : 0;
  const moved = new Set(spot.keys());
  const out = layout(copy);
  const byOut = new Map(out.map((i) => [i.id, i]));
  // 挪出去的一摞放在地上（不在底板上，不用垫底板的高度），位置码保持原来的
  const under = (i) => { for (let x = i, k = 0; x && k < 16; x = x.on && byOut.get(x.on), k++) if (moved.has(x.id)) return true; return false; };
  for (const i of out) {
    i.address = byId.get(i.id)?.address ?? i.address;
    if (moved.has(i.id)) i.moved = true;
    if (under(i)) i.pos = { ...i.pos, z: i.pos.z - floorZ };
  }
  const rows = Math.max(D, ...taken.map(([, b, , d]) => b + d));
  return { laid: out, cols: x0 + AW, rows };
}

// 项目文件的写法：顶层字段各占一行，零件 / 物料一条一行（方便 diff，也方便 Claude 直接改）
export function stringifyProject(d) {
  const line = (k, v) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`;
  const list = (k, arr) => `  ${JSON.stringify(k)}: [\n${arr.map((o) => '    ' + JSON.stringify(o)).join(',\n')}\n  ]`;
  const parts = [line('name', d.name || '')];
  if (d.note) parts.push(line('note', d.note));
  if (d.printer) parts.push(line('printer', d.printer));
  for (const [k, v] of Object.entries(d)) if (!['name', 'note', 'printer', 'items', 'materials'].includes(k) && v !== undefined) parts.push(line(k, v));
  parts.push(list('items', d.items || []));
  if (d.materials?.length) parts.push(list('materials', d.materials));
  return `{\n${parts.join(',\n')}\n}\n`;
}
