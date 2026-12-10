// 导出：二进制 STL / 3MF（零依赖，浏览器与 Node 通用）
import { PALETTE } from './constants.js';

export function toSTL(positions, indices, name = 'ligrid') {
  const nt = indices.length / 3;
  const buf = new ArrayBuffer(84 + nt * 50);
  const dv = new DataView(buf);
  const head = `LiGrid ${name}`.slice(0, 79);
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 0x7f);
  dv.setUint32(80, nt, true);
  let o = 84;
  for (let t = 0; t < nt; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
    o += 12;
    for (const v of [a, b, c]) {
      dv.setFloat32(o, positions[v], true); dv.setFloat32(o + 4, positions[v + 1], true); dv.setFloat32(o + 8, positions[v + 2], true);
      o += 12;
    }
    dv.setUint16(o, 0, true); o += 2;
  }
  return new Uint8Array(buf);
}

// objects: [{ name, positions, indices, color?: '#RRGGBB', offset?: [x,y,z] }]
export function to3MF(objects, meta = {}) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const colors = [...new Set(objects.map((o) => (o.color || '#FFFFFF').toUpperCase()))];
  let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n`;
  xml += ` <metadata name="Title">${esc(meta.title || '栗格 LiGrid')}</metadata>\n <metadata name="Application">LiGrid 栗格参数化收纳</metadata>\n`;
  xml += ` <resources>\n  <basematerials id="1">\n`;
  for (const c of colors) {
    const nm = PALETTE.find((q) => q.hex.toUpperCase() === c)?.name || c;
    xml += `   <base name="${esc(nm)}" displaycolor="${c}FF" />\n`;
  }
  xml += `  </basematerials>\n`;
  const parts = [];
  objects.forEach((o, k) => {
    const id = k + 2;
    const pi = colors.indexOf((o.color || '#FFFFFF').toUpperCase());
    const P = o.positions, I = o.indices;
    const vs = [];
    for (let i = 0; i < P.length; i += 3) vs.push(`<vertex x="${r4(P[i])}" y="${r4(P[i + 1])}" z="${r4(P[i + 2])}"/>`);
    const ts = [];
    for (let i = 0; i < I.length; i += 3) ts.push(`<triangle v1="${I[i]}" v2="${I[i + 1]}" v3="${I[i + 2]}"/>`);
    parts.push(`  <object id="${id}" name="${esc(o.name || 'part' + k)}" type="model" pid="1" pindex="${pi}">\n   <mesh>\n    <vertices>${vs.join('')}</vertices>\n    <triangles>${ts.join('')}</triangles>\n   </mesh>\n  </object>\n`);
  });
  xml += parts.join('');
  xml += ` </resources>\n <build>\n`;
  objects.forEach((o, k) => {
    const [x, y, z] = o.offset || [0, 0, 0];
    xml += `  <item objectid="${k + 2}" transform="1 0 0 0 1 0 0 0 1 ${r4(x)} ${r4(y)} ${r4(z)}" />\n`;
  });
  xml += ` </build>\n</model>\n`;
  const ct = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipStore([
    ['[Content_Types].xml', ct],
    ['_rels/.rels', rels],
    ['3D/3dmodel.model', xml],
  ]);
}
const r4 = (v) => Math.round(v * 1e4) / 1e4;

// ── Bambu Studio 3MF（每盘一个文件）────────────────────────
// 结构照 Bambu Studio 自己存的项目：3D/Objects/object_N.model + Metadata/model_settings.config。
// 故意不带 project_settings.config：Bambu 会把缺的参数补成出厂默认值，把用户的打印机 / 工艺改乱。
// 没有它时 Bambu 只读几何和每个零件的耗材槽（extruder），沿用用户当前的打印机、耗材、工艺——
// 但多盘信息也会被忽略，所以按盘拆成单独文件（splitPlates），每个文件打开就是一盘、一次打印。
// objects 先经过 arrange()（带 .plate / .offset），再经过 assignSlots()（带 .slot）。
// meta.app = Bambu Studio 版本号（"02.07.01.62"），用用户装的版本可以避免"文件版本较新"提示。
export function toBambu3MF(objects, meta = {}) {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const NS = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const uuid = (n, tail) => `${(n >>> 0).toString(16).padStart(8, '0')}-${tail}`;
  const day = new Date().toISOString().slice(0, 10);
  const files = [];
  const rels = [], comps = [], items = [], cfg = [];
  objects.forEach((o, k) => {
    const sub = 2 * k + 1, top = 2 * k + 2, file = `3D/Objects/object_${k + 1}.model`;
    const P = o.positions, I = o.indices;
    const vs = [], ts = [];
    for (let i = 0; i < P.length; i += 3) vs.push(`<vertex x="${r4(P[i])}" y="${r4(P[i + 1])}" z="${r4(P[i + 2])}"/>`);
    for (let i = 0; i < I.length; i += 3) ts.push(`<triangle v1="${I[i]}" v2="${I[i + 1]}" v3="${I[i + 2]}"/>`);
    files.push([file, `${HEAD}<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <resources>\n  <object id="${sub}" p:UUID="${uuid((k + 1) << 16, '81cb-4c03-9d28-80fed5dfa1dc')}" type="model">\n   <mesh>\n    <vertices>${vs.join('')}</vertices>\n    <triangles>${ts.join('')}</triangles>\n   </mesh>\n  </object>\n </resources>\n <build/>\n</model>\n`]);
    rels.push(` <Relationship Target="/${file}" Id="rel-${k + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>`);
    comps.push(`  <object id="${top}" p:UUID="${uuid(k + 1, '61cb-4c03-9d28-80fed5dfa1dc')}" type="model">\n   <components>\n    <component p:path="/${file}" objectid="${sub}" p:UUID="${uuid((k + 1) << 16, 'b206-40ff-9872-83e8017abed1')}" transform="1 0 0 0 1 0 0 0 1 0 0 0"/>\n   </components>\n  </object>`);
    const [x, y, z] = o.offset || [0, 0, 0];
    items.push(`  <item objectid="${top}" p:UUID="${uuid(top, 'b1ec-4553-aec9-835e5b724bb4')}" transform="1 0 0 0 1 0 0 0 1 ${r4(x)} ${r4(y)} ${r4(z)}" printable="1"/>`);
    const nm = esc(o.name || 'part' + k);
    cfg.push(`  <object id="${top}">\n    <metadata key="name" value="${nm}"/>\n    <metadata key="extruder" value="${o.slot || 1}"/>\n    <part id="${sub}" subtype="normal_part">\n      <metadata key="name" value="${nm}"/>\n      <metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>\n    </part>\n  </object>`);
  });
  const nPlates = objects.plates || 1;
  const plates = [];
  for (let p = 0; p < nPlates; p++) {
    const inst = [];
    objects.forEach((o, k) => {
      if ((o.plate || 0) !== p) return;
      inst.push(`    <model_instance>\n      <metadata key="object_id" value="${2 * k + 2}"/>\n      <metadata key="instance_id" value="0"/>\n      <metadata key="identify_id" value="${1000 + k}"/>\n    </model_instance>`);
    });
    const label = meta.plateNames?.[p] || '';
    plates.push(`  <plate>\n    <metadata key="plater_id" value="${p + 1}"/>\n    <metadata key="plater_name" value="${esc(label)}"/>\n    <metadata key="locked" value="false"/>\n${inst.join('\n')}\n  </plate>`);
  }
  const main = `${HEAD}<model unit="millimeter" xml:lang="en-US" ${NS}>\n <metadata name="Application">BambuStudio-${meta.app || '01.09.00.00'}</metadata>\n <metadata name="BambuStudio:3mfVersion">1</metadata>\n <metadata name="Title">${esc(meta.title || '栗格 LiGrid')}</metadata>\n <metadata name="Designer">LiGrid 栗格</metadata>\n <metadata name="CreationDate">${day}</metadata>\n <metadata name="ModificationDate">${day}</metadata>\n <resources>\n${comps.join('\n')}\n </resources>\n <build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369">\n${items.join('\n')}\n </build>\n</model>\n`;
  const ct = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>\n <Default Extension="png" ContentType="image/png"/>\n <Default Extension="gcode" ContentType="text/x.gcode"/>\n</Types>\n`;
  const relsTop = `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>\n</Relationships>\n`;
  const relsModel = `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n${rels.join('\n')}\n</Relationships>\n`;
  const settings = `${HEAD}<config>\n${cfg.join('\n')}\n${plates.join('\n')}\n  <assemble>\n  </assemble>\n</config>\n`;
  return zipStore([
    ['[Content_Types].xml', ct],
    ['_rels/.rels', relsTop],
    ['3D/3dmodel.model', main],
    ['3D/_rels/3dmodel.model.rels', relsModel],
    ...files,
    ['Metadata/model_settings.config', settings],
  ]);
}

// 按盘拆开：每盘的零件平移回第 1 盘位置，返回 [[obj…], …]（数组带 .plates = 1，可直接交给 toBambu3MF）
export function splitPlates(arranged) {
  const out = [];
  for (let k = 0; k < (arranged.plates || 1); k++) {
    const [px, py] = arranged.plateOrigin ? arranged.plateOrigin(k) : [0, 0];
    const list = arranged.filter((o) => (o.plate || 0) === k).map((o) => ({ ...o, plate: 0, offset: [o.offset[0] - px, o.offset[1] - py, o.offset[2] || 0] }));
    list.plates = 1;
    list.index = k;
    list.colors = arranged.plateColors?.[k] || [];
    list.slots = arranged.plateSlots?.[k] || [];
    out.push(list);
  }
  return out;
}

// 给每盘的颜色分配耗材槽（1 起）。
// have = 用户 Bambu Studio 里当前装的耗材颜色（可选）。规则（按优先级）：
//   1. 装着的耗材和需要的颜色「够接近」（matchDE 以内）就直接用那个槽 —— 已装
//   2. 其余颜色放进这盘没用到的槽，同一颜色在各盘尽量用同一个槽 —— 开打前换料
//   3. 都满足时选色差总和最小的
// 每个颜色记录 { color, slot, have（槽里现在的颜色）, match（是否够接近） }
export const MATCH_DE = 18;
export function assignSlots(arranged, have = null, slots = 4) {
  const hv = (have || []).map((c) => String(c).toUpperCase()).filter((c) => /^#[0-9A-F]{6}$/.test(c)).slice(0, 16);
  const nSlots = Math.max(slots, hv.length);
  const pref = new Map();
  const result = [];
  for (const cols of arranged.plateColors || [[]]) {
    let best = null, bestCost = Infinity;
    const cur = [], used = new Set();
    const cost1 = (c, j) => {
      const d = hv[j] ? colorDE(c, hv[j]) : Infinity;
      if (d <= MATCH_DE) return d;                       // 已装
      return 1000 + (pref.get(c) === j + 1 ? 0 : 40);    // 要换料：尽量沿用上一盘的槽
    };
    const rec = (i, cost) => {
      if (cost >= bestCost) return;
      if (i === cols.length) { bestCost = cost; best = [...cur]; return; }
      for (let j = 0; j < nSlots; j++) if (!used.has(j)) {
        used.add(j); cur.push(j); rec(i + 1, cost + cost1(cols[i], j)); cur.pop(); used.delete(j);
      }
    };
    rec(0, 0);
    const m = new Map();
    cols.forEach((c, i) => {
      const slot = (best ? best[i] : i) + 1;
      const h = hv[slot - 1] || null;
      m.set(c, { color: c, slot, have: h, match: !!h && colorDE(c, h) <= MATCH_DE });
      if (!pref.has(c)) pref.set(c, slot);
    });
    result.push(m);
  }
  for (const o of arranged) o.slot = result[o.plate || 0]?.get((o.color || '#FFFFFF').toUpperCase())?.slot || 1;
  arranged.plateSlots = result.map((m) => [...m.values()].sort((x, y) => x.slot - y.slot));
  arranged.loaded = hv;
  return arranged;
}
// 近似感知色差（redmean，保留给外部用）
export function colorDist(a, b) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = p(a), [r2, g2, b2] = p(b);
  const rm = (r1 + r2) / 2, dr = r1 - r2, dg = g1 - g2, db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}
// 耗材够不够接近：CIELAB 色差，明度权重减半（石墨用黑色打没问题，雾蓝用灰色打不行）
export function colorDE(a, b) {
  const [L1, a1, b1] = lab(a), [L2, a2, b2] = lab(b);
  // 亮度差按全权重算：象牙白和中灰色相接近，但打出来一眼能分出。
  // 只有两个都很暗时放宽一半：黑 / 石墨 / 深灰的耗材打出来几乎分不出
  const kL = Math.max(L1, L2) < 35 ? 0.5 : 1;
  return Math.hypot((L1 - L2) * kL, a1 - a2, b1 - b2);
}
function lab(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const X = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047;
  const Y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const Z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

// 分盘排布：按热床尺寸做货架式装箱（先高后矮），放不下就开新盘。
// · 同色零件尽量排在同一盘；每盘最多 maxColors 种颜色（AMS / AMS lite 一组 4 色）
// · 比可用区还大的零件（如 168 mm 底板放 180 热床）单独一盘、居中
// · 左前角禁放区（P1 / X1）不放零件
// · 第 n 盘的位置和 Bambu Studio 一致：盘距 1.2 × 热床，按 ceil(√盘数) 列排成网格，
//   这样 Bambu 打开项目时每个零件正好落在自己那一盘上
// bed 可以是数字（正方热床）或 PRINTERS 里的打印机对象。
// 返回的数组带 .plates = 盘数、.plateColors、.plateOrigin(k)，每个对象带 .plate（从 0 起）
export function arrange(objects, bed = 256, gap = 6, margin = 8, maxColors = 4) {
  const pr = typeof bed === 'number' ? { bedW: bed, bedD: bed } : bed;
  const W = pr.bedW, D = pr.bedD;
  // 小热床（A1 mini 180）整面可打，边距收到 3：两个 2 格盒（83.5 + 6 + 83.5 = 173）才能并排
  if (Math.min(W, D) < 200) margin = Math.min(margin, 3);
  const ex = pr.exclude || [0, 0];
  const uw = W - margin * 2, ud = D - margin * 2;
  const colorOf = (o) => (o.color || '#FFFFFF').toUpperCase();
  const boxes = objects.map((o, i) => {
    const P = o.positions;
    let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
    for (let k = 0; k < P.length; k += 3) {
      if (P[k] < minx) minx = P[k]; if (P[k] > maxx) maxx = P[k];
      if (P[k + 1] < miny) miny = P[k + 1]; if (P[k + 1] > maxy) maxy = P[k + 1];
    }
    return { i, minx, miny, w: maxx - minx, d: maxy - miny, color: colorOf(o) };
  });
  // 颜色分组：总面积大的颜色先排；组内先深后浅
  const area = {};
  for (const b of boxes) area[b.color] = (area[b.color] || 0) + b.w * b.d;
  const order = [...boxes].sort((a, c) => (area[c.color] - area[a.color]) || (a.color < c.color ? -1 : a.color > c.color ? 1 : 0) || c.d - a.d || c.w - a.w);
  // 货架起点：和禁放区同高的货架从禁放区右边开始
  const x0 = (sy) => (ex[0] && margin + sy < ex[1] + gap ? Math.max(0, ex[0] + gap - margin) : 0);

  const plates = []; // { top, shelves: [{ y, h, x }], colors: Set, full }
  const tryPlate = (pl, b) => {
    if (pl.full) return null;
    if (!pl.colors.has(b.color) && pl.colors.size >= maxColors) return null;
    for (const sh of pl.shelves) {
      if (b.d <= sh.h + 1e-6 && sh.x + b.w <= uw + 1e-6) { const at = [sh.x, sh.y]; sh.x += b.w + gap; return at; }
    }
    const sx = x0(pl.top);
    if (pl.top + b.d <= ud + 1e-6 && sx + b.w <= uw + 1e-6) {
      const sh = { y: pl.top, h: b.d, x: sx + b.w + gap };
      pl.shelves.push(sh); pl.top += b.d + gap;
      return [sx, sh.y];
    }
    return null;
  };
  const local = new Array(objects.length);
  for (const b of order) {
    let at = null, pi = 0;
    for (; pi < plates.length && !(at = tryPlate(plates[pi], b)); pi++);
    if (!at) {
      plates.push({ top: 0, shelves: [], colors: new Set() });
      pi = plates.length - 1;
      at = tryPlate(plates[pi], b);
      if (!at) { at = [0, 0]; plates[pi].full = true; } // 比可用区还大：独占一盘
    }
    plates[pi].colors.add(b.color);
    let ox = b.w > uw ? (W - b.w) / 2 : margin + at[0];
    let oy = b.d > ud ? (D - b.d) / 2 : margin + at[1];
    // 独占一盘的大件：尽量让开禁放区
    if (ex[0] && (b.w > uw || b.d > ud) && ox < ex[0] && oy < ex[1]) {
      if (W - b.w >= ex[0] + 1) ox = Math.max(ox, Math.min(ex[0] + 1, W - b.w));
      else if (D - b.d >= ex[1] + 1) oy = Math.max(oy, Math.min(ex[1] + 1, D - b.d));
    }
    local[b.i] = { plate: pi, x: ox - b.minx, y: oy - b.miny };
  }
  const n = plates.length;
  const cols = Math.max(1, Math.ceil(Math.sqrt(n) - 1e-9));
  const plateOrigin = (k) => [(k % cols) * W * 1.2, -Math.floor(k / cols) * D * 1.2];
  const out = objects.map((o, i) => {
    const l = local[i], [px, py] = plateOrigin(l.plate);
    return { ...o, plate: l.plate, offset: [px + l.x, py + l.y, 0] };
  });
  out.plates = n;
  out.plateColors = plates.map((p) => [...p.colors]);
  out.plateOrigin = plateOrigin;
  out.bed = [W, D];
  return out;
}

// ── ZIP（store，无压缩）──────────────────────────────────
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(u8) {
  let c = 0xffffffff;
  for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = typeof content === 'string' ? enc.encode(content) : content;
    const nm = enc.encode(name);
    const crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, nm.length, true);
    chunks.push(new Uint8Array(lh.buffer), nm, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, nm.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nm);
    offset += 30 + nm.length + data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const total = all.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
