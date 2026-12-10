// 物料：项目文件里的 "materials" 数组。每条物料记着它是什么、有多少、属于哪些项目、放在哪一格。
//   { id: 'C25744', cat: 'R', value: '10k', pkg: '0402', mpn, brand, desc, qty: 100, price: 0.0053,
//     projects: ['LED 徽章'], orders: ['SO…'], in: 'res', cell: 3 }
// 位置 = 盒子的位置码 + 分格序：B·A1-3（盒子 id 写在 in，分格序写在 cell，从 1 起，小键盘顺序）。
// 标签即物料：分格写了标签、还没登记的格子也算一种物料（slot: true，数量未知），见 inventory()。
// 纯函数，浏览器和 Node 共用。
import { MODULES } from './index.js';

// 种类：用电路图位号字母做键，电子人一眼就懂；颜色 = 「经典」配色主题的盖子色（拓竹官方 PLA，见 themes.js）
export const CATS = [
  { key: 'R', name: '电阻', color: '#F7D959' },
  { key: 'C', name: '电容', color: '#A3D8E1' },
  { key: 'L', name: '电感', color: '#C2E189' },
  { key: 'LED', name: 'LED', color: '#E8AFCF' },
  { key: 'D', name: '二极管', color: '#DE4343' },
  { key: 'Q', name: '晶体管', color: '#AE96D4' },
  { key: 'U', name: '芯片', color: '#9B9EA0' },
  { key: 'Y', name: '晶振', color: '#F99963' },
  { key: 'F', name: '保险丝', color: '#B15533' },
  { key: 'J', name: '连接器', color: '#56B7E6' },
  { key: 'SW', name: '开关', color: '#61C680' },
  { key: 'X', name: '其他', color: '#CBC6B8' },
];
export const catOf = (k) => CATS.find((c) => c.key === k) || CATS[CATS.length - 1];

const IC_PKG = /^(SOT-?23-[5-8]|SOT-?(89|223|363|563)|SOP|SOIC|SSOP|TSSOP|MSOP|QFN|DFN|LQFP|TQFP|QFP|LGA|BGA|WLCSP|ESOP|HTSSOP|VSSOP|UDFN|WSON)/i;

// 按名称 / 封装 / 型号猜种类。顺序有讲究：「发光二极管」先于「二极管」，「晶振」先于「芯片」
export function classify({ desc = '', pkg = '', mpn = '' } = {}) {
  const t = `${desc} ${mpn}`;
  if (/发光二极管|\bLED\b|灯珠|数码管/i.test(t)) return 'LED';
  if (/单片机|微控制器|\bMCU\b|处理器|\bSoC\b|\bFPGA\b/i.test(t)) return 'U'; // 描述里常带主频，别被当成晶振
  if (/晶振|晶体|谐振器|振荡器|\d\s*[MK]HZ\b/i.test(t)) return 'Y';
  if (/保险丝|自恢复|熔断|\bPPTC\b|\bfuse\b/i.test(t)) return 'F';
  if (/电感|磁珠|共模|\d\s*[unµμ]H\b/i.test(t)) return 'L';
  if (/电阻|排阻|热敏|[\d.]+\s*[kKmM]?Ω/.test(t)) return 'R';
  if (/电容|[\d.]+\s*[pnuµμ]F\b/i.test(t)) return 'C';
  if (/二极管|整流|肖特基|稳压管|\bTVS\b|\bESD\b/i.test(t)) return 'D';
  if (/三极管|晶体管|MOS管|场效应|\bNPN\b|\bPNP\b|MOSFET/i.test(t)) return 'Q';
  if (/连接器|排针|排母|方针|弯针|圆孔|间距[:：]?\s*[\d.]+\s*mm|插座|插头|母座|公座|端子|TYPE-?C|\bUSB\b|\bFPC\b|\bJST\b|\bXH\b|\bPH2/i.test(t)) return 'J';
  if (/开关|按键|轻触|拨码|编码器/i.test(t)) return 'SW';
  if (/单片机|微控制器|\bMCU\b|传感器|\bIMU\b|芯片|稳压|\bLDO\b|DC-DC|运放|驱动|存储|FLASH|EEPROM|收发器|放大器|控制器|\bIC\b/i.test(t) || IC_PKG.test(pkg)) return 'U';
  return 'X';
}

