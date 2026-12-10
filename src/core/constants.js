// 栗格 LiGrid — 系统常量
// 底层几何严格沿用 Gridfinity 规范（https://gridfinity.xyz/specification/），
// 以保证与社区底板 / 盒子互通。所有数值单位均为 mm。

export const SYS = {
  name: '栗格',
  en: 'LiGrid',
  version: '1.0',

  // ── 计数单位 ──────────────────────────────
  G: 42,        // 1 格：水平网格节距
  H: 7,         // 1 层：高度单位

  // ── 盒体 ─────────────────────────────────
  gap: 0.5,     // 盒外形 = n×42 − 0.5
  rOut: 3.75,   // 盒外圆角
  baseH: 7,     // 底座高度（脚 4.75 + 连接层 2.25），盒内底面 z=7
  footH: 4.75,
  // 盒脚轮廓：[相对 41.5 外形的内缩量, z]
  foot: [[2.95, 0], [2.15, 0.8], [2.15, 2.6], [0, 4.75]],

  // ── 堆叠唇（相对盒外形的内缩量，t 以口沿 z=7×层 为 0）──
  lipTip: 2.6,          // 唇尖内缩
  lipTop: 4.0,          // 唇顶高度（规范 4.4，顶部截平 0.4mm 防尖角）
  lipSupport: 1.2,      // 唇尖下方竖直支撑段

  // ── 底板 ─────────────────────────────────
  plate: {
    h: 5,
    rOut: 4,
    // 插座轮廓：[相对 42 节距的内缩量, z]（自下而上）
    socket: [[2.85, 0.35], [2.15, 1.05], [2.15, 2.85], [0, 5]],
  },

  // ── 磁铁（6×2mm 圆片磁铁）────────────────
  magnet: { d: 6.5, h: 2.4, off: 13 },

  // ── 打印机 ───────────────────────────────
  bed: 256,     // 默认热床（项目里写 printer 可改，见 PRINTERS）

  // ── 翻盖合页（BX.H 盒 + LD.H 盖）──────────
  // 合页整体在 42 网格占位之内；销子用一截 1.75 耗材
  hinge: {
    T: 2,          // 盖板厚：盖子平放在口沿上，顶面 = 口沿 + 2
    R: 2.6,        // 合页节圆半径（节顶与盖顶齐平）
    stop: 1.4,     // 后挡墙厚：盖子掀到约 103° 时靠在上面
    gap: 0.7,      // 合页节与后挡墙的间隙，决定掀开角度
    cr: 0.3,       // 节与槽的径向间隙
    cx: 0.4,       // 节与节的轴向间隙
    pin: 1.75,     // 销子：1.75 耗材
    holeBox: 1.95, // 盒上节孔（略紧，销子不掉）
    holeLid: 2.2,  // 盖上节孔（转动）
    ledge: 1.4,    // 口沿内侧 45° 承台：盖子压在上面，前沿留出指甲槽
    seg: 9,        // 盖子节长
  },
};

// 打印机热床（项目文件 "printer" 字段）
// 尺寸取自 Bambu Studio 机型配置（printable_area / bed_exclude_area）。
// bed = 短边，方便算"底板最大几格"；exclude = 热床左前角禁放区 [w, d]（P1 / X1 的切料口）
// models = Bambu Studio 机型名（去掉 "Bambu Lab" 和喷嘴），用来认出用户在 Bambu 里选的打印机
const BED = (id, name, w, d, more = {}) => ({ id, name, bedW: w, bedD: d, bed: Math.min(w, d), models: [name], ...more });
export const PRINTERS = [
  BED('A1mini', 'A1 mini', 180, 180),
  BED('A1', 'A1', 256, 256),
  BED('P1S', 'P1S', 256, 256, { exclude: [18, 28], also: 'P1P', models: ['P1S', 'P1P'] }),
  BED('X1C', 'X1C', 256, 256, { exclude: [18, 28], also: 'X1 / X1E', models: ['X1 Carbon', 'X1E', 'X1'] }),
  BED('P2S', 'P2S', 256, 256),
  BED('X2D', 'X2D', 256, 256),
  BED('A2L', 'A2L', 330, 320),
  BED('H2S', 'H2S', 340, 320),
  BED('H2D', 'H2D', 325, 320, { also: 'H2D Pro', models: ['H2D Pro', 'H2D'], note: '按单喷头可达区 325 mm' }),
  BED('H2C', 'H2C', 325, 320, { note: '按单喷头可达区 325 mm' }),
];
export const printerOf = (project) => PRINTERS.find((p) => p.id === project?.printer) || PRINTERS[1];
// Bambu Studio 机型名（"Bambu Lab A1 mini 0.4 nozzle"）→ PRINTERS 项
export const printerFromBambu = (machine = '') => {
  const m = String(machine).replace(/^Bambu Lab\s+/i, '').replace(/\s+\d(\.\d+)?\s*nozzle.*$/i, '').trim();
  const all = PRINTERS.flatMap((p) => p.models.map((k) => [k, p])).sort((a, b) => b[0].length - a[0].length);
  return all.find(([k]) => m === k || m.startsWith(k + ' '))?.[1] || null;
};

