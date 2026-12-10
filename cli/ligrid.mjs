#!/usr/bin/env node
// 栗格 LiGrid 命令行
//   node cli/ligrid.mjs build BX-2x1x3-4x2 --labels "10k,4k7,100n,1u" --preview
//   node cli/ligrid.mjs project projects/smd-a.json
//   node cli/ligrid.mjs info TP-2x2x2-8
//   node cli/ligrid.mjs schema BX
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Module from 'manifold-3d';
import { initManifold, buildMesh, parseCode, normalize, formatCode, info, MODULES, TYPES, SYS } from '../src/core/index.js';
import { layout, normItem, overlaps, projectWarnings, stringifyProject, defaultColor } from '../src/core/scene.js';
import { THEMES, themeOf, applyTheme, snapToOfficial, nearestOfficial } from '../src/core/themes.js';
import { readXls } from '../src/core/xls.js';
import { CATS, catOf, parseLcscOrder, mergeMaterials, autoPlace, normMaterial, locOf, filterMaterials, materialStats, materialsCSV, materialWarnings, inventory } from '../src/core/materials.js';
import { printerOf, PALETTE, officialColor, colorName } from '../src/core/constants.js';
import { toSTL, to3MF, toBambu3MF, arrange, assignSlots, splitPlates } from '../src/core/export.js';
import { readBambuPrefs, openInBambu } from '../src/node/bambu.js';
import { renderSheet, encodePNG } from '../src/node/render.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const cmd = argv[0];
const args = { _: [] };
for (let i = 1; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) {
    const k = a.slice(2);
    const nx = argv[i + 1];
    if (nx === undefined || nx.startsWith('--')) args[k] = true;
    else { args[k] = args[k] !== undefined ? [].concat(args[k], nx) : nx; i++; }
  } else args._.push(a);
}

const usage = `栗格 LiGrid 命令行

  build   <栗格码|零件.json>  生成单个零件
          --labels "10k,4k7,…"   分格标签（BX，按小键盘顺序：前排左起为 1）
          --set key=value         覆盖任意参数，可重复（如 --set scoop=0 --set wall=1.6）
          --text "…"              盖子顶面刻字（LD）
          --out <目录>            默认 out/
          --format 3mf|stl|both   默认 both
          --preview               同时输出预览 PNG
          --name <文件名>

  project <项目.json>         整个项目：每个零件 STL + 合并 3MF + Bambu Studio 项目 + 装配预览图
          --open [N]              生成后用 Bambu Studio 打开第 N 盘（默认 1）
  preview <栗格码|零件.json|项目.json>  只出预览图（--views iso,top,front,iso2）
  info    <栗格码>            打印尺寸、分格、警告
  schema  [类型]              列出参数（BX LD TP BP CU）
  check   <项目.json>         检查项目：栗格码、占位冲突、热床尺寸、物料位置

  import  <立创订单.xls> <项目.json>  把订单里的物料并进项目（同编号累加数量），按分格标签自动放好
          --project "LED 徽章"     归入哪个项目（可写多个，逗号分隔）
          --no-place              只导入，不自动放
  bom     <项目.json>         物料表：登记过的物料 + 写了标签的格子，按种类分组，带位置码、数量、金额
          --cat R,C  --project 名称  --q 关键词  --csv 导出.csv
          --place                 先把还没放的物料按分格标签放好（改了标签之后用）
          --registered            只列登记过的（不列只写了标签的格子）
  where   <关键词>            在 projects/ 所有收纳里找东西放在哪（值、型号、立创编号、标签都行）

  theme   <项目.json> [主题]  配色主题（拓竹官方 PLA）：底板、盒身、按盒里物料种类给盖子配色
                              不写主题 = 列出可选主题和这套现在用的耗材色
          --official              不换主题，只把不是官方色的零件换成最接近的官方色
`;

