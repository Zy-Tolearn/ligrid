// 自检：所有类型可构建、为流形；盒⇄底板、盒⇄盒堆叠、盒⇄盖 无干涉
import Module from 'manifold-3d';
import { initManifold, MODULES, normalize, parseCode, formatCode } from '../src/core/index.js';
import { gcScope } from '../src/core/geom.js';
import { binDims } from '../src/core/modules/_bin.js';
import { lidOpenTransform, hingeFrame } from '../src/core/modules/_hinge.js';
import { SK, skadisXs, bracketCS, bracketAt, boardGhost } from '../src/core/modules/_skadis.js';
import { arrange, assignSlots, splitPlates, toBambu3MF } from '../src/core/export.js';
import { PRINTERS, PALETTE, officialColor } from '../src/core/constants.js';
import { layout, stringifyProject, spreadLayout, projectWarnings, overlaps } from '../src/core/scene.js';
import { THEMES, applyTheme, nearestOfficial, snapToOfficial } from '../src/core/themes.js';
import { readXls } from '../src/core/xls.js';
import { parseLcscOrder, mergeMaterials, autoPlace, locOf, filterMaterials, materialStats, materialWarnings, normMaterial, inventory, registerSlot, guessCat, splitLabel, shelfSummary } from '../src/core/materials.js';
import { makeXls } from './xls-fixture.mjs';
import { textPolys } from '../src/core/font.js';

const M = await initManifold(Module);
let fail = 0;
const ok = (cond, msg) => { console.log(`${cond ? '  ✓' : '  ✗'} ${msg}`); if (!cond) fail++; };
const build = (code, extra = {}) => { const { type, params } = parseCode(code); return MODULES[type].build(M, normalize(type, { ...params, ...extra }), { code }).model; };

console.log('构建与流形');
for (const code of ['BX-1x1x2', 'BX-2x1x3-4x2', 'BX-3x2x6-3x2.MN', 'BX-1x1x3-3x3.P', 'LD-2x1', 'LD-3x2.S', 'BP-4x3', 'BP-2x2.M', 'BP-F230x180', 'TP-2x2x2-8', 'TP-1x2x0-12.L', 'CU-2x1x3', 'BX-2x1x3-4x2.H', 'BX-1x1x2-2x2.H', 'BX-4x1x3-5x2.H', 'LD-2x1.H', 'BP-4x4.K', 'BP-4x3.MK']) {
  gcScope(() => {
    const m = build(code, code.startsWith('BX') ? { labels: ['10k', '4k7', '100n', '1u', 'SOT-23', 'LED'] } : {});
    const st = String(m.status());
    ok(!m.isEmpty() && m.genus() >= 0 && m.volume() > 0, `${code.padEnd(16)} ${m.numTri()} tris, ${(m.volume() / 1000).toFixed(1)} cm³, genus ${m.genus()} ${st}`);
  });
}

console.log('栗格码往返');
for (const code of ['BX-2x1x3-4x2', 'BX-1x1x2.M', 'BX-2x1x3-5x2.H', 'LD-2x1.H', 'LD-2x1.S', 'BP-F230x180.M', 'TP-2x2x2-8', 'CU-3x2x4.N', 'BP-4x4.K', 'BP-4x3.MK']) {
  const { type, params } = parseCode(code);
  ok(formatCode(type, params) === code, `${code} → ${formatCode(type, params)}`);
}