// 数值写法：4.7k → 4k7，100 → 100（R 由调用方补）
const rkm = (num, unit) => {
  const s = String(+num);
  return s.includes('.') ? s.replace('.', unit) : s + unit;
};

// 刻在标签上的短值（字符集见 font.js：A–Z 0–9 k n u p m r f x Ω µ . - / + % ( ) #）
export function shortValue(cat, { desc = '', mpn = '', pkg = '' } = {}) {
  let m;
  if (cat === 'R' && (m = desc.match(/([\d.]+)\s*([kKmM]?)Ω/))) {
    const u = m[2] === 'k' || m[2] === 'K' ? 'k' : m[2] === 'M' ? 'M' : m[2] === 'm' ? 'm' : 'R';
    return rkm(m[1], u);
  }
  if (cat === 'C' && (m = desc.match(/([\d.]+)\s*([pnuµμ])F/i))) return rkm(m[1], m[2].replace(/[µμ]/, 'u').toLowerCase());
  if (cat === 'L' && (m = desc.match(/([\d.]+)\s*([unµμ])H/i))) return rkm(m[1], m[2].replace(/[µμ]/, 'u').toLowerCase());
  if (cat === 'Y' && (m = desc.match(/([\d.]+)\s*([MK])HZ/i))) return rkm(m[1], m[2].toUpperCase());
  if (cat === 'F' && (m = desc.match(/([\d.]+)\s*(m?A)\b/i))) return m[2].toLowerCase() === 'ma' ? `${+m[1]}mA` : `${+m[1]}A`;
  if (cat === 'LED') {
    const c = [['RGB', 'RGB'], ['暖白', 'WW'], ['白', 'WHT'], ['红', 'RED'], ['绿', 'GRN'], ['蓝', 'BLU'], ['黄', 'YEL'], ['橙', 'ORG'], ['紫', 'UV']].find(([k]) => desc.includes(k));
    return c ? c[1] : 'LED';
  }
  if (cat === 'J') {
    if (/TYPE-?C/i.test(`${desc} ${mpn}`)) return 'USB-C';
    if ((m = desc.match(/(\d+)\s*[xX×*]\s*(\d+)\s*P/))) return `${m[1]}X${m[2]}P`;
  }
  if (cat === 'SW') return /拨码/.test(desc) ? 'DIP' : 'SW';
  // 芯片等：取型号主干，CH32V203C8T6 → CH32V203，ME6211C33M5G → ME6211
  const up = String(mpn).toUpperCase().replace(/\s+/g, '');
  const a = up.match(/^[A-Z]+\d+(?:[A-Z]{1,2}\d+)?/)?.[0];
  if (a && a.length <= 8) return a;
  const b = up.match(/^[A-Z]+\d+/)?.[0];
  if (b) return b.slice(0, 8);
  return up.replace(/[^A-Z0-9-]/g, '').slice(0, 8) || '?';
}

// ── 立创商城订单（.xls 读出来的表格）→ 物料 ──
// 只读「商品明细列表」和订单号 / 日期；收货人、电话、地址等个人信息一概不碰。
const num = (v) => {
  const m = String(v ?? '').replace(/,/g, '').match(/-?[\d.]+/);
  return m ? +m[0] : 0;
};
export function parseLcscOrder(sheets) {
  for (const sh of sheets) {
    const rows = sh.rows || [];
    const h = rows.findIndex((r) => r?.some((c) => String(c ?? '').trim() === '商品编号') && r.some((c) => /厂家型号|制造商型号/.test(String(c ?? ''))));
    if (h < 0) continue;
    const head = rows[h].map((c) => String(c ?? '').replace(/\s+/g, ''));
    const col = (...names) => { for (const n of names) { const i = head.findIndex((x) => x.startsWith(n)); if (i >= 0) return i; } return -1; };
    const C = {
      id: col('商品编号'), brand: col('品牌'), mpn: col('厂家型号', '制造商型号'), pkg: col('封装'), desc: col('商品名称'),
      qty: col('发货数量', '订购数量'), price: col('实付单价', '商品单价', '单价'), amount: col('实付金额', '商品金额', '金额'),
    };
    const meta = (label) => {
      for (const r of rows.slice(0, h)) {
        const i = (r || []).findIndex((c) => String(c ?? '').replace(/\s+/g, '').startsWith(label));
        if (i >= 0 && r[i + 1] != null) return String(r[i + 1]).trim();
      }
      return '';
    };
    const order = meta('订单编号');
    const date = meta('下单日期').slice(0, 10);
    const items = [];
    for (const r of rows.slice(h + 1)) {
      const id = String(r?.[C.id] ?? '').trim();
      if (!/^C\d+$/i.test(id)) continue;
      const get = (k) => (C[k] >= 0 ? String(r[C[k]] ?? '').trim() : '');
      const base = { desc: get('desc').replace(/\s*(编带|托盘|袋装|盒装|管装|卷装)$/, ''), pkg: get('pkg'), mpn: get('mpn') };
      const cat = classify(base);
      const qty = num(get('qty'));
      // 单价优先用「实付金额 ÷ 数量」，合计才能和订单对上（表里的单价是四舍五入过的）
      const amount = num(get('amount'));
      const price = qty && amount ? amount / qty : num(get('price'));
      items.push({
        id: id.toUpperCase(), cat, value: shortValue(cat, base), pkg: base.pkg, mpn: base.mpn, brand: get('brand'), desc: base.desc,
        qty, price: +price.toFixed(6), ...(order ? { orders: [order] } : {}),
      });
    }
    const total = items.reduce((s, m) => s + m.qty * m.price, 0);
    return { source: 'lcsc', order, date, total: +total.toFixed(2), items };
  }
  throw new Error('没找到「商品明细」表头：请用立创商城「订单详情」导出的 .xls');
}