// 层 → 外形高度（不含堆叠唇）
export const heightOf = (gz) => gz * SYS.H;
// 格 → 盒外形尺寸
export const binSize = (n) => n * SYS.G - SYS.gap;

// 棋盘坐标：列 A,B,C… 自左向右，行 1,2,3… 自前向后
export function colLetter(i) {
  let s = '';
  i = Math.floor(i);
  do { s = String.fromCharCode(65 + (i % 26)) + s; i = Math.floor(i / 26) - 1; } while (i >= 0);
  return s;
}
export const address = (col, row) => `${colLetter(col)}${row + 1}`;

// 耗材色：拓竹官方 PLA 哑光（Matte 11xxx）和基础（Basic 10xxx）单色，色值取自 Bambu Studio 的 filaments_color_codes.json。
// hex 和 AMS 读到的颜色一致，打印页按它匹配耗材槽。玉石白 / 象牙白都是 #FFFFFF，黑色 / 炭黑都是 #000000，按色值查名字时取先列出的哑光款。
const M = 'PLA Matte', B = 'PLA Basic';
export const PALETTE = [
  { name: '象牙白', en: 'Ivory White', hex: '#FFFFFF', line: M, code: 11100 },
  { name: '骨白', en: 'Bone White', hex: '#CBC6B8', line: M, code: 11103 },
  { name: '沙漠黄', en: 'Desert Tan', hex: '#E8DBB7', line: M, code: 11401 },
  { name: '拿铁褐', en: 'Latte Brown', hex: '#D3B7A7', line: M, code: 11800 },
  { name: '岩石灰', en: 'Ash Gray', hex: '#9B9EA0', line: M, code: 11102 },
  { name: '枪灰色', en: 'Nardo Gray', hex: '#757575', line: M, code: 11104 },
  { name: '炭黑', en: 'Charcoal', hex: '#000000', line: M, code: 11101 },
  { name: '柠檬黄', en: 'Lemon Yellow', hex: '#F7D959', line: M, code: 11400 },
  { name: '橘橙', en: 'Mandarin Orange', hex: '#F99963', line: M, code: 11300 },
  { name: '猩红', en: 'Scarlet Red', hex: '#DE4343', line: M, code: 11200 },
  { name: '暗夜红', en: 'Dark Red', hex: '#BB3D43', line: M, code: 11202 },
  { name: '砖红色', en: 'Terracotta', hex: '#B15533', line: M, code: 11203 },
  { name: '樱花粉', en: 'Sakura Pink', hex: '#E8AFCF', line: M, code: 11201 },
  { name: '莓果紫', en: 'Plum', hex: '#950051', line: M, code: 11204 },
  { name: '丁香紫', en: 'Lilac Purple', hex: '#AE96D4', line: M, code: 11700 },
  { name: '冰蓝', en: 'Ice Blue', hex: '#A3D8E1', line: M, code: 11601 },
  { name: '天蓝色', en: 'Sky Blue', hex: '#56B7E6', line: M, code: 11603 },
  { name: '海蓝', en: 'Marine Blue', hex: '#0078BF', line: M, code: 11600 },
  { name: '暗夜蓝', en: 'Dark Blue', hex: '#042F56', line: M, code: 11602 },
  { name: '果绿色', en: 'Apple Green', hex: '#C2E189', line: M, code: 11502 },
  { name: '草绿', en: 'Grass Green', hex: '#61C680', line: M, code: 11500 },
  { name: '暗夜绿', en: 'Dark Green', hex: '#68724D', line: M, code: 11501 },
  { name: '沙棕色', en: 'Caramel', hex: '#AE835B', line: M, code: 11803 },
  { name: '暗夜棕', en: 'Dark Brown', hex: '#7D6556', line: M, code: 11801 },
  { name: '深棕色', en: 'Dark Chocolate', hex: '#4D3324', line: M, code: 11802 },
  { name: '玉石白', en: 'Jade White', hex: '#FFFFFF', line: B, code: 10100 },
  { name: '杏色', en: 'Beige', hex: '#F7E6DE', line: B, code: 10201 },
  { name: '浅灰', en: 'Light Gray', hex: '#D1D3D5', line: B, code: 10104 },
  { name: '银色', en: 'Silver', hex: '#A6A9AA', line: B, code: 10102 },
  { name: '灰色', en: 'Gray', hex: '#8E9089', line: B, code: 10103 },
  { name: '深灰', en: 'Dark Gray', hex: '#545454', line: B, code: 10105 },
  { name: '黑色', en: 'Black', hex: '#000000', line: B, code: 10101 },
  { name: '黄色', en: 'Yellow', hex: '#F4EE2A', line: B, code: 10400 },
  { name: '暖黄色', en: 'Sunflower Yellow', hex: '#FEC600', line: B, code: 10402 },
  { name: '金色', en: 'Gold', hex: '#E4BD68', line: B, code: 10401 },
  { name: '南瓜橙', en: 'Pumpkin Orange', hex: '#FF9016', line: B, code: 10301 },
  { name: '橙色', en: 'Orange', hex: '#FF6A13', line: B, code: 10300 },
  { name: '红色', en: 'Red', hex: '#C12E1F', line: B, code: 10200 },
  { name: '胭脂红', en: 'Maroon Red', hex: '#9D2235', line: B, code: 10205 },
  { name: '粉色', en: 'Pink', hex: '#F55A74', line: B, code: 10203 },
  { name: '桃红色', en: 'Hot Pink', hex: '#F5547C', line: B, code: 10204 },
  { name: '品红', en: 'Magenta', hex: '#EC008C', line: B, code: 10202 },
  { name: '紫色', en: 'Purple', hex: '#5E43B7', line: B, code: 10700 },
  { name: '绀紫色', en: 'Indigo Purple', hex: '#482960', line: B, code: 10701 },
  { name: '蓝灰', en: 'Blue Gray', hex: '#5B6579', line: B, code: 10602 },
  { name: '蓝色', en: 'Blue', hex: '#0A2989', line: B, code: 10601 },
  { name: '钴蓝色', en: 'Cobalt Blue', hex: '#0056B8', line: B, code: 10604 },
  { name: '青色', en: 'Cyan', hex: '#0086D6', line: B, code: 10603 },
  { name: '松石绿', en: 'Turquoise', hex: '#00B1B7', line: B, code: 10605 },
  { name: '拓竹绿', en: 'Bambu Green', hex: '#00AE42', line: B, code: 10501 },
  { name: '圣诞绿', en: 'Mistletoe Green', hex: '#3F8E43', line: B, code: 10502 },
  { name: '苹果绿', en: 'Bright Green', hex: '#BECF00', line: B, code: 10503 },
  { name: '青铜', en: 'Bronze', hex: '#847D48', line: B, code: 10801 },
  { name: '棕色', en: 'Brown', hex: '#9D432C', line: B, code: 10800 },
  { name: '可可棕', en: 'Cocoa Brown', hex: '#6F5034', line: B, code: 10802 },
];
// 色值 → 官方色（同色值取第一个）；不是官方色返回 null
export const officialColor = (hex) => PALETTE.find((q) => q.hex === String(hex || '').toUpperCase()) || null;
export const colorName = (hex) => officialColor(hex)?.name || String(hex || '').toUpperCase();