const inter = (a, b) => a.intersect(b).volume();
console.log('装配干涉（体积应≈0 mm³）');
gcScope(() => {
  const plate = build('BP-2x1');
  const bin = build('BX-2x1x3-4x2');
  // Gridfinity 规范中盒脚与插座在 45° 倒角上名义贴合（零间隙），抬高 0.05mm 后应完全无干涉
  const up = (m, z) => m.translate([0, 0, z]);
  ok(inter(plate, up(bin, 0.05)) < 0.01, `盒放进底板（倒角贴合）  ${inter(plate, up(bin, 0.05)).toFixed(3)}`);
  const plateM = build('BP-2x1.M');
  const binOnM = bin.translate([0, 0, 3.25]);
  ok(inter(plateM, binOnM) < 0.01, `盒放进磁吸底板  ${inter(plateM, binOnM).toFixed(3)}`);
  const { zRim } = binDims(2, 1, 3, true);
  const binStack = build('BX-2x1x3-4x2', { seal: false });
  const upper = build('BX-2x1x3');
  ok(inter(binStack, upper.translate([0, 0, zRim - 0.35])) < 0.5, `非密封盒上叠盒  ${inter(binStack, upper.translate([0, 0, zRim - 0.35])).toFixed(3)}`);
  ok(inter(bin, upper.translate([0, 0, zRim + 0.26])) < 0.5, `密封盒上叠盒（坐在隔板上）  ${inter(bin, upper.translate([0, 0, zRim + 0.26])).toFixed(3)}`);
  const lid = build('LD-2x1').translate([0, 0, zRim]);
  ok(inter(bin, lid) < 0.5, `盖子盖上密封盒  ${inter(bin, lid).toFixed(3)}`);
  ok(inter(binStack, lid) < 0.5, `盖子盖上非密封盒  ${inter(binStack, lid).toFixed(3)}`);
  const lidS = build('LD-2x1.S').translate([0, 0, zRim]);
  ok(inter(bin, lidS) < 0.5, `叠放盖盖上  ${inter(bin, lidS).toFixed(3)}`);
  const top = lidS.boundingBox().max[2];
  const onLid = upper.translate([0, 0, top - 5 + 0.05]);
  ok(inter(lidS, onLid) < 0.01, `叠放盖上再放盒  ${inter(lidS, onLid).toFixed(3)}`);
  // 盖子与隔板顶的缝隙（密封性）
  const { W, D } = binDims(2, 1, 3, true);
  const core = bin.intersect(M.Manifold.cube([W - 7, D - 7, 3], true).translate([0, 0, zRim]));
  const gap = core.minGap(lid, 2);
  ok(gap > 0.05 && gap < 0.5, `盖底 ↔ 隔板顶 最小间隙 ${gap.toFixed(3)} mm（< 0.5 即 0402 不串格）`);
});
console.log('翻盖合页（盒 BX.H + 盖 LD.H）');
for (const [gx, gy, gz, cols, rows] of [[2, 1, 3, 4, 2], [1, 1, 2, 2, 2], [1, 2, 3, 1, 3]]) {
  gcScope(() => {
    const host = normalize('BX', { gx, gy, gz, cols, rows, hinge: true, labels: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] });
    const box = MODULES.BX.build(M, host, { code: 'x' }).model;
    const lidP = normalize('LD', { gx, gy, style: 'hinge' });
    const lid0 = MODULES.LD.build(M, { ...lidP, _host: host }, {}).model;
    const { W, D, zRim } = binDims(gx, gy, gz, false);
    const tag = `${gx}x${gy}x${gz}`;
    const at = (deg) => lidOpenTransform(M, lid0, W, D, deg).translate([0, 0, zRim]);
    ok(inter(box, at(0)) < 0.05, `${tag} 合上无干涉  ${inter(box, at(0)).toFixed(3)}`);
    let worst = 0, worstA = 0;
    for (let a = 5; a <= 100; a += 5) { const v = inter(box, at(a)); if (v > worst) { worst = v; worstA = a; } }
    ok(worst < 0.05, `${tag} 掀开 0→100° 全程无碰撞  最大 ${worst.toFixed(3)} @${worstA}°`);
    const stop = inter(box, at(112));
    ok(stop > 0.5, `${tag} 掀过头会被后挡墙挡住（112° 干涉 ${stop.toFixed(1)} mm³）`);
    const bb0 = at(0).boundingBox(), bb90 = at(90).boundingBox();
    ok(bb0.max[1] <= D / 2 + 0.01 && bb0.min[1] >= -D / 2 - 0.01 && bb90.max[1] <= D / 2 + 0.01, `${tag} 合上和掀到 90° 都在占位内（后沿 ${bb90.max[1].toFixed(2)} ≤ ${(D / 2).toFixed(2)}）`);
    // 掀到底（约 103°）靠后仰立住：越出占位的部分必须高于盒顶，不碰同高的后邻盒
    const zone = M.Manifold.cube([W + 20, 60, zRim + 2.5]).translate([-W / 2 - 10, D / 2 + 0.25, 0]);
    const v103 = inter(at(103), zone);
    ok(v103 < 0.01, `${tag} 掀到 103° 后仰部分不碰同高后邻盒  ${v103.toFixed(3)}`);
    const core = box.intersect(M.Manifold.cube([W - 8, D - 24, 2], true).translate([0, -6, zRim - 1]));
    const g = core.minGap(at(0), 1);
    ok(g < 0.06, `${tag} 盖底 ↔ 隔板顶 ${g.toFixed(3)} mm（贴合密封）`);
    const f = hingeFrame(W, D, zRim);
    const pin = M.Manifold.cylinder(W + 4, 0.875, 0.875, 24).rotate([0, 90, 0]).translate([-W / 2 - 2, f.yA, f.zA]);
    ok(inter(box, pin) < 0.05 && inter(at(0), pin) < 0.05 && inter(at(60), pin) < 0.05, `${tag} ⌀1.75 销子穿过盒节与盖节（任意角度）`);
  });
}
console.log('盖面刻字（顶面朝下打：笔画粗、刻得深、字不粘连）');
gcScope(() => {
  // 3 mm 字、0.9 mm 笔画：固定字距时两个 H 粘成一团，按笔画加宽字距后分得开
  const parts = (o) => M.CrossSection.ofPolygons(textPolys('HH', { height: 3, stroke: 0.9, ...o }).polys, 'NonZero').decompose().length;
  ok(parts({}) === 1 && parts({ gap: 0.5 }) === 2, `字距随笔画加宽：HH 固定字距粘成 ${parts({})} 块，留 0.5 mm 后 ${parts({ gap: 0.5 })} 块`);
  const lid = MODULES.LD.build(M, normalize('LD', { gx: 2, gy: 1, text: 'R 0402' }), {}).model;
  const top = lid.boundingBox().max[2];
  const area = (dz) => lid.slice(top - dz).area();
  const groove = area(0.85) - area(0.75);
  ok(groove > 20 && Math.abs(area(0.85) - area(0.95)) < 0.5, `平顶盖刻字深 0.8 mm（0.75 mm 深处字槽 ${groove.toFixed(0)} mm²，0.85 mm 以下没有）`);
  const host = normalize('BX', { gx: 1, gy: 1, gz: 3, cols: 2, rows: 2, hinge: true, labels: ['10k', 'ME6211', 'CH32|V203', '750mA|PTC'] });
  const iss = MODULES.LD.textIssues({ ...normalize('LD', { gx: 1, gy: 1, style: 'hinge', text: 'IC' }), _host: host });
  ok(iss.length === 2 && /ME6211.*放不下.*\| 分两行/.test(iss.join()) && /750mA\|PTC.*看不清/.test(iss.join()), `翻盖标签太长会提醒：${iss.map((m) => m.split('，')[0]).join('；')}`);
  const iss2 = MODULES.LD.textIssues({ ...normalize('LD', { gx: 1, gy: 1, style: 'hinge', text: 'IC' }), _host: { ...host, labels: ['10k', 'ME|6211', 'CH32|V203', ''] } });
  ok(iss2.length === 0, '分两行（ME|6211）后不再提醒');
  ok(MODULES.LD.info(normalize('LD', { gx: 1, gy: 1, text: 'CH32V203C8T6 LQFP48' })).warnings.length === 1, '平顶盖刻字太长在 info 里提醒');
});
console.log('IKEA SKÅDIS 挂架（挂好不碰板、能插进去、拔不出来）');
for (const code of ['BP-2x2.K', 'BP-4x4.K', 'BP-6x3.MK']) {
  gcScope(() => {
    const p = normalize('BP', parseCode(code).params);
    const res = MODULES.BP.build(M, p, { code });
    const Wt = p.gx * 42 - 0.5, Dt = p.gy * 42 - 0.5;
    const xs = skadisXs(Wt);
    const cs = bracketCS(M, Dt);
    const board = boardGhost(M, Wt, Dt, xs, 8);
    const pitchOk = xs.every((x, i) => i === 0 || Math.abs((x - xs[i - 1]) % 40) < 1e-6);
    ok(res.extras?.[0]?.qty === xs.length && pitchOk, `${code} ${xs.length} 个挂架，间距都是 40 的倍数（${xs.join(', ')}）`);
    for (const x of xs) {
      const b = bracketAt(M, cs, x, Dt / 2 + SK.back);
      const hung = inter(b, board), onShelf = inter(b, res.model);
      // 插入：抬高 5.7–7.3 mm，从板前 12 mm 水平推到位
      let insert = 0;
      for (const lift of [5.7, 6.5, 7.3]) for (let dy = 12; dy >= 0; dy -= 1) insert = Math.max(insert, inter(b.translate([0, -dy, lift]), board));
      const pull = inter(b.translate([0, -3, 0]), board); // 不抬直接往前拔：应该被钩住
      ok(hung < 0.01 && onShelf < 0.05 && insert < 0.01 && pull > 1, `${code} x=${x} 挂好 ${hung.toFixed(3)} · 贴底板 ${onShelf.toFixed(3)} · 插入 ${insert.toFixed(3)} · 直接拔 ${pull.toFixed(1)} mm³（应 > 0）`);
    }
    const bb = res.extras[0].model.boundingBox();
    const L = Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]);
    if (p.gy <= 4) ok(L <= 180 - 16, `${code} 挂架平放长 ${L.toFixed(1)} mm，放得进 A1 mini`);
  });
}