// 合并：同一立创编号累加数量、并入项目和订单；返回新数组和统计
export function mergeMaterials(list = [], incoming = [], { projects = [] } = {}) {
  const out = list.map((m) => ({ ...m }));
  let added = 0, merged = 0;
  for (const n of incoming) {
    const tags = [...new Set([...(n.projects || []), ...projects].filter(Boolean))];
    const old = out.find((m) => m.id === n.id);
    if (old) {
      old.qty = (+old.qty || 0) + (+n.qty || 0);
      old.projects = [...new Set([...(old.projects || []), ...tags])];
      old.orders = [...new Set([...(old.orders || []), ...(n.orders || [])])];
      if (n.price) old.price = n.price;
      merged++;
    } else {
      out.push({ ...n, projects: tags });
      added++;
    }
  }
  return { list: out, added, merged };
}

// 零件里能放物料的格子：BX 每个分格、CU 每个凹槽、TP 每条槽，其余整体算一格
export function cellsOf(it) {
  if (!it) return [];
  const p = it.params || {};
  if (it.type === 'BX') return MODULES.BX.layout(p).cells.map((c) => ({ n: c.i + 1, label: (p.labels || [])[c.i] || '', rect: c }));
  if (it.type === 'CU') return (p.pockets || []).map((k, i) => {
    const w = +k.w || 10, d = k.shape === 'circle' || k.shape === 'finger' ? w : +k.d || 10;
    return { n: i + 1, label: k.label || '', rect: { x0: (+k.x || 0) - w / 2, x1: (+k.x || 0) + w / 2, y0: (+k.y || 0) - d / 2, y1: (+k.y || 0) + d / 2 } };
  });
  if (it.type === 'TP') return MODULES.TP.plan(p).slots.map((s) => ({ n: s.i + 1, label: String(s.num), rect: s }));
  return [];
}

// 位置码：B·A1-3；单格盒子不写分格序
export function locOf(m, laid) {
  if (!m?.in) return '';
  const it = laid.find((i) => i.id === m.in);
  if (!it) return '';
  const n = cellsOf(it).length;
  return n > 1 && m.cell ? `${it.address}-${m.cell}` : it.address;
}

// 标签归一：去掉换行、空格、大小写、Ω/R 写法差异
// 多行标签（| 换行）既可以按第一行认（4u7|0603），也可以整体认（CH32|V203）
const norm = (s) => String(s || '').replace(/\s+/g, '').replace(/Ω$/i, 'R').toUpperCase();
const labelKeys = (s) => { const l = String(s || '').split('|'); return new Set([norm(l[0]), norm(l.join(''))]); };

