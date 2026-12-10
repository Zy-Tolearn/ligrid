// 打包单文件可执行程序（Node SEA）：dist/ligrid.exe
//   npm run build:exe
// 步骤：esbuild 把服务端打成一个 CJS → 界面 / 几何内核 / three / manifold 作为内嵌资源
//      → 生成 SEA blob → 复制当前 node 可执行文件 → 改图标 → 注入 blob
// exe 运行时：静态文件从内嵌资源读，projects/ 和 out/ 放在 exe 旁边。
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import postject from 'postject';
import { makeIco } from './logo.mjs';
import { webview2Sdk } from './webview2.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const DIST = path.join(ROOT, 'dist');
const TMP = path.join(DIST, '.sea');
const win = process.platform === 'win32', mac = process.platform === 'darwin';
const EXE = path.join(DIST, win ? 'ligrid.exe' : 'ligrid');
const t0 = Date.now();
const step = (s) => console.log(`  ${((Date.now() - t0) / 1000).toFixed(1).padStart(5)}s  ${s}`);

fs.rmSync(TMP, { recursive: true, force: true });
fs.mkdirSync(TMP, { recursive: true });
console.log(`\n栗格 LiGrid ${pkg.version} · 打包 ${path.relative(ROOT, EXE)}（Node ${process.version} ${process.platform}-${process.arch}）`);

// 1. 服务端打成一个 CJS
const main = path.join(TMP, 'server.cjs');
// 几何源码指纹：界面的构建缓存按它分代（和 server.mjs 源码模式的算法一致）
const geoHash = (() => {
  const h = crypto.createHash('sha1');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f));
    }
  };
  walk(path.join(ROOT, 'src/core'));
  return h.digest('hex').slice(0, 10);
})();
await build({
  entryPoints: [path.join(ROOT, 'server.mjs')], outfile: main,
  bundle: true, platform: 'node', format: 'cjs', target: 'node20', logLevel: 'error',
  // import.meta.url 只在源码模式用到；exe 里走 isSea() 分支
  logOverride: { 'empty-import-meta': 'silent' },
  define: { __GEO__: JSON.stringify(geoHash) },
});
step('esbuild 打包服务端');

// 2. 内嵌资源：浏览器会请求的全部文件
const assets = {};
const add = (rel) => { assets[rel] = path.join(ROOT, rel); };
const walk = (dir) => {
  for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) walk(rel); else add(rel);
  }
};
walk('app');
walk('src/core');
for (const f of ['build/three.module.js', 'build/three.core.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/environments/RoomEnvironment.js', 'examples/jsm/utils/BufferGeometryUtils.js']) add(`node_modules/three/${f}`);
for (const f of ['manifold.js', 'manifold.wasm']) add(`node_modules/manifold-3d/${f}`);
// 窗口外壳（Windows）：WebView2 窗口，界面的顶栏就是标题栏。编译成 ligrid-host.exe，和 WebView2 的 dll 一起内嵌，
// 运行时解到 %LOCALAPPDATA%\LiGrid\host\；dist/host/ 也留一份给源码模式 node server.mjs --app 用
const ico = path.join(TMP, 'ligrid.ico');
if (win) {
  fs.writeFileSync(ico, makeIco([16, 24, 32, 48, 64, 128, 256]));
  const hostDir = await buildHost(ico);
  for (const f of fs.readdirSync(hostDir)) assets[`host/${f}`] = path.join(hostDir, f);
  step('窗口外壳 ligrid-host.exe（WebView2）');
}
const bytes = Object.values(assets).reduce((s, f) => s + fs.statSync(f).size, 0);
step(`内嵌资源 ${Object.keys(assets).length} 个文件，${(bytes / 1e6).toFixed(1)} MB`);

// 3. SEA blob
const blob = path.join(TMP, 'sea.blob');
const cfg = path.join(TMP, 'sea-config.json');
fs.writeFileSync(cfg, JSON.stringify({ main, output: blob, disableExperimentalSEAWarning: true, useCodeCache: true, assets }, null, 2));
execFileSync(process.execPath, ['--experimental-sea-config', cfg], { stdio: 'inherit' });
step('生成 SEA blob');