console.log('分盘与 Bambu 导出');
{
  const box = (w, d, h, color) => ({
    positions: new Float32Array([-w / 2, -d / 2, 0, w / 2, -d / 2, 0, w / 2, d / 2, h, -w / 2, d / 2, h]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]), color,
  });
  const cols = ['#EFEBE3', '#F2D45C', '#8FB0D4', '#F2B6C0', '#D0533F', '#B9BEC4'];
  const objs = [];
  for (let i = 0; i < 14; i++) objs.push({ name: 'p' + i, ...box(83.5, 41.5, 20, cols[i % cols.length]) });
  objs.push({ name: 'plate', ...box(167.5, 167.5, 5, '#3A3D42') });
  for (const id of ['A1mini', 'P1S', 'H2D']) {
    const pr = PRINTERS.find((q) => q.id === id);
    const a = arrange(objs, pr);
    const rect = a.map((o) => {
      const [px, py] = a.plateOrigin(o.plate);
      const P = o.positions;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < P.length; k += 3) { x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); y0 = Math.min(y0, P[k + 1]); y1 = Math.max(y1, P[k + 1]); }
      return { k: o.plate, x0: x0 + o.offset[0] - px, x1: x1 + o.offset[0] - px, y0: y0 + o.offset[1] - py, y1: y1 + o.offset[1] - py };
    });
    let outside = 0, overlap = 0, inEx = 0;
    for (const r of rect) {
      if (r.x0 < -1e-6 || r.y0 < -1e-6 || r.x1 > pr.bedW + 1e-6 || r.y1 > pr.bedD + 1e-6) outside++;
      if (pr.exclude && r.x0 < pr.exclude[0] && r.y0 < pr.exclude[1]) inEx++;
    }
    for (let i = 0; i < rect.length; i++) for (let j = i + 1; j < rect.length; j++) {
      const A = rect[i], B = rect[j];
      if (A.k === B.k && A.x0 < B.x1 - 1e-6 && B.x0 < A.x1 - 1e-6 && A.y0 < B.y1 - 1e-6 && B.y0 < A.y1 - 1e-6) overlap++;
    }
    const many = a.plateColors.filter((c) => c.length > 4).length;
    ok(!outside && !overlap && !inEx && !many, `${pr.name.padEnd(7)} ${objs.length} 件 → ${a.plates} 盘 · 出界 ${outside} · 重叠 ${overlap} · 禁放区 ${inEx} · 超 4 色 ${many}`);
    assignSlots(a, ['#9B9EA0', '#000000', '#C6001A', '#E8DBB7']);
    const slotsOk = a.plateSlots.every((pl) => new Set(pl.map((x) => x.slot)).size === pl.length && pl.every((x) => x.slot >= 1 && x.slot <= 4));
    const parts = splitPlates(a);
    const z = toBambu3MF(parts[0], { title: 't' });
    const txt = new TextDecoder().decode(z);
    ok(slotsOk && z[0] === 0x50 && z[1] === 0x4b && txt.includes('Metadata/model_settings.config') && !txt.includes('project_settings'),
      `${pr.name.padEnd(7)} 每盘耗材槽不重复；Bambu 3MF 一盘一个，不带 project_settings（${parts.length} 个文件）`);
  }
}