// 自动放置：没位置的物料，找标签和它的短值一样、还空着的分格；盒子名字里写了封装的优先
export function autoPlace(materials, laid) {
  // 已放的只认还存在的零件；指向已删零件的当作没放
  const placedOk = (m) => !!locOf(m, laid);
  const taken = new Set(materials.filter(placedOk).map((m) => `${m.in}#${m.cell || 1}`));
  let placed = 0;
  for (const m of materials) {
    if (placedOk(m)) continue;
    const v = norm(m.value);
    if (!v) continue;
    let best = null, bestScore = -1;
    for (const it of laid) {
      if (it.type !== 'BX' && it.type !== 'CU') continue;
      const title = boxTitle(it, laid);
      for (const c of cellsOf(it)) {
        if (taken.has(`${it.id}#${c.n}`) || !labelKeys(c.label).has(v)) continue;
        const score = (m.pkg && title.includes(m.pkg) ? 2 : 0) + (title.toUpperCase().includes(m.cat) ? 1 : 0);
        if (score > bestScore) { best = { it, c }; bestScore = score; }
      }
    }
    if (best) { m.in = best.it.id; m.cell = best.c.n; taken.add(`${best.it.id}#${best.c.n}`); placed++; } else if (m.in) { delete m.in; delete m.cell; }
  }
  return placed;
}

// 筛选：q 搜索（值 / 型号 / 编号 / 描述 / 封装 / 位置码），cats 种类集合，project 项目（'' 全部，'-' 未归项目）
export function filterMaterials(list, { q = '', cats = null, project = '' } = {}, laid = []) {
  const k = q.trim().toLowerCase();
  return list.filter((m) => {
    if (cats && cats.size && !cats.has(m.cat)) return false;
    if (project === '-' && (m.projects || []).length) return false;
    if (project && project !== '-' && !(m.projects || []).includes(project)) return false;
    if (!k) return true;
    return [m.value, m.mpn, m.id, m.desc, m.pkg, m.brand, locOf(m, laid), ...(m.projects || [])].some((s) => String(s || '').toLowerCase().includes(k));
  });
}

export function materialStats(list) {
  const by = (keyOf) => {
    const map = new Map();
    for (const m of list) for (const k of keyOf(m)) {
      const s = map.get(k) || { key: k, kinds: 0, qty: 0, amount: 0 };
      s.kinds++; s.qty += +m.qty || 0; s.amount += (+m.qty || 0) * (+m.price || 0);
      map.set(k, s);
    }
    return [...map.values()];
  };
  const cats = by((m) => [m.cat]).sort((a, b) => CATS.findIndex((c) => c.key === a.key) - CATS.findIndex((c) => c.key === b.key));
  const projects = by((m) => ((m.projects || []).length ? m.projects : ['-'])).sort((a, b) => (a.key === '-') - (b.key === '-') || b.amount - a.amount);
  const reg = list.filter((m) => !m.slot);
  const total = {
    kinds: list.length, qty: list.reduce((s, m) => s + (+m.qty || 0), 0), amount: list.reduce((s, m) => s + (+m.qty || 0) * (+m.price || 0), 0),
    registered: reg.length, slots: list.length - reg.length, placed: reg.filter((m) => m.in).length,
  };
  return { cats, projects, total };
}

export const projectsOf = (list) => [...new Set(list.flatMap((m) => m.projects || []))].sort((a, b) => a.localeCompare(b, 'zh'));