// 4. 复制 node 可执行文件，改图标和版本信息，注入 blob
fs.mkdirSync(DIST, { recursive: true });
// ligrid.exe 正在运行时 Windows 不让删，但允许改名：挪成 ligrid.old.exe，新版照常写进来（旧进程不受影响，关掉后可以删）
try { fs.rmSync(EXE, { force: true }); } catch (e) {
  if (!win || !['EBUSY', 'EPERM'].includes(e.code)) throw e;
  const old = EXE.replace(/\.exe$/i, '.old.exe');
  try { fs.rmSync(old, { force: true }); } catch { /* 更早的旧版也还开着 */ }
  fs.renameSync(EXE, old);
  console.log(`  ligrid.exe 正在运行，已挪成 ${path.basename(old)}（关掉它之后可以删）`);
}
fs.copyFileSync(process.execPath, EXE);
if (mac) execFileSync('codesign', ['--remove-signature', EXE]);
if (win) {
  const { rcedit } = await import('rcedit');
  const v = pkg.version.split('-')[0] + '.0';
  await rcedit(EXE, {
    icon: ico,
    'file-version': v, 'product-version': v,
    'version-string': { ProductName: '栗格 LiGrid', FileDescription: '栗格 LiGrid 参数化收纳', CompanyName: '栗子工作室 Lzi', LegalCopyright: 'MIT License', OriginalFilename: 'ligrid.exe', InternalName: 'gewu' },
  });
  step('图标与版本信息');
}
await postject.inject(EXE, 'NODE_SEA_BLOB', fs.readFileSync(blob), {
  sentinelFuse: 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
  ...(mac ? { machoSegmentName: 'NODE_SEA' } : {}),
});
if (mac) execFileSync('codesign', ['--sign', '-', EXE]);
step('注入 blob');
// 5. Windows：PE 子系统改成「窗口程序」（2），双击不弹终端。界面开在 WebView2 窗口里（没有就用 Edge 应用模式），
//    关掉窗口服务就退出（server.mjs）；console 输出被 Node 丢弃，出错写 out/ligrid.log
if (win) {
  const fd = fs.openSync(EXE, 'r+');
  const head = Buffer.alloc(1024);
  fs.readSync(fd, head, 0, head.length, 0);
  const pe = head.readUInt32LE(0x3c);
  if (head.toString('latin1', pe, pe + 4) !== 'PE\0\0') throw new Error('ligrid.exe 不是 PE 文件');
  const at = pe + 24 + 68; // 可选头里的 Subsystem，PE32 / PE32+ 偏移相同
  const was = head.readUInt16LE(at);
  head.writeUInt16LE(2, at);
  fs.writeSync(fd, head, at, 2, at);
  fs.closeSync(fd);
  step(`窗口程序（子系统 ${was} → 2，不弹终端）`);
}
fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n  → ${path.relative(ROOT, EXE)}  ${(fs.statSync(EXE).size / 1e6).toFixed(1)} MB\n    ${win ? '双击运行' : '运行 ./dist/ligrid（Linux 安装包：node scripts/build-pkg.mjs）'}；放在仓库 dist/ 里时用仓库的 projects/，拷到别处就用 exe 旁边的 projects/\n`);

// 用 Windows 自带的 .NET Framework csc（C# 5）编译窗口外壳。
// 老 csc 不认中文路径，在系统临时目录（纯英文路径）里编译，再拷回 dist/host/
async function buildHost(icon) {
  const sdk = await webview2Sdk(ROOT);
  const out = path.join(DIST, 'host');
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(out, { recursive: true });
  const csc = path.join(process.env.WINDIR || 'C:\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error(`找不到 ${csc}（.NET Framework 4.x）`);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ligrid-host-'));
  const libs = ['Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll', 'WebView2-LICENSE.txt'];
  for (const f of libs) fs.copyFileSync(path.join(sdk, f), path.join(work, f));
  fs.copyFileSync(path.join(ROOT, 'src/host/LiGridHost.cs'), path.join(work, 'LiGridHost.cs'));
  fs.copyFileSync(path.join(ROOT, 'src/host/app.manifest'), path.join(work, 'app.manifest'));
  fs.copyFileSync(icon, path.join(work, 'ligrid.ico'));
  try {
    execFileSync(csc, [
      '/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/warn:4',
      '/out:ligrid-host.exe', '/win32icon:ligrid.ico', '/win32manifest:app.manifest',
      '/reference:Microsoft.Web.WebView2.Core.dll', '/reference:Microsoft.Web.WebView2.WinForms.dll',
      '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll',
      'LiGridHost.cs',
    ], { cwd: work, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    for (const f of ['ligrid-host.exe', ...libs]) fs.copyFileSync(path.join(work, f), path.join(out, f));
  } catch (e) {
    console.error(String(e.stdout || '') + String(e.stderr || ''));
    throw new Error('编译窗口外壳失败');
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
  return out;
}