console.log('物料（立创订单导入 · 标签即物料）');
{
  // 拼一个和立创「订单详情」同结构的表：抬头里有收货信息，必须一个字都不进物料
  const head = ['序号', '商品编号', '品牌', '厂家型号', '封装 ', '商品名称', '订购数量（修改后）', '发货数量', '是否不发此货', '毛重（kg）', '商品单价', '商品金额', '关税', '实付单价', '实付金额'];
  const line = (i, id, brand, mpn, pkg, name, qty, amount) => [String(i), id, brand, mpn, pkg, name, `${qty}个`, `${qty}个`, null, '0.00001', '￥0.1/个', `￥${amount}`, '￥0.00', '￥0.1/个', `￥${amount}`];
  const rows = [
    ['客户编号：', 'TEST01', '立 创 商 城 订 单 详 情'], ['订单编号：', 'SO00000000001'], ['订单基本信息'],
    ['付款方式：', '微信支付', null, null, null, '下单日期：', '2026-01-02 03:04'],
    ['收 货 人：', '张测试', null, null, null, '公司名称：', '-'], ['联系手机：', '13800000000', null, null, null, '收货地址：', '测试路 1 号'],
    ['商品明细列表'], head,
    line(1, 'C25744', 'UNI-ROYAL(厚声)', '0402WGF1002TCE', '0402', '厚膜电阻 10kΩ ±1% 62.5mW 编带', 100, '0.53'),
    line(2, 'C19666', 'SAMSUNG(三星)', 'CL10A475KO8NNNC', '0603', '4.7uF ±10% 16V 编带', 10, '1.02'),
    line(3, 'C25503345', 'XINGLIGHT', 'XL-1005SURC', '0402', '0402分光红贴片式发光二极管 编带', 1300, '46.48'),
    line(4, 'C3001172', 'WCH(沁恒)', 'CH32V203C8T6', 'LQFP-48(7x7)', '基于RISC-V的32位微控制器，支持144MHz主频 托盘', 5, '26.62'),
    line(5, 'C9002', 'YXC', 'X322512MSB4SI', 'SMD3225-4P', 'YSX321SL 12MHZ 4P 3225 20PF 编带', 5, '2.71'),
    line(6, 'C32713270', 'hanxia', 'HX PZ2.54-1x4P ZZ', '插件,P=2.54mm', '1x4P 间距:2.54mm 方针 直插 袋装', 5, '0.94'),
    line(7, 'C135339', 'JDTfuse', 'ASMD1206-075', '1206', '6V 750MA 1206贴片自恢复保险丝 编带', 10, '2.65'),
  ];
  // 再塞 400 个长字符串，让共享字符串表超过一条记录、拆进 CONTINUE
  const filler = Array.from({ length: 400 }, (_, i) => [`填充${i}`.padEnd(30, '中')]);
  const bytes = makeXls([{ name: '订单', rows: [...rows, [], ...filler] }, { name: 'Sheet2', rows: [] }]);
  const sheets = readXls(bytes);
  ok(sheets.length === 2 && sheets[0].rows[8][1] === 'C25744' && sheets[0].rows[3][6] === '2026-01-02 03:04' && sheets[0].rows.at(-1)[0] === `填充399`.padEnd(30, '中'),
    `readXls：复合文档 + BIFF8 + 跨 CONTINUE 的共享字符串（${bytes.length} 字节，${sheets[0].rows.length} 行）`);
  const o = parseLcscOrder(sheets);
  const by = Object.fromEntries(o.items.map((m) => [m.id, m]));
  ok(o.order === 'SO00000000001' && o.date === '2026-01-02' && o.items.length === 7, `订单号 ${o.order}，日期 ${o.date}，${o.items.length} 种`);
  const want = { C25744: ['R', '10k'], C19666: ['C', '4u7'], C25503345: ['LED', 'RED'], C3001172: ['U', 'CH32V203'], C9002: ['Y', '12M'], C32713270: ['J', '1X4P'], C135339: ['F', '750mA'] };
  const bad = Object.entries(want).filter(([id, [c, v]]) => by[id]?.cat !== c || by[id]?.value !== v);
  ok(!bad.length, `种类和标签值都猜对（MCU 描述里的 144MHz 不算晶振）${bad.length ? '  ✗ ' + bad.map(([id]) => `${id}=${by[id]?.cat}/${by[id]?.value}`).join(' ') : ''}`);
  ok(Math.abs(o.total - 80.95) < 0.005 && Math.abs(by.C25503345.price * 1300 - 46.48) < 0.005, `单价 = 实付金额 ÷ 数量，合计 ¥${o.total} 和订单对得上`);
  const txt = JSON.stringify(o);
  ok(!/张测试|13800000000|测试路|TEST01/.test(txt), '收货人、电话、地址、客户编号都没有进物料');
  // 合并 + 按标签自动放
  const proj = { name: 't', items: [
    { id: 'p', code: 'BP-4x2' },
    { id: 'r', code: 'BX-1x1x2-2x2.H', at: [0, 0], name: '电阻 0402', params: { labels: ['4k7', '10k', '', ''] } },
    { id: 'u', code: 'BX-1x1x2-2x2.H', at: [1, 0], params: { labels: ['CH32|V203', '', '', ''] } },
    { id: 'c', code: 'BX-2x1x2-3x1', at: [2, 0], params: { labels: ['1u', '4u7|0603', '22u'] } },
  ] };
  const laid = layout(proj);
  const r1 = mergeMaterials([], o.items, { projects: ['LED 徽章'] });
  const placed = autoPlace(r1.list, laid);
  const at = (id) => locOf(r1.list.find((m) => m.id === id), laid);
  ok(placed === 3 && at('C25744') === 'A·A1-2' && at('C3001172') === 'A·B1-1' && at('C19666') === 'A·C1-2' && !at('C9002'),
    `自动放置 ${placed} 种：10k → ${at('C25744')}，CH32|V203 → ${at('C3001172')}，4u7|0603 → ${at('C19666')}；没标签的不放`);
  const r2 = mergeMaterials(r1.list, o.items.slice(0, 1), { projects: ['小车'] });
  const m10k = r2.list.find((m) => m.id === 'C25744');
  ok(r2.added === 0 && r2.merged === 1 && m10k.qty === 200 && m10k.projects.join() === 'LED 徽章,小车' && m10k.in === 'r', '同一立创编号再导入：数量累加、项目并入、位置保留');
  const f = filterMaterials(r2.list, { cats: new Set(['R', 'C']), project: '小车' }, laid);
  ok(f.length === 1 && f[0].id === 'C25744' && filterMaterials(r2.list, { q: 'A·B1' }, laid)[0]?.id === 'C3001172', '按种类 + 项目筛选、按位置码搜索');
  const st = materialStats(r2.list);
  ok(st.total.kinds === 7 && st.cats.find((c) => c.key === 'R').qty === 200 && st.projects[0].key === 'LED 徽章', `统计：${st.total.kinds} 种 ${st.total.qty} 件 ¥${st.total.amount.toFixed(2)}`);
  const clash = [...r2.list.map(normMaterial), { id: 'X1', cat: 'X', in: 'r', cell: 2 }, { id: 'X2', cat: 'X', in: 'gone', cell: 1 }, { id: 'X3', cat: 'X', in: 'r', cell: 9 }];
  const w = materialWarnings(clash, laid).map((x) => x.id).sort().join();
  ok(w === 'X1,X2,X3', `位置检查：同格两种、零件不存在、分格超出都报出来（${w}）`);
  const moved = r2.list.map((m) => ({ ...m, ...(m.id === 'C25744' ? { in: 'gone', cell: 1 } : {}) }));
  ok(autoPlace(moved, laid) === 1 && locOf(moved.find((m) => m.id === 'C25744'), laid) === 'A·A1-2', '盒子删了的物料重新按标签放回去');
  // 标签即物料：写了标签、没登记的格子也算物料（数量未知），填了数量就登记
  const reg2 = r2.list.map(normMaterial);
  const slots = inventory(reg2, laid).filter((m) => m.slot);
  const sl = slots.map((m) => `${m.cat}:${m.value}:${m.pkg || ''}@${locOf(m, laid)}`).join(' ');
  ok(sl === 'R:4k7:0402@A·A1-1 C:1u:@A·C1-1 C:22u:@A·C1-3', `只写了标签的格子列成物料，种类按值猜、封装按盒名猜（${sl}）`);
  const made = registerSlot(slots[0], { qty: 30 });
  const inv2 = inventory([...reg2, made], laid);
  ok(made.in === 'r' && made.cell === 1 && made.qty === 30 && !made.slot && /^M/.test(made.id) && inv2.filter((m) => m.slot).length === 2 && inv2.length === 10,
    `登记后变成正式物料 ${made.id}，那一格不再重复列出（共 ${inv2.length} 种）`);
  const g = [['100n', '阻容 0805', 'C'], ['10k', '阻容 0805', 'R'], ['12M', '晶振', 'Y'], ['750mA', '电阻 0402', 'F'], ['RED', '', 'LED'], ['SS34', '杂项', 'D'], ['CH32V203', '芯片', 'U'], ['FUSE', '杂项', 'F']]
    .filter(([v, t, c]) => guessCat(splitLabel(v).value, t, splitLabel(v).kind) !== c);
  ok(!g.length && splitLabel('4u7|0603').pkg === '0603' && splitLabel('CH32|V203').value === 'CH32V203' && splitLabel('750mA|PTC').kind === 'PTC',
    `按标签猜种类、拆两行标签${g.length ? '  ✗ ' + g.map(([v, t]) => `${v}@${t}=${guessCat(v, t)}`).join(' ') : ''}`);
  const sum = shelfSummary({ ...proj, materials: reg2 }, laid);
  ok(sum.letter === 'A' && sum.boxes === 3 && sum.kinds === 10 && sum.registered === 7, `收纳概况：${sum.boxes} 个盒子、${sum.kinds} 种物料（${sum.registered} 种有数量）`);
  const round = JSON.parse(stringifyProject({ ...proj, materials: r2.list.map(normMaterial) }));
  ok(round.materials.length === 7 && round.items.length === 4 && round.materials[0].in === r2.list[0].in, '项目文件读写往返（零件 + 物料）');
}