function readSpec(src) {
  if (/\.json$/i.test(src) && fs.existsSync(src)) return JSON.parse(fs.readFileSync(src, 'utf8'));
  const { type, params } = parseCode(src);
  return { type, params };
}
function applyOverrides(spec) {
  const p = { ...(spec.params || {}) };
  if (args.labels) p.labels = String(args.labels).split(/[,，]/).map((s) => s.trim());
  if (args.text) p.text = String(args.text);
  for (const kv of [].concat(args.set || [])) {
    const [k, ...rest] = String(kv).split('=');
    let v = rest.join('=');
    if (v === 'true') v = true; else if (v === 'false') v = false;
    else if (v !== '' && !isNaN(Number(v))) v = Number(v);
    else if (/^[[{]/.test(v)) v = JSON.parse(v);
    p[k] = v;
  }
  return { ...spec, params: p };
}
const outDir = () => { const d = path.resolve(ROOT, args.out || 'out'); fs.mkdirSync(d, { recursive: true }); return d; };
const safe = (s) => String(s).replace(/[\\/:*?"<>|\s]+/g, '_');
const rel = (f) => path.relative(process.cwd(), f) || f;

async function M() { return initManifold(Module); }

async function cmdBuild() {
  const src = args._[0];
  if (!src) return console.log(usage);
  const spec = applyOverrides(readSpec(src));
  const it = normItem(spec);
  const m = await M();
  const r = buildMesh(m, it.type, it.params);
  const dir = outDir();
  const base = safe(args.name || r.code);
  const fmt = args.format || 'both';
  const files = [];
  if (fmt === 'stl' || fmt === 'both') { const f = path.join(dir, base + '.stl'); fs.writeFileSync(f, toSTL(r.print.positions, r.print.indices, r.code)); files.push(f); }
  if (fmt === '3mf' || fmt === 'both') { const f = path.join(dir, base + '.3mf'); fs.writeFileSync(f, to3MF([{ name: r.code, ...r.print, color: it.color }], { title: r.code })); files.push(f); }
  if (args.preview) {
    const f = path.join(dir, base + '.png');
    fs.writeFileSync(f, encodePNG(renderSheet([{ positions: r.positions, indices: r.indices, color: it.color }], String(args.views || 'iso,top').split(','), { width: 720, height: 520 })));
    files.push(f);
  }
  const i = info(it.type, it.params);
  console.log(`✓ ${r.code}  ${i.size.map((v) => v.toFixed(1)).join(' × ')} mm  体积 ${(r.volume / 1000).toFixed(1)} cm³  ${r.ms}ms`);
  for (const l of i.lines) console.log(`  · ${l}`);
  for (const w of i.warnings) console.log(`  ⚠ ${w}`);
  for (const f of files) console.log(`  → ${rel(f)}`);
  console.log(`  参数 ${JSON.stringify(compact(it.type, it.params))}`);
}

// 只保留与默认不同的参数，便于写回 JSON
function compact(type, params) {
  const def = normalize(type, {});
  const out = {};
  for (const [k, v] of Object.entries(params)) if (JSON.stringify(v) !== JSON.stringify(def[k])) out[k] = v;
  return out;
}

async function buildProject(file) {
  const proj = JSON.parse(fs.readFileSync(file, 'utf8'));
  const laid = layout(proj);
  const m = await M();
  const meshes = [];
  for (const it of laid) {
    const r = buildMesh(m, it.type, it.bparams);
    meshes.push({ it, r });
  }
  return { proj, laid, meshes };
}

async function cmdProject() {
  const file = args._[0];
  if (!file) return console.log(usage);
  const { proj, laid, meshes } = await buildProject(file);
  const dir = path.join(outDir(), safe(proj.name || path.basename(file, '.json')));
  fs.mkdirSync(dir, { recursive: true });
  const printObjs = [];
  for (const { it, r } of meshes) {
    if (it.hidden) continue;
    const nm = `${it.address.replace('·', '-')}_${r.code}`;
    fs.writeFileSync(path.join(dir, safe(nm) + '.stl'), toSTL(r.print.positions, r.print.indices, r.code));
    printObjs.push({ name: `${it.address} ${r.code}${it.name ? ' ' + it.name : ''}`, ...r.print, color: it.color });
    console.log(`✓ ${it.address.padEnd(8)} ${r.code.padEnd(16)} ${(r.volume / 1000).toFixed(1).padStart(6)} cm³`);
    // 附带打印件（如洞洞板挂架）：单独一个 STL，3MF 里按数量放齐
    for (const e of r.extras || []) {
      fs.writeFileSync(path.join(dir, safe(`${nm}_${e.name}_x${e.qty}`) + '.stl'), toSTL(e.positions, e.indices, e.name));
      for (let q = 0; q < e.qty; q++) printObjs.push({ name: `${it.address} ${e.name} ${q + 1}`, short: it.address + e.name.replace(/^洞洞板/, ''), positions: e.positions, indices: e.indices, color: it.color });
      console.log(`  ${''.padEnd(8)} + ${e.name} × ${e.qty}`);
    }
  }
  // 合并 3MF：按热床分盘排布
  const f3 = path.join(dir, safe(proj.name || 'project') + '.3mf');
  const pr = printerOf(proj);
  const packed = arrange(printObjs, pr);
  fs.writeFileSync(f3, to3MF(packed, { title: proj.name }));
  // Bambu Studio：每盘一个文件，耗材槽按 Bambu 里当前装的耗材颜色就近配对
  const prefs = readBambuPrefs();
  assignSlots(packed, prefs?.filaments);
  const base = safe(proj.name || 'project');
  const bambuFiles = splitPlates(packed).map((pl) => {
    const f = path.join(dir, packed.plates > 1 ? `${base}_第${pl.index + 1}盘.bambu.3mf` : `${base}.bambu.3mf`);
    fs.writeFileSync(f, toBambu3MF(pl, { title: `${proj.name || base} · 第 ${pl.index + 1} 盘`, app: prefs?.version }));
    return f;
  });
  const png = path.join(dir, 'preview.png');
  fs.writeFileSync(png, encodePNG(assembled(meshes, ['iso', 'top'])));
  console.log(`  → ${rel(f3)}（${packed.plates} 盘 · ${pr.name} ${pr.bedW}×${pr.bedD} 热床）
  → ${bambuFiles.length > 1 ? rel(path.join(dir, base + '_第N盘.bambu.3mf')) + `（Bambu Studio，${bambuFiles.length} 个文件，一盘一个）` : rel(bambuFiles[0]) + '（Bambu Studio）'}
  → ${rel(png)}
  → ${rel(dir)}${path.sep}*.stl`);
  const cname = (c) => PALETTE.find((q) => q.hex.toUpperCase() === c)?.name || c;
  for (let k = 0; k < packed.plates; k++) {
    const slots = packed.plateSlots[k].map((s) => `${cname(s.color)}→${s.slot}${s.have && !s.match ? '(换料)' : ''}`).join(' ');
    const cnt = new Map();
    for (const o of packed.filter((q) => q.plate === k)) { const n = o.short || o.name.split(' ')[0]; cnt.set(n, (cnt.get(n) || 0) + 1); }
    console.log(`    第 ${k + 1} 盘 [${slots}]：${[...cnt].map(([n, c]) => (c > 1 ? `${n}×${c}` : n)).join('  ')}`);
  }
  if (prefs?.printer && prefs.printer !== pr.id) console.log(`  ⚠ Bambu Studio 当前选的是 ${prefs.machine}，项目是 ${pr.name}；打开后请在 Bambu 里切换打印机，分盘才对得上`);
  if (args.open) { const k = Math.max(1, Math.min(bambuFiles.length, Number(args.open) || 1)); const r = await openInBambu(bambuFiles[k - 1]); console.log(r.via === 'bambu' ? `  ↗ 已用 Bambu Studio 打开` : '  ↗ 已交给系统默认程序打开'); }
  const ov = overlaps(laid);
  for (const [a, b] of ov) console.log(`  ⚠ 占位重叠：${a} ↔ ${b}`);
}

function assembled(meshes, views, explode = 0) {
  const list = meshes.filter(({ it }) => !it.hidden).map(({ it, r }) => ({
    positions: r.positions, indices: r.indices, color: it.color,
    offset: [it.pos.x, it.pos.y, it.pos.z + (it.type === 'LD' ? explode : 0)],
  }));
  return renderSheet(list, views, { width: 760, height: 560 });
}

async function cmdPreview() {
  const src = args._[0];
  if (!src) return console.log(usage);
  const views = String(args.views || 'iso,top').split(',');
  let img;
  const asJson = /\.json$/i.test(src) && JSON.parse(fs.readFileSync(src, 'utf8'));
  if (asJson && asJson.items) {
    const { meshes } = await buildProject(src);
    img = assembled(meshes, views, args.explode ? 12 : 0);
  } else {
    const it = normItem(applyOverrides(readSpec(src)));
    const r = buildMesh(await M(), it.type, it.params);
    img = renderSheet([{ positions: r.positions, indices: r.indices, color: it.color }], views, { width: 720, height: 520 });
  }
  const f = path.resolve(args.out && /\.png$/i.test(args.out) ? args.out : path.join(outDir(), safe(path.basename(src, '.json')) + '.png'));
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, encodePNG(img));
  console.log(`→ ${rel(f)}`);
}

function cmdInfo() {
  const spec = applyOverrides(readSpec(args._[0]));
  const it = normItem(spec);
  const i = info(it.type, it.params);
  console.log(`${i.code}  ${MODULES[it.type].name}`);
  console.log(`外形 ${i.size.map((v) => v.toFixed(2)).join(' × ')} mm`);
  for (const l of i.lines) console.log(`· ${l}`);
  for (const w of i.warnings) console.log(`⚠ ${w}`);
  console.log(JSON.stringify({ type: it.type, params: it.params }, null, 1));
}

function cmdSchema() {
  const list = args._[0] ? [args._[0].toUpperCase()] : TYPES;
  for (const t of list) {
    const mod = MODULES[t];
    console.log(`\n${t}  ${mod.name} / ${mod.en}\n  ${mod.desc}`);
    if (mod.flags) console.log(`  码尾标记：${Object.entries(mod.flags).map(([f, [k, v]]) => `.${f} = ${k}:${JSON.stringify(v)}`).join('  ')}`);
    for (const d of mod.params) {
      const range = d.type === 'select' ? d.options.map((o) => o[0]).join('|') : d.min != null ? `${d.min}–${d.max}` : '';
      console.log(`  ${d.key.padEnd(9)} ${d.type.padEnd(7)} ${String(JSON.stringify(d.def)).padEnd(10)} ${range.padEnd(12)} ${d.label}${d.unit ? '（' + d.unit + '）' : ''}${d.hint ? ' — ' + d.hint : ''}`);
    }
  }
}

function cmdCheck() {
  const proj = JSON.parse(fs.readFileSync(args._[0], 'utf8'));
  const laid = layout(proj);
  let bad = 0;
  for (const it of laid) {
    const i = info(it.type, it.params);
    console.log(`${it.address.padEnd(8)} ${it.code.padEnd(16)} ${i.size.map((v) => v.toFixed(1)).join('×')}`);
    for (const w of i.warnings) { console.log(`  ⚠ ${w}`); bad++; }
  }
  for (const [a, b] of overlaps(laid)) { console.log(`⚠ 占位重叠：${a} ↔ ${b}`); bad++; }
  for (const w of projectWarnings(laid, proj)) { console.log(`⚠ ${w.msg}`); bad++; }
  for (const w of materialWarnings((proj.materials || []).map(normMaterial), laid)) { console.log(`⚠ ${w.msg}`); bad++; }
  {
    const st = materialStats(inventory((proj.materials || []).map(normMaterial), laid));
    if (st.total.kinds) console.log(`物料 ${st.total.kinds} 种（${st.total.registered} 种记了数量，${st.total.slots} 种只写了标签）· ${st.total.qty} 件${st.total.registered ? ` · 已放 ${st.total.placed}/${st.total.registered}` : ''}`);
  }
  console.log(`打印机 ${printerOf(proj).name}（热床 ${printerOf(proj).bedW}×${printerOf(proj).bedD} mm）`);
  console.log(bad ? `${bad} 个提醒` : '✓ 没有问题');
}

// ── 物料 ──
const yuan = (v) => `¥${(+v || 0).toFixed(2)}`;
function matRow(m, laid) {
  const c = catOf(m.cat);
  const loc = locOf(m, laid) || '（未放）';
  if (m.slot) return `  ${loc.padEnd(9)} ${c.key.padEnd(3)} ${String(m.value || '').padEnd(9)} ${String(m.pkg || '').slice(0, 14).padEnd(14)} ${'—'.padStart(6)}  ${''.padStart(8)}  (标签)`;
  return `  ${loc.padEnd(9)} ${c.key.padEnd(3)} ${String(m.value || '').padEnd(9)} ${String(m.pkg || '').slice(0, 14).padEnd(14)} ${String(m.qty).padStart(6)}  ${yuan((+m.qty || 0) * (+m.price || 0)).padStart(8)}  ${m.id.padEnd(10)} ${(m.projects || []).join('/')}`;
}
function printStats(list) {
  const st = materialStats(list);
  console.log(`\n  ${st.total.kinds} 种${st.total.slots ? `（${st.total.slots} 种只写了标签）` : ''} · ${st.total.qty} 件 · ${yuan(st.total.amount)} · 已放 ${st.total.placed}/${st.total.registered}`);
  console.log('  种类  ' + st.cats.map((s) => `${catOf(s.key).name} ${s.kinds}`).join(' · '));
  console.log('  项目  ' + st.projects.map((s) => `${s.key === '-' ? '未归项目' : s.key} ${s.kinds} 种 ${yuan(s.amount)}`).join(' · '));
}
function writeProject(file, proj) { fs.writeFileSync(file, stringifyProject(proj)); }

// ligrid import 订单.xls 项目.json --project "LED 徽章"
function cmdImport() {
  const [src, file] = args._;
  if (!src || !file) throw new Error('用法：ligrid import <立创订单.xls> <项目.json> [--project 名称] [--no-place]');
  const order = parseLcscOrder(readXls(fs.readFileSync(src)));
  const proj = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { name: path.basename(file, '.json'), items: [] };
  const tags = [].concat(args.project || []).flatMap((s) => String(s).split(/[,，]/)).map((s) => s.trim()).filter(Boolean);
  const r = mergeMaterials((proj.materials || []).map(normMaterial), order.items, { projects: tags });
  const laid = layout(proj);
  const placed = args['no-place'] ? 0 : autoPlace(r.list, laid);
  proj.materials = r.list.map(normMaterial);
  writeProject(file, proj);
  console.log(`立创订单 ${order.order || '?'}（${order.date || '日期未知'}）${order.items.length} 种 · 实付 ${yuan(order.total)}`);
  console.log(`→ ${rel(file)}：新增 ${r.added} 种，合并 ${r.merged} 种，按标签自动放进分格 ${placed} 种`);
  for (const m of proj.materials) console.log(matRow(m, laid));
  printStats(proj.materials);
}

// ligrid bom 项目.json [--cat R,C] [--project 名称] [--q 关键词] [--csv 文件] [--place]
function cmdBom() {
  const file = args._[0];
  if (!file) throw new Error('用法：ligrid bom <项目.json> [--cat R,C] [--project 名称] [--q 关键词] [--csv 文件] [--place]');
  const proj = JSON.parse(fs.readFileSync(file, 'utf8'));
  const laid = layout(proj);
  const reg = (proj.materials || []).map(normMaterial);
  if (args.place) {
    const n = autoPlace(reg, laid);
    proj.materials = reg.map(normMaterial);
    writeProject(file, proj);
    console.log(`按分格标签放好 ${n} 种 → ${rel(file)}\n`);
  }
  // 物料 = 登记过的 + 只写了标签的格子；--registered 只看登记过的
  const all = args.registered ? reg : inventory(reg, laid);
  const cats = args.cat ? new Set(String(args.cat).toUpperCase().split(/[,，\s]+/)) : null;
  const list = filterMaterials(all, { q: args.q ? String(args.q) : '', cats, project: args.project ? String(args.project) : '' }, laid);
  for (const c of CATS) {
    const key = (m) => (locOf(m, laid) || '~').replace(/\d+/g, (d) => d.padStart(4, '0')); // 按位置码自然排序，没放的排最后
    const g = list.filter((m) => m.cat === c.key).sort((x, y) => key(x).localeCompare(key(y)));
    if (!g.length) continue;
    console.log(`${c.name} ${c.key}`);
    for (const m of g) console.log(matRow(m, laid));
  }
  printStats(list);
  if (args.csv) { const out = path.resolve(String(args.csv)); fs.writeFileSync(out, materialsCSV(list, laid)); console.log(`\n→ ${rel(out)}`); }
}

// ligrid where 关键词：在 projects/ 里所有项目找物料
function cmdWhere() {
  const q = args._.join(' ').trim();
  if (!q) throw new Error('用法：ligrid where <值 / 型号 / 立创编号>');
  const dir = path.resolve(args.dir || path.join(ROOT, 'projects'));
  let n = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    let proj;
    try { proj = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
    const laid = layout(proj);
    const hit = filterMaterials(inventory((proj.materials || []).map(normMaterial), laid), { q }, laid);
    if (!hit.length) continue;
    console.log(`${proj.name || f}（projects/${f}）`);
    for (const m of hit) console.log(matRow(m, laid));
    n += hit.length;
  }
  console.log(n ? `\n找到 ${n} 条` : `没找到「${q}」`);
}

// ligrid theme 项目.json [classic|bambu|morandi|night|mono] [--official]
function cmdTheme() {
  const [file, id] = args._;
  if (!file) throw new Error(`用法：ligrid theme <项目.json> [${THEMES.map((t) => t.id).join('|')}] [--official]`);
  const proj = JSON.parse(fs.readFileSync(file, 'utf8'));
  const laid = layout(proj);
  const used = () => {
    const n = new Map();
    for (const it of layout(proj)) n.set(it.color.toUpperCase(), (n.get(it.color.toUpperCase()) || 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).map(([c, k]) => {
      const o = officialColor(c);
      return o ? `${o.name}（${o.line.replace('PLA ', '')} ${c}）×${k}` : `${c}（非官方，最接近 ${nearestOfficial(c).name}）×${k}`;
    });
  };
  if (!id && !args.official) {
    console.log(`当前主题：${themeOf(proj.theme)?.name || '未设（新零件按「经典」配色）'}`);
    for (const t of THEMES) console.log(`  ${t.id.padEnd(8)} ${t.name.padEnd(4, '　')} 底板 ${colorName(t.plate)} · 盒身 ${colorName(t.body)} · ${t.note}`);
    console.log(`\n这套用的耗材色：\n  ${used().join('\n  ')}`);
    return;
  }
  let n, what;
  if (args.official && !id) { n = snapToOfficial(proj.items); what = '换成最接近的官方色'; }
  else {
    const t = themeOf(id) || THEMES.find((x) => x.name === id);
    if (!t) throw new Error(`没有这个主题：${id}（可选 ${THEMES.map((x) => `${x.id} ${x.name}`).join(' / ')}）`);
    n = applyTheme(proj.items, laid, (proj.materials || []).map(normMaterial), t);
    proj.theme = t.id;
    what = `配色「${t.name}」`;
  }
  // 和默认色一样的就不写 color（项目文件保持干净）；改了几个按实际颜色算
  for (const it of proj.items) { const l = laid.find((x) => x.id === it.id); if (l && it.color && it.color.toUpperCase() === defaultColor(l.type)) delete it.color; }
  const after = new Map(layout(proj).map((i) => [i.id, i.color.toUpperCase()]));
  n = laid.filter((i) => after.get(i.id) !== i.color.toUpperCase()).length;
  writeProject(file, proj);
  console.log(`${what}：改了 ${n} 个零件 → ${rel(file)}\n  ${used().join('\n  ')}`);
}

const table = { build: cmdBuild, project: cmdProject, preview: cmdPreview, info: cmdInfo, schema: cmdSchema, check: cmdCheck, import: cmdImport, bom: cmdBom, where: cmdWhere, theme: cmdTheme };
if (!table[cmd]) console.log(usage);
else {
  try { await table[cmd](); } catch (e) { console.error('✗', e.message); process.exit(1); }
}
