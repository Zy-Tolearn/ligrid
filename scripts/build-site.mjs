// 组装分享站 site/：官方模型的预览图和清单数据，外加页面要用的公共素材
//   node scripts/build-site.mjs
// 生成（都可以重新生成，不进仓库）：
//   site/gallery/<名>.json        项目文件原样（给下载、给 Claude 读）
//   site/gallery/<名>.png         预览图（透明底）；<名>-top.png 顶视
//   site/gallery/parts/<id>.png   单件预设缩略图（2 倍）
//   site/gallery/index.json       清单；index.js 是同一份数据的 <script> 版（页面直接双击打开也能用）
//   site/skill.md                 由 site/skill.src.md 填上仓库和网站地址
//   site/assets/                  字体、图标、界面截图
// 仓库和网站地址：GitHub Actions 里自动取 GITHUB_REPOSITORY；本地没有这个变量时用下面的占位值。
// 用了自定义域名就设 LIGRID_SITE_URL。
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import Module from 'manifold-3d';
import { initManifold, buildMesh } from '../src/core/index.js';
import { layout, overlaps, projectWarnings } from '../src/core/scene.js';
import { cellsOf } from '../src/core/materials.js';
import { printerOf, colorName } from '../src/core/constants.js';
import { PRESETS } from '../src/core/presets.js';
import { renderRGBA, encodePNG } from '../src/node/render.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(ROOT, ...p);
const SITE = at('site'), GAL = at('site/gallery'), ASSETS = at('site/assets');
for (const d of [GAL, ASSETS]) fs.mkdirSync(d, { recursive: true });

const REPO = process.env.GITHUB_REPOSITORY || 'Zy-Tolearn/ligrid';
const [OWNER, NAME] = REPO.split('/');
const URL_ = (process.env.LIGRID_SITE_URL || `https://${OWNER.toLowerCase()}.github.io/${NAME}/`).replace(/\/*$/, '/');

// 官方模型：examples/ 里的每个项目。视角按收纳的形状挑（洞洞板层板从侧前方看）
const VIEW = { 'skadis-wall': { az: 34, el: 24 } };
const BOXES = ['BX', 'CU', 'TP'];

const M = await initManifold(Module);
const kits = [];
for (const f of fs.readdirSync(at('examples')).filter((n) => n.endsWith('.json')).sort()) {
  const slug = f.replace(/\.json$/, '');
  const text = fs.readFileSync(at('examples', f), 'utf8');
  const proj = JSON.parse(text);
  const laid = layout(proj);
  // 官方模型必须过检查：有重叠、超出底板、放不进热床就停
  const bad = [...overlaps(laid).map(([a, b]) => `占位重叠：${a} ↔ ${b}`), ...projectWarnings(laid, proj).filter((w) => w.kind !== 'text').map((w) => w.msg)];
  if (bad.length) { console.error(`✗ ${f}\n  ${bad.join('\n  ')}`); process.exit(1); }

  const meshes = laid.filter((it) => !it.hidden).map((it) => {
    const r = buildMesh(M, it.type, it.bparams);
    return { positions: r.positions, indices: r.indices, color: it.color, offset: [it.pos.x, it.pos.y, it.pos.z] };
  });
  const shot = (view, name) => fs.writeFileSync(path.join(GAL, name), encodePNG(renderRGBA(meshes, { width: 1200, height: 840, view, transparent: true, flat: true, pad: 0.05 })));
  shot(VIEW[slug] || { az: 32, el: 34 }, `${slug}.png`);
  shot('top', `${slug}-top.png`);
  fs.writeFileSync(path.join(GAL, f), text);

  const plate = laid.find((it) => it.type === 'BP');
  const boxes = laid.filter((it) => BOXES.includes(it.type));
  const cells = boxes.flatMap((it) => cellsOf(it));
  const pr = printerOf(proj);
  const colors = [...new Set(laid.filter((it) => !it.hidden).map((it) => it.color.toUpperCase()))];
  kits.push({
    slug, name: proj.name || slug, note: proj.note || '',
    printer: { id: pr.id, name: pr.name, bed: `${pr.bedW}×${pr.bedD}` },
    plate: plate?.code || '', hang: plate?.params.mount === 'skadis',
    counts: { boxes: boxes.length, lids: laid.filter((it) => it.type === 'LD').length, cells: cells.length, labels: cells.filter((c) => c.label).length },
    hinge: boxes.some((it) => it.params.hinge),
    colors: colors.map((hex) => ({ hex, name: colorName(hex) })),
    parts: laid.filter((it) => !it.hidden).map((it) => ({ addr: it.address, code: it.code, type: it.type, name: it.name, color: it.color.toUpperCase() })),
  });
  console.log(`✓ ${slug.padEnd(16)} ${String(laid.length).padStart(2)} 件 · ${cells.length} 格 · ${pr.name}`);
}

// 单件预设：沿用组件库缩略图的画法，出 2 倍图
execFileSync(process.execPath, [at('scripts/thumbs.mjs'), '--out', path.join(GAL, 'parts'), '--scale', '2'], { cwd: ROOT, stdio: 'ignore' });
const parts = PRESETS.map((p) => ({ id: p.id, group: p.group, name: p.name, code: p.code, lid: p.lid?.code || '' }));
console.log(`✓ 单件预设 ${parts.length} 个`);

const index = { repo: REPO, url: URL_, kits, parts };
fs.writeFileSync(path.join(GAL, 'index.json'), JSON.stringify(index, null, 1));
fs.writeFileSync(path.join(GAL, 'index.js'), `window.LIGRID_GALLERY = ${JSON.stringify(index)};\n`);

// skill.md：Claude 读的那一页
const skill = fs.readFileSync(path.join(SITE, 'skill.src.md'), 'utf8').replaceAll('{{repo}}', REPO).replaceAll('{{site}}', URL_);
fs.writeFileSync(path.join(SITE, 'skill.md'), skill);
console.log(`✓ skill.md（仓库 ${REPO} · 网站 ${URL_}）`);

// 公共素材：站点自己带一份，部署时 site/ 整个目录就是网站根
const copy = (from, to) => fs.copyFileSync(at(from), path.join(ASSETS, to));
copy('app/fonts/Geist-Variable.woff2', 'Geist-Variable.woff2');
copy('app/fonts/GeistMono-Variable.woff2', 'GeistMono-Variable.woff2');
copy('app/fonts/OFL.txt', 'OFL.txt');
copy('app/logo-mark.svg', 'logo-mark.svg');
copy('docs/images/hero.png', 'app-light.png');
copy('docs/images/hero-dark.png', 'app-dark.png');
for (const f of ['feat-mats.jpg', 'feat-mats-dark.jpg', 'feat-plates.png']) copy(`docs/images/${f}`, f);
console.log(`→ ${path.relative(process.cwd(), SITE) || SITE}`);
