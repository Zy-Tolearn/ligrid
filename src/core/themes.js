// 配色主题：底板 / 盒身 / 盖子按物料种类配色，全部用拓竹官方 PLA 色（见 constants.js PALETTE）。
// 盖子颜色看它盖着的盒子里装的是什么：分格标签 + 登记的物料里最多的那一类（电阻一盒就是电阻色）。
// 纯函数，浏览器和 Node 共用。
import { PALETTE, officialColor } from './constants.js';
import { colorDE } from './export.js';
import { inventory, guessCat, boxTitle } from './materials.js';

// cats 的键和 materials.js 的 CATS 一致；tape = 编带架的盖子；lid = 认不出种类时的盖子
export const THEMES = [
  {
    id: 'classic', name: '经典', note: '象牙白盒身，哑光马卡龙盖',
    plate: '#545454', body: '#FFFFFF', lid: '#A3D8E1', tape: '#61C680',
    cats: { R: '#F7D959', C: '#A3D8E1', L: '#C2E189', LED: '#E8AFCF', D: '#DE4343', Q: '#AE96D4', U: '#9B9EA0', Y: '#F99963', F: '#B15533', J: '#56B7E6', SW: '#61C680', X: '#CBC6B8' },
  },
  {
    id: 'bambu', name: '拓竹', note: '基础款亮色，拓竹绿点题',
    plate: '#000000', body: '#FFFFFF', lid: '#00AE42', tape: '#00AE42',
    cats: { R: '#FEC600', C: '#0086D6', L: '#BECF00', LED: '#F55A74', D: '#C12E1F', Q: '#5E43B7', U: '#8E9089', Y: '#FF6A13', F: '#9D432C', J: '#0056B8', SW: '#00AE42', X: '#A6A9AA' },
  },
  {
    id: 'morandi', name: '莫兰迪', note: '沙漠黄盒身，低饱和大地色盖',
    plate: '#7D6556', body: '#E8DBB7', lid: '#D3B7A7', tape: '#68724D',
    cats: { R: '#AE835B', C: '#5B6579', L: '#68724D', LED: '#D3B7A7', D: '#B15533', Q: '#AE96D4', U: '#9B9EA0', Y: '#F99963', F: '#BB3D43', J: '#757575', SW: '#C2E189', X: '#CBC6B8' },
  },
  {
    id: 'night', name: '夜幕', note: '深灰盒身配炭黑底板，盖子用亮色',
    plate: '#000000', body: '#545454', lid: '#56B7E6', tape: '#61C680',
    cats: { R: '#F7D959', C: '#56B7E6', L: '#C2E189', LED: '#E8AFCF', D: '#DE4343', Q: '#AE96D4', U: '#D1D3D5', Y: '#F99963', F: '#B15533', J: '#0078BF', SW: '#61C680', X: '#CBC6B8' },
  },
  {
    id: 'mono', name: '黑白灰', note: '只用三种料，换料最少',
    plate: '#000000', body: '#FFFFFF', lid: '#757575', tape: '#757575',
    cats: {},
  },
];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || null;

// 一个盒子主要装什么（种类键），认不出返回 null
export function boxCat(box, laid, inv = null) {
  if (!box) return null;
  const list = (inv || inventory([], laid)).filter((m) => m.in === box.id);
  if (list.length) {
    const n = new Map();
    for (const m of list) n.set(m.cat, (n.get(m.cat) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1])[0][0];
  }
  const c = guessCat('', boxTitle(box, laid));
  return c === 'X' ? null : c;
}

// 主题里这个零件该用的颜色（laid 是 layout() 的结果，inv 是 inventory()）
export function themeColor(theme, it, laid, inv = null) {
  const t = typeof theme === 'string' ? themeOf(theme) : theme;
  if (!t || !it) return null;
  if (it.type === 'BP') return t.plate;
  if (it.type !== 'LD') return t.body;
  const host = it.on && laid.find((l) => l.id === it.on);
  if (!host) return t.lid;
  if (host.type === 'TP') return t.tape;
  if (host.type === 'LD') return t.lid;
  const c = boxCat(host, laid, inv);
  return (c && t.cats[c]) || t.lid;
}

// 整套换主题：改 items[].color，返回改了几个。items 是项目里的原始零件（会被修改），laid 是同一套的布局
export function applyTheme(items, laid, materials, theme) {
  const t = typeof theme === 'string' ? themeOf(theme) : theme;
  if (!t) throw new Error(`没有这个配色主题：${theme}（可选 ${THEMES.map((x) => x.id).join(' / ')}）`);
  const inv = inventory(materials || [], laid);
  let n = 0;
  for (const it of items) {
    const l = laid.find((x) => x.id === it.id);
    const c = themeColor(t, l || it, laid, inv);
    if (c && String(it.color || '').toUpperCase() !== c) { it.color = c; n++; }
  }
  return n;
}

// 最接近的官方色（CIELAB 色差）
export function nearestOfficial(hex) {
  const h = String(hex || '').toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(h)) return PALETTE[0];
  return officialColor(h) || PALETTE.map((q) => [q, colorDE(q.hex, h)]).sort((a, b) => a[1] - b[1])[0][0];
}
// 不是官方色的零件，全部换成最接近的官方色；返回改了几个
export function snapToOfficial(items) {
  let n = 0;
  for (const it of items) {
    if (!it.color || officialColor(it.color)) continue;
    it.color = nearestOfficial(it.color).hex;
    n++;
  }
  return n;
}