// 导出表格（带 BOM 头，Excel 直接打开不乱码）
export function materialsCSV(list, laid = []) {
  const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['位置', '种类', '值', '封装', '型号', '品牌', '描述', '数量', '单价', '金额', '项目', '立创编号', '订单'];
  const rows = list.map((m) => [m._loc ?? locOf(m, laid), catOf(m.cat).name, m.value, m.pkg, m.mpn, m.brand, m.desc, m.slot ? '' : m.qty, m.price, m.price ? ((+m.qty || 0) * (+m.price || 0)).toFixed(2) : '', (m.projects || []).join(' / '), m.slot ? '' : m.id, (m.orders || []).join(' ')]);
  return '﻿' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

// 清理：只留认识的字段，数量取整
export function normMaterial(m) {
  const o = { id: String(m.id || '').trim() || `M${Math.random().toString(36).slice(2, 7).toUpperCase()}`, cat: catOf(m.cat).key };
  for (const k of ['value', 'pkg', 'mpn', 'brand', 'desc']) if (m[k] != null && m[k] !== '') o[k] = String(m[k]);
  o.qty = Math.max(0, Math.round(+m.qty || 0));
  if (+m.price) o.price = +(+m.price).toFixed(6);
  if (m.projects?.length) o.projects = [...new Set(m.projects.map(String).filter(Boolean))];
  if (m.orders?.length) o.orders = [...new Set(m.orders.map(String))];
  if (m.in) { o.in = String(m.in); if (+m.cell > 0) o.cell = +m.cell; }
  if (m.note) o.note = String(m.note);
  return o;
}

// 物料位置检查：盒子不存在、分格序超出、同一格放了两种
export function materialWarnings(materials = [], laid = []) {
  const out = [];
  const seen = new Map();
  for (const m of materials) {
    if (!m.in) continue;
    const it = laid.find((i) => i.id === m.in);
    const tag = `${m.value || m.id}（${m.id}）`;
    if (!it) { out.push({ id: m.id, msg: `物料 ${tag} 指向不存在的零件 ${m.in}` }); continue; }
    const n = cellsOf(it).length;
    if (n && (m.cell || 1) > n) { out.push({ id: m.id, msg: `物料 ${tag} 在 ${it.address} 的第 ${m.cell} 格，但它只有 ${n} 格` }); continue; }
    const k = `${m.in}#${m.cell || 1}`;
    if (seen.has(k)) out.push({ id: m.id, msg: `${locOf(m, laid)} 同时放了 ${seen.get(k)} 和 ${tag}` });
    else seen.set(k, tag);
  }
  return out;
}

// ── 标签即物料 ──
// 盒子写了标签的格子，本身就说明「这里放 10k」。还没登记成物料的，也列进物料清单（slot: true，数量未知），
// 改数量 / 型号时再登记成正式物料（registerSlot）。编带架的槽号不算标签。
const PKG_RE = /^(0201|0402|0603|0805|1206|1210|1812|2010|2512|SOT-?23(-\d)?|SOT-?89|SOT-?223|SOD-?\d{2,3}|SOP-?\d+|SOIC-?\d+|TSSOP-?\d+|MSOP-?\d+|QFN-?\d*|DFN-?\d*|LQFP-?\d+|TQFP-?\d+|SMA|SMB|SMC|3225|2520|2016|5032)$/i;
const PKG_IN = /(?:^|[^0-9A-Z])(0201|0402|0603|0805|1206|1210|1812|2010|2512|SOT-?23(?:-\d)?|SOT-?89|SOT-?223|SOD-?\d{2,3}|SOP-?\d+|SOIC-?\d+|TSSOP-?\d+|QFN-?\d*|LQFP-?\d+|3225|5032)(?![0-9])/i;
const KIND_WORD = /^(PTC|NTC|TVS|ESD|LDO|MOS|SMD|THT|DIP|NPN|PNP|N-?CH|P-?CH)$/i;

// 盒子的「标题」：名字 + 盖子前沿字，用来猜封装和种类
export function boxTitle(it, laid = []) {
  const lid = laid.find((l) => l.on === it?.id && l.type === 'LD');
  return `${it?.name || ''} ${lid?.params?.text || ''}`.trim();
}
// 两行标签：第二行是封装（4u7|0603）或种类词（750mA|PTC）就拆开，否则是一个型号被折行了（CH32|V203）
export function splitLabel(label) {
  const lines = String(label || '').split('|').map((x) => x.trim()).filter(Boolean);
  if (lines.length >= 2 && PKG_RE.test(lines[1])) return { value: lines[0], pkg: lines[1].toUpperCase() };
  if (lines.length >= 2 && KIND_WORD.test(lines[1])) return { value: lines[0], kind: lines[1].toUpperCase() };
  return { value: lines.join('') };
}
export const pkgOf = (title) => (String(title || '').match(PKG_IN)?.[1] || '').toUpperCase();

// 从标签值 + 盒子标题猜种类：值本身很明确的先认（100n 一定是电容），再看盒子叫什么，最后才用 4k7 这种可能撞车的写法
const TITLE_CATS = [
  ['LED', /LED|灯/i], ['R', /电阻|排阻|(?:^|\s)R(?:\s|$)/i], ['C', /电容|(?:^|\s)C(?:\s|$)/i], ['L', /电感|磁珠/],
  ['D', /二极管|DIODE|稳压管/i], ['Q', /三极管|晶体管|MOS|BJT/i], ['Y', /晶振|XTAL|晶体/i], ['F', /保险丝|FUSE/i],
  ['J', /接插件|连接器|排针|排母|端子|座子|(?:^|\s)J(?:\s|$)/i], ['SW', /开关|按键|(?:^|\s)SW(?:\s|$)/i], ['U', /芯片|(?:^|\s)IC(?:\s|$)|单片机|MCU/i],
];
export function guessCat(value, title = '', kind = '') {
  const v = String(value || '').trim();
  if (/^(PTC|FUSE)$/i.test(kind)) return 'F';
  if (/^(TVS|ESD)$/i.test(kind)) return 'D';
  if (/^(NTC)$/i.test(kind)) return 'R';
  if (/^(RED|GRN|GREEN|BLU|BLUE|WHT|WHITE|YEL|YELLOW|ORG|ORANGE|RGB|WW|UV|LED|PINK|PUR)$/i.test(v)) return 'LED';
  if (/^\d+(\.\d+)?[pnuµμ]\d*F?$/i.test(v)) return 'C';
  if (/^\d+(\.\d+)?[nuµμ]H$/i.test(v)) return 'L';
  if (/^\d+(\.\d+)?m?A$|^FUSE$/i.test(v)) return 'F';
  if (/^(USB|TYPE-?C|\d+X\d+P|JST|XH|PH\d|FPC|HDR|PIN)/i.test(v)) return 'J';
  if (/^(SW|DIP|KEY|BTN)$/i.test(v)) return 'SW';
  if (/^(1N\d+|4148|SS\d+|TVS|ESD|BAT\d+|M7|ZENER|SMAJ|SMBJ|B5819)/i.test(v)) return 'D';
  if (/^(S?S?8050|S?S?8550|90\d\d|AO\d+|3400|3401|2302|2N\d+|BSS\d+|MMBT\w*|SI2\d+)$/i.test(v)) return 'Q';
  if (/^\d+(\.\d+)?(M|K)HZ$/i.test(v)) return 'Y';
  const hits = TITLE_CATS.filter(([, re]) => re.test(title)).map(([k]) => k);
  const both = /阻容|(?:^|\s)RC(?:\s|$)/i.test(title);
  if (hits.length === 1 && !both) return hits[0];
  if (/^\d+(\.\d+)?[kKM]\d*$|^\d+(\.\d+)?R\d*$|^0R$/.test(v)) return 'R';
  if (hits.length) return hits[0];
  if (IC_PKG.test(v) || /^[A-Z]{2,}\d{2,}/i.test(v)) return 'U';
  return 'X';
}

export const isSlot = (m) => !!m?.slot;
export const slotId = (boxId, n) => `@${boxId}#${n}`;

// 一套收纳的全部物料：登记过的 + 只有标签的格子
export function inventory(materials = [], laid = []) {
  const out = [...materials];
  const used = new Set(materials.filter((m) => m.in).map((m) => `${m.in}#${m.cell || 1}`));
  for (const it of laid) {
    if (it.type !== 'BX' && it.type !== 'CU') continue;
    const title = boxTitle(it, laid);
    for (const c of cellsOf(it)) {
      if (!String(c.label || '').trim() || used.has(`${it.id}#${c.n}`)) continue;
      const sp = splitLabel(c.label);
      out.push({ id: slotId(it.id, c.n), slot: true, cat: guessCat(sp.value, title, sp.kind), value: sp.value, pkg: sp.pkg || pkgOf(title), qty: null, in: it.id, cell: c.n });
    }
  }
  return out;
}

// 把「只有标签」的格子登记成正式物料（patch 是用户刚填的字段）
export function registerSlot(slot, patch = {}) {
  const { id, slot: _s, ...rest } = slot;
  return normMaterial({ ...rest, ...patch, id: patch.id || newMaterialId() });
}
export const newMaterialId = () => `M${Date.now().toString(36).slice(-4).toUpperCase()}${Math.random().toString(36).slice(2, 4).toUpperCase()}`;

// 一套收纳的概况（左侧「收纳」列表用）
export function shelfSummary(project, laid) {
  const inv = inventory(project.materials || [], laid);
  const st = materialStats(inv);
  const plate = laid.find((i) => i.type === 'BP');
  return {
    letter: plate?.params?.letter || 'A', boxes: laid.filter((i) => ['BX', 'CU', 'TP'].includes(i.type)).length,
    kinds: st.total.kinds, registered: st.total.registered, qty: st.total.qty, amount: st.total.amount,
    cats: st.cats.map((c) => ({ key: c.key, kinds: c.kinds })),
  };
}
