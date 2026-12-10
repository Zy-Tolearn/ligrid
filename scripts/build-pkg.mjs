// 打 Linux 安装包：dist/ligrid（build-exe 打出的单文件）→ .rpm + .deb
//   npm run build:pkg            （先打单文件，再打包；只能在 Linux 上跑）
//   node scripts/build-pkg.mjs rpm   只打 rpm
// 需要 nfpm（https://nfpm.goreleaser.com）：在 PATH 里，或者用环境变量 NFPM 指定路径。
// 装好以后：/usr/bin/ligrid、应用菜单里的「栗格 LiGrid」、图标；项目保存在 ~/.local/share/ligrid/projects（改名前装过的继续用 ~/.local/share/gewu）
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { drawLogo } from './logo.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const DIST = path.join(ROOT, 'dist');
const BIN = path.join(DIST, 'ligrid');
const STAGE = path.join(DIST, '.pkg');
const formats = process.argv.slice(2).filter((a) => ['rpm', 'deb'].includes(a));
const want = formats.length ? formats : ['rpm', 'deb'];

if (process.platform !== 'linux') { console.error('Linux 安装包只能在 Linux 上打（WSL 也行）'); process.exit(1); }
if (!fs.existsSync(BIN)) { console.error('没有 dist/ligrid：先运行 npm run build:exe'); process.exit(1); }
const arch = { x64: 'amd64', arm64: 'arm64' }[process.arch];
if (!arch) { console.error(`不支持的架构 ${process.arch}`); process.exit(1); }
const nfpm = process.env.NFPM || 'nfpm';
try { execFileSync(nfpm, ['--version'], { stdio: 'ignore' }); } catch {
  console.error('找不到 nfpm：https://nfpm.goreleaser.com/install/ （或用环境变量 NFPM 指定路径）');
  process.exit(1);
}

fs.rmSync(STAGE, { recursive: true, force: true });
fs.mkdirSync(STAGE, { recursive: true });

// 图标：hicolor 主题各尺寸 PNG
const SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
const icons = SIZES.map((s) => {
  const f = path.join(STAGE, `ligrid-${s}.png`);
  fs.writeFileSync(f, drawLogo(s));
  return { src: f, dst: `/usr/share/icons/hicolor/${s}x${s}/apps/ligrid.png`, file_info: { mode: 0o644 } };
});

// 应用菜单
const desktop = path.join(STAGE, 'ligrid.desktop');
fs.writeFileSync(desktop, `[Desktop Entry]
Type=Application
Version=1.0
Name=栗格 LiGrid
GenericName=Parametric Gridfinity storage
GenericName[zh_CN]=参数化收纳盒
Comment=Gridfinity-compatible parametric storage for SMD parts, ready to 3D print
Comment[zh_CN]=参数化 Gridfinity 收纳：贴片元件盒、翻盖、底板，直接出 3D 打印模型
Exec=ligrid
Icon=ligrid
Terminal=false
Categories=Graphics;3DGraphics;Engineering;
Keywords=gridfinity;3d;print;storage;smd;收纳;
`);

// nfpm 配置（YAML 是 JSON 的超集，直接写 JSON）
const conf = {
  name: 'ligrid',
  arch,
  platform: 'linux',
  version: pkg.version,
  release: '1',
  section: 'graphics',
  priority: 'optional',
  maintainer: '栗子工作室 Lzi <ligrid@users.noreply.github.com>',
  vendor: '栗子工作室 Lzi',
  license: pkg.license,
  description: '栗格 LiGrid 参数化 Gridfinity 收纳系统\n计数法（格 / 层 / 分）+ 栗格码 + 3D 界面，贴片元件盒、翻盖、底板直接出 3D 打印模型。\n运行 gewu 打开界面；项目保存在 ~/.local/share/ligrid/projects（改名前装过的继续用 ~/.local/share/gewu）。',
  contents: [
    { src: BIN, dst: '/usr/bin/ligrid', file_info: { mode: 0o755 } },
    { src: desktop, dst: '/usr/share/applications/ligrid.desktop', file_info: { mode: 0o644 } },
    ...icons,
    { src: path.join(ROOT, 'LICENSE'), dst: '/usr/share/doc/ligrid/LICENSE', file_info: { mode: 0o644 } },
  ],
  // 单文件里注入了界面和几何内核，不能 strip；nfpm 不会动它
  rpm: { summary: '栗格 LiGrid 参数化 Gridfinity 收纳系统', group: 'Applications/Engineering', compression: 'xz' },
  deb: { compression: 'xz' },
};
const cfg = path.join(STAGE, 'nfpm.yaml');
fs.writeFileSync(cfg, JSON.stringify(conf, null, 2));

console.log(`\n栗格 LiGrid ${pkg.version} · Linux 安装包（${arch}）`);
for (const fmt of want) {
  const t = Date.now();
  const out = execFileSync(nfpm, ['package', '--config', cfg, '--packager', fmt, '--target', DIST + '/'], { encoding: 'utf8' });
  const file = (out.match(/created package: (.+)/) || [])[1]?.trim();
  const size = file && fs.existsSync(file) ? `${(fs.statSync(file).size / 1e6).toFixed(1)} MB` : '';
  console.log(`  ${fmt.padEnd(3)}  ${file ? path.relative(ROOT, file) : out.trim()}  ${size}  ${((Date.now() - t) / 1000).toFixed(1)}s`);
}
fs.rmSync(STAGE, { recursive: true, force: true });
console.log(`
  rpm：sudo dnf install ./ligrid-*.rpm      （Ubuntu 上：sudo alien -i -k ligrid-*.rpm）
  deb：sudo apt install ./ligrid_*.deb
  装好后在应用菜单里找「栗格 LiGrid」，或者终端运行 ligrid（--no-open 只起服务）
`);