console.log('\n配色 · 摊开 · 抽屉限高');
{
  // 调色板：全是拓竹官方 PLA 哑光 / 基础色，编号不重复
  const codes = new Set(PALETTE.map((c) => c.code));
  ok(PALETTE.length >= 50 && codes.size === PALETTE.length && PALETTE.every((c) => /^#[0-9A-F]{6}$/.test(c.hex) && /^PLA (Matte|Basic)$/.test(c.line) && String(c.code).startsWith(c.line === 'PLA Matte' ? '11' : '10')),
    `调色板 ${PALETTE.length} 色，都是官方 PLA Matte / Basic 色号`);
  const themeHex = THEMES.flatMap((t) => [t.plate, t.body, t.lid, t.tape, ...Object.values(t.cats)]);
  ok(themeHex.every((h) => officialColor(h)), `${THEMES.length} 个配色主题只用官方色`);
  ok(nearestOfficial('#F2D45C').name === '柠檬黄' && nearestOfficial('#8FD3B6').line && nearestOfficial('#000000').hex === '#000000', '旧颜色换成最接近的官方色（#F2D45C → 柠檬黄）');

  const proj = { name: 't', items: [
    { id: 'p', code: 'BP-4x3', params: { letter: 'D', dh: 45 } },
    { id: 'r', code: 'BX-2x1x3-4x2', at: [0, 0], name: '电阻 0603', params: { labels: ['10k', '4k7', '1k', '100R'] } },
    { id: 'c', code: 'BX-2x1x3-3x1', on: 'r', params: { labels: ['100n', '1u', '10u'] } },
    { id: 'cl', code: 'LD-2x1', on: 'c' },
    { id: 'k', code: 'BX-1x1x2', on: 'c' },
    { id: 'h', code: 'BX-2x2x3.H', at: [2, 0], params: { labels: ['RED'] } },
    { id: 'hl', code: 'LD-2x2.H', on: 'h' },
    { id: 't', code: 'TP-1x2x2', at: [0, 1] },
    { id: 'tl', code: 'LD-1x2', on: 't' },
  ] };
  const laid = layout(proj);
  // 配色：盖子按盒里物料种类，编带架的盖子用 tape 色
  const items = structuredClone(proj.items);
  applyTheme(items, laid, [], 'classic');
  const col = Object.fromEntries(items.map((i) => [i.id, i.color]));
  const T = THEMES[0];
  ok(col.p === T.plate && col.r === T.body && col.cl === T.cats.C && col.hl === T.cats.LED && col.tl === T.tape, `「经典」：底板 ${col.p}、电容盒盖 ${col.cl}、LED 盒盖 ${col.hl}、编带架盖 ${col.tl}`);
  const legacy = [{ color: '#F2D45C' }, { color: '#FFFFFF' }];
  ok(snapToOfficial(legacy) === 1 && legacy[0].color === '#F7D959', '非官方色一键换成官方色，官方色不动');

  // 抽屉限高：r 上叠 c（带盖）再叠 k，超过 45 mm 报出来；去掉限高就不报
  const hw = projectWarnings(laid, proj).filter((w) => w.kind === 'height');
  ok(hw.length === 1 && /D·A1/.test(hw[0].msg), `叠放超高提醒：${hw[0]?.msg}`);
  const p2 = structuredClone(proj); p2.items[0].params.dh = 0;
  ok(!projectWarnings(layout(p2), p2).some((w) => w.kind === 'height'), '限高 0 = 不检查');

  // 摊开：叠着的盒子挪到底板右边，不重叠、位置码不变；盖子和叠在上面的跟着走
  const sp = spreadLayout(proj, laid);
  const by = Object.fromEntries(sp.laid.map((i) => [i.id, i]));
  const plate = by.p.size;
  const ground = sp.laid.filter((i) => i.type !== 'BP' && !i.on);
  ok(by.c.moved && by.k.moved && !by.c.on && by.c.at[0] > plate.gx && by.k.at[0] > plate.gx && by.c.pos.z === 0, `叠着的 2 个盒子挪到底板旁边（${by.c.at}、${by.k.at}）`);
  ok(!overlaps(ground).length && by.c.address === 'D·A1↑' && by.cl.on === 'c' && Math.abs(by.cl.pos.x - by.c.pos.x) < 1e-6, '摊开后不重叠，位置码保持原样，盖子跟着盒子');
  ok(sp.cols > plate.gx && sp.rows >= plate.gy && by.r.pos.x === laid.find((i) => i.id === 'r').pos.x, `底板上的不动，摊开范围 ${sp.cols}×${sp.rows} 格`);

  // 整套叠放：盒子正面刻位置码 + 盖面标题；顶面不齐平要提醒
  const sp2 = { name: 's', items: [
    { id: 'p', code: 'BP-3x1', params: { letter: 'B', stack: true } },
    { id: 'a', code: 'BX-1x1x3-2x2.H', at: [0, 0], name: '电阻 0402' },
    { id: 'al', code: 'LD-1x1.H', on: 'a', params: { text: 'R 0402' } },
    { id: 'b', code: 'BX-1x1x3.H', at: [1, 0], name: '芯片' },
    { id: 'c', code: 'BX-1x1x3.H', at: [2, 0], params: { front: 'code' } },
  ] };
  const L2 = layout(sp2);
  const fr = Object.fromEntries(L2.map((i) => [i.id, i.bparams._front]));
  ok(fr.a === 'B·A1 R 0402' && fr.b === 'B·B1' && fr.c === undefined, `整套叠放：正面刻「${fr.a}」「${fr.b}」，指定刻栗格码的不变`);
  const fm = MODULES.BX.build(M, L2.find((i) => i.id === 'a').bparams, { code: 'BX 1x1x3-2x2.H' }).model;
  const fm0 = MODULES.BX.build(M, { ...L2.find((i) => i.id === 'a').bparams, _front: undefined }, { code: '' }).model;
  ok(!fm.isEmpty() && fm.genus() >= 0 && fm.volume() < fm0.volume() - 1, `正面刻字是流形，刻进去 ${(fm0.volume() - fm.volume()).toFixed(1)} mm³`);
  ok(!projectWarnings(L2, sp2).some((w) => w.kind === 'stack'), '顶面齐平不提醒');
  const sp3 = structuredClone(sp2); sp3.items[3].code = 'BX-1x1x2.H';
  const sw = projectWarnings(layout(sp3), sp3).find((w) => w.kind === 'stack');
  ok(sw && /16(\.0)? \/ 23/.test(sw.msg), `顶面高低不一会提醒：${sw?.msg}`);
}

console.log(fail ? `\n${fail} 项失败` : '\n全部通过');
process.exit(fail ? 1 : 0);
