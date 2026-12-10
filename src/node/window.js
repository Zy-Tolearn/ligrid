// 独立窗口。
//   · Windows：WebView2 窗口外壳 ligrid-host.exe（src/host/LiGridHost.cs）——没有系统标题栏，界面的顶栏就是标题栏；
//   · 其他情况：系统自带的 Edge（没有就用 Chrome / Chromium）以「应用模式」打开界面，没有标签页和地址栏，
//     用单独的浏览器配置目录，窗口大小和位置会被记住，也不碰用户自己的浏览器数据。
//     WSL 里没装 Linux 浏览器时用 Windows 的 Edge（WSL2 会把 Windows 的 127.0.0.1 转到 WSL）。
// 都找不到时返回 null，由调用方退回默认浏览器。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import * as sea from 'node:sea';

export const WSL = process.platform === 'linux' && (() => {
  try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; }
})();

// 有没有桌面可以开窗口（Linux 服务器 / SSH 里没有）
export const hasDisplay = () => process.platform !== 'linux' || WSL || !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

const exists = (f) => { try { return fs.existsSync(f); } catch { return false; } };
const winBrowsers = (roots) => {
  const list = [];
  for (const sub of ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'])
    for (const r of roots) list.push(path.join(r, sub));
  return list;
};

// 环境变量 LIGRID_BROWSER 可以指定别的 Chromium 内核浏览器，LIGRID_BROWSER_ARGS 追加启动参数（空格分隔）；旧名 GEWU_* 也认
export function findBrowser() {
  const own = process.env.LIGRID_BROWSER || process.env.GEWU_BROWSER;
  if (own) return exists(own) ? own : null;
  let list = [];
  if (process.platform === 'win32') {
    list = winBrowsers([process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean));
  } else if (process.platform === 'darwin') {
    list = ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium'];
  } else {
    // PATH 里的 Windows 程序（WSL 的 /mnt/c/…）不算
    const dirs = [...(process.env.PATH || '').split(':'), '/snap/bin'].filter((d) => d && !d.startsWith('/mnt/'));
    for (const d of dirs) for (const n of ['microsoft-edge', 'microsoft-edge-stable', 'google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) list.push(path.join(d, n));
    if (WSL) list.push(...winBrowsers(['/mnt/c/Program Files (x86)', '/mnt/c/Program Files']));
  }
  return list.find(exists) || null;
}
const isWinExe = (exe) => WSL && /\.exe$/i.test(exe);

// 浏览器配置目录：local = 本进程能访问的路径，arg = 传给浏览器的路径（WSL 里用 Windows 浏览器时是 Windows 路径）
export function profileDir(exe = findBrowser()) {
  if (exe && isWinExe(exe)) {
    try {
      const win = execFileSync('cmd.exe', ['/d', '/c', 'echo %LOCALAPPDATA%'], { cwd: '/mnt/c', encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      const arg = `${win}\\LiGrid\\window-wsl`;
      const local = execFileSync('wslpath', ['-u', arg], { encoding: 'utf8', timeout: 4000 }).trim();
      return { local, arg };
    } catch { return null; }
  }
  const home = os.homedir();
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  const dir = path.join(base, 'LiGrid', 'window');
  return { local: dir, arg: dir };
}

// 这个配置目录是不是已经有浏览器在用。在用的话再启动浏览器只会把网址转交给它、自己马上退出。
//   Windows：Chromium 独占打开 lockfile；Linux：SingletonLock 是指向「主机名-进程号」的符号链接
export function profileBusy(profile = profileDir()) {
  if (!profile) return false;
  const dir = profile.local;
  if (process.platform === 'win32' || (WSL && dir.startsWith('/mnt/'))) {
    const lock = path.join(dir, 'lockfile');
    if (!exists(lock)) return false;
    try { fs.closeSync(fs.openSync(lock, 'r+')); return false; } catch (e) { return ['EBUSY', 'EPERM', 'EACCES'].includes(e.code); }
  }
  try {
    const pid = Number(fs.readlinkSync(path.join(dir, 'SingletonLock')).split('-').pop());
    if (!pid) return false;
    process.kill(pid, 0);
    return true;
  } catch (e) { return e.code === 'EPERM'; }
}

// 打开窗口，返回子进程（已成功启动）或 null。
// detached：调用方马上要退出时用（比如第二次双击 exe，窗口交给已经在跑的那个栗格），
// 否则浏览器跟着本进程走——本进程退出，窗口也关掉。
const envArgs = () => (process.env.LIGRID_BROWSER_ARGS || process.env.GEWU_BROWSER_ARGS || '').split(/\s+/).filter(Boolean);
export function openAppWindow(url, { exe = findBrowser(), profile, args = envArgs(), detached = false } = {}) {
  if (!exe) return Promise.resolve(null);
  const prof = profile === undefined ? profileDir(exe) : profile;
  const first = !prof || !exists(prof.local);
  const argv = [
    `--app=${url}`, ...(prof ? [`--user-data-dir=${prof.arg}`] : []),
    '--no-first-run', '--no-default-browser-check', '--disable-default-apps', '--disable-extensions', '--disable-sync',
    '--disable-background-mode', '--disable-features=Translate',
    // 第一次打开给个默认大小，之后浏览器自己记住
    ...(first ? ['--window-size=1440,900'] : []),
    ...args,
  ];
  return new Promise((ok) => {
    let child;
    try {
      // 不加 windowsHide：它会让浏览器窗口以隐藏状态启动
      child = spawn(exe, argv, { stdio: 'ignore', detached, cwd: isWinExe(exe) ? '/mnt/c' : undefined });
    } catch { return ok(null); }
    child.once('error', () => ok(null));
    child.once('spawn', () => { if (detached) child.unref(); ok(child); });
  });
}

// ── WebView2 窗口外壳（Windows）──
// exe 里内嵌着 host/*，第一次用时解到 %LOCALAPPDATA%\LiGrid\host\<指纹>\；源码模式用 npm run build:exe 编出来的 dist/host/。
// 环境变量 LIGRID_NO_HOST=1 不用它（改用 Edge 应用模式），LIGRID_HOST_ARGS 追加参数（自检用 --offscreen）。
const HOST_FILES = ['ligrid-host.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll', 'WebView2-LICENSE.txt'];
const winData = () => path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'LiGrid');
export function hostExe(srcDir) {
  if (process.platform !== 'win32' || process.env.LIGRID_NO_HOST) return null;
  let inSea = false;
  try { inSea = sea.isSea(); } catch { /* 老 Node */ }
  if (!inSea) {
    const f = srcDir ? path.join(srcDir, 'dist', 'host', 'ligrid-host.exe') : null;
    return f && exists(f) ? f : null;
  }
  try {
    const bufs = HOST_FILES.map((f) => Buffer.from(sea.getAsset(`host/${f}`)));
    const h = crypto.createHash('sha1');
    for (const b of bufs) h.update(b);
    const root = path.join(winData(), 'host');
    const dir = path.join(root, h.digest('hex').slice(0, 10));
    const exe = path.join(dir, 'ligrid-host.exe');
    if (!exists(exe)) {
      const tmp = `${dir}.${process.pid}.tmp`;
      fs.mkdirSync(tmp, { recursive: true });
      HOST_FILES.forEach((f, i) => fs.writeFileSync(path.join(tmp, f), bufs[i]));
      try { fs.renameSync(tmp, dir); } catch { fs.rmSync(tmp, { recursive: true, force: true }); } // 另一个进程刚解好
      // 旧版本的外壳顺手删掉（正在用的删不掉，下次再删）
      for (const d of fs.readdirSync(root)) if (d !== path.basename(dir)) try { fs.rmSync(path.join(root, d), { recursive: true, force: true }); } catch { /* 在用 */ }
    }
    return exists(exe) ? exe : null;
  } catch { return null; }   // 这个 exe 没带外壳（比如 Linux 版）
}
const hostArgs = () => (process.env.LIGRID_HOST_ARGS || '').split(/\s+/).filter(Boolean);
// 打开 WebView2 窗口，返回子进程或 null。窗口位置记在 %LOCALAPPDATA%\LiGrid\window.txt，网页数据在 webview2 目录
export function openHostWindow(url, { exe, detached = false, args = hostArgs() } = {}) {
  if (!exe) return Promise.resolve(null);
  const argv = ['--url', url, '--data', path.join(winData(), 'webview2'), '--state', path.join(winData(), 'window.txt'), ...args];
  return new Promise((ok) => {
    let child;
    try {
      // 自己管的窗口：stderr 接进来写日志；交出去的窗口（detached）不接，免得本进程退出后它写不出去
      child = spawn(exe, argv, { stdio: detached ? 'ignore' : ['ignore', 'pipe', 'pipe'], detached });
    } catch { return ok(null); }
    child.once('error', () => ok(null));
    child.once('spawn', () => { if (detached) child.unref(); ok(child); });
  });
}

// 默认浏览器开一个标签页（Windows / WSL 不经过 cmd，免得弹出黑框）
export function openBrowser(url) {
  const [cmd, args] = process.platform === 'win32' || WSL ? [WSL ? 'rundll32.exe' : 'rundll32', ['url.dll,FileProtocolHandler', url]]
    : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true, cwd: WSL ? '/mnt/c' : undefined }).on('error', () => {}).unref(); } catch { /* 打不开就算了 */ }
}
