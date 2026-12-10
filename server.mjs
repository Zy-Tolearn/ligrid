// 栗格 LiGrid 本地服务：静态文件 + 项目读写 + 文件变更推送（SSE）
// 只监听 127.0.0.1。Claude Code 在对话里改 projects/*.json，界面会实时刷新。
//
// 两种运行方式：
//   · 源码：node server.mjs [--open | --app]   静态文件读仓库，项目在 ./projects
//   · 单文件 exe（Node SEA）：ligrid.exe          静态文件打包在 exe 里，项目在 exe 旁边的 projects/
//     （exe 在栗格仓库的 dist/ 里时用仓库的 projects/，和 Claude Code、命令行看到的是同一份）
//     Windows 上 exe 是窗口程序：不弹终端，界面开在 Edge 应用模式的独立窗口里，关掉窗口就退出。
//     参数：--no-open 只起服务；--browser 改用默认浏览器
//   · 环境变量 LIGRID_HOME=<目录> 可以指定数据目录（里面的 projects/、out/）；旧名 GEWU_HOME 也认
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import * as sea from 'node:sea';
import { bambuStatus, openInBambu } from './src/node/bambu.js';
import { openAppWindow, openHostWindow, hostExe, openBrowser, profileBusy, hasDisplay } from './src/node/window.js';
import pkg from './package.json' with { type: 'json' };

const SEA = (() => { try { return sea.isSea(); } catch { return false; } })();
const SRC = SEA ? null : path.dirname(fileURLToPath(import.meta.url)); // 源码目录
const DATA = dataDir();                                                     // 数据目录
function dataDir() {
  const env = process.env.LIGRID_HOME || process.env.GEWU_HOME; // GEWU_HOME：改名前的旧变量
  if (env) return path.resolve(env);
  if (!SEA) return SRC;
  const here = path.dirname(process.execPath);
  // 自己打包的 exe 还放在仓库的 dist/ 里：数据用仓库根目录，不另起一份 projects/
  const up = path.dirname(here);
  try {
    if (path.basename(here).toLowerCase() === 'dist' && ['ligrid', 'gewu'].includes(JSON.parse(fs.readFileSync(path.join(up, 'package.json'), 'utf8')).name) && fs.existsSync(path.join(up, 'projects'))) return up;
  } catch { /* 不是仓库 */ }
  // 装进系统目录的（rpm / deb 装到 /usr/bin，或者放在 Program Files 里写不进去）：数据放用户目录
  const installed = process.platform !== 'win32' && /^\/(usr|opt|bin|snap)\//.test(here + '/');
  let writable = true;
  try { fs.accessSync(here, fs.constants.W_OK); } catch { writable = false; }
  if (installed || !writable) {
    const home = os.homedir();
    const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
      : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
        : process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
    const [now, old] = process.platform === 'win32' || process.platform === 'darwin' ? ['LiGrid', 'GEWU'] : ['ligrid', 'gewu'];
    // 改名前（格物 GEWU）已经存过项目的，继续用旧目录，不丢数据
    return !fs.existsSync(path.join(base, now)) && fs.existsSync(path.join(base, old)) ? path.join(base, old) : path.join(base, now);
  }
  return here;
}
const PROJ = path.join(DATA, 'projects');
const OUT = path.join(DATA, 'out');
const PORT = Number(process.env.PORT || 5178);
const VERSION = pkg.version;
// 几何源码版本：界面用它给构建缓存分代。exe 在打包时写死（__GEO__），源码模式按 src/core 内容实时算
function geoHash() {
  if (typeof __GEO__ !== 'undefined') return __GEO__; // eslint-disable-line no-undef
  const h = crypto.createHash('sha1');
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f); else h.update(e.name).update(fs.readFileSync(f));
    }
  };
  try { walk(path.join(SRC, 'src/core')); } catch { return VERSION; }
  return h.digest('hex').slice(0, 10);
}

// 静态文件：源码模式读磁盘，exe 模式读内嵌资源（键 = 仓库里的相对路径，正斜杠）
// site/ 是分享站（GitHub Pages 那一页），源码模式下顺手在 /site/ 预览；exe 里没有它
const PUBLIC = ['app', 'src/core', 'node_modules/three', 'node_modules/manifold-3d', 'site'];
function readStatic(rel) {
  if (!PUBLIC.some((d) => rel === d || rel.startsWith(d + '/'))) return null;
  if (SEA) {
    for (const k of [rel, rel.replace(/\/?$/, '/index.html')]) {
      try { return { buf: Buffer.from(sea.getAsset(k)), name: k }; } catch { /* 下一个 */ }
    }
    return null;
  }
  let file = path.join(SRC, rel);
  if (!file.startsWith(SRC + path.sep)) return null;
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) return null;
  return { buf: fs.readFileSync(file), name: file };
}

// 第一次启动（项目目录还不存在）：放一个示例项目，打开就有东西看，新手教程也要用它
const firstRun = !fs.existsSync(PROJ);
fs.mkdirSync(PROJ, { recursive: true });
if (firstRun) {
  const t = readStatic('app/templates/smd-a1mini.json');
  if (t) fs.writeFileSync(path.join(PROJ, '示例-贴片元件盒.json'), t.buf);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.md': 'text/markdown; charset=utf-8',
};

const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
const lastWrite = new Map(); // name → hash（界面自己写入的内容）
const clients = new Set();

function safeName(n) {
  n = decodeURIComponent(String(n || '')).replace(/\.json$/i, '');
  if (!n || /[\\/:*?"<>|]|^\.|\.\./.test(n)) return null;
  return n;
}
function listProjects() {
  return fs.readdirSync(PROJ).filter((f) => f.endsWith('.json')).map((f) => {
    const st = fs.statSync(path.join(PROJ, f));
    let title = f.replace(/\.json$/, '');
    try { title = JSON.parse(fs.readFileSync(path.join(PROJ, f), 'utf8')).name || title; } catch { /* 非法 JSON 也列出 */ }
    return { name: f.replace(/\.json$/, ''), title, mtime: st.mtimeMs };
  }).sort((a, b) => b.mtime - a.mtime);
}
function send(res, code, body, type = 'application/json; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readRaw(req, limit = 20e6) {
  return new Promise((ok, bad) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { bad(new Error('too large')); req.destroy(); } chunks.push(c); });
    req.on('end', () => ok(Buffer.concat(chunks)));
    req.on('error', bad);
  });
}
const readBody = async (req) => (await readRaw(req)).toString('utf8');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // 写操作只接受界面自己发的请求：自定义头会触发浏览器的跨域预检，别的网页没法冒充
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-gewu'] !== '1') return send(res, 403, { error: 'forbidden' });
    if (p === '/') { res.writeHead(302, { Location: '/app/' }); return res.end(); }
    if (p === '/api/hello') return send(res, 200, { app: 'ligrid', version: VERSION, geo: geoHash(), exe: SEA, projects: PROJ });
    // Bambu Studio：状态（是否安装、当前打印机和耗材色）/ 保存 3MF 并用它打开
    if (p === '/api/bambu' && req.method === 'GET') return send(res, 200, await bambuStatus());
    if (p === '/api/bambu/open' && req.method === 'POST') {
      const name = safeName(String(url.searchParams.get('name') || 'ligrid').replace(/\.bambu$|\.3mf$/gi, ''));
      if (!name) return send(res, 400, { error: 'bad name' });
      const buf = await readRaw(req, 200e6);
      if (buf.length < 22 || buf.readUInt32LE(0) !== 0x04034b50) return send(res, 400, { error: 'not a 3mf' });
      const dir = path.join(OUT, 'bambu');
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, name + '.3mf');
      fs.writeFileSync(file, buf);
      const r = await openInBambu(file);
      return send(res, 200, { ...r, file: path.relative(DATA, file) });
    }
    if (p === '/api/projects' && req.method === 'GET') return send(res, 200, listProjects());
    if (p.startsWith('/api/project/')) {
      const name = safeName(p.slice('/api/project/'.length));
      if (!name) return send(res, 400, { error: 'bad name' });
      const file = path.join(PROJ, name + '.json');
      if (req.method === 'GET') {
        if (!fs.existsSync(file)) return send(res, 404, { error: 'not found' });
        return send(res, 200, fs.readFileSync(file, 'utf8'));
      }
      if (req.method === 'PUT') {
        const txt = await readBody(req);
        JSON.parse(txt); // 校验
        lastWrite.set(name, hash(txt));
        fs.writeFileSync(file, txt);
        return send(res, 200, { ok: true, hash: hash(txt) });
      }
      if (req.method === 'DELETE') {
        if (fs.existsSync(file)) fs.renameSync(file, file + '.deleted');
        return send(res, 200, { ok: true });
      }
    }
    // 第二次双击 exe：已经开着的窗口提到前面
    if (p === '/api/window' && req.method === 'POST') {
      const shown = clients.size > 0;
      for (const c of clients) c.write(`event: focus\ndata: {}\n\n`);
      return send(res, 200, { ok: true, shown });
    }
    if (p === '/api/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write(`event: hello\ndata: {}\n\n`);
      clients.add(res);
      lifecycle.connected();
      const ping = setInterval(() => res.write(`: ping\n\n`), 25000);
      req.on('close', () => { clients.delete(res); clearInterval(ping); lifecycle.left(); });
      return;
    }
    // 静态文件
    const rel = decodeURIComponent(p).replace(/^\/+/, '').replace(/\/+$/, '');
    if (rel.includes('\\') || rel.split('/').some((s) => s === '..' || s.startsWith('.'))) return send(res, 404, 'not found', 'text/plain');
    const f = readStatic(rel);
    if (!f) return send(res, 404, 'not found', 'text/plain');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f.name).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(f.buf);
  } catch (e) {
    send(res, 500, { error: e.message });
  }
});

// 监听项目目录：外部（Claude / 编辑器）改动推给界面
const debounce = new Map();
fs.watch(PROJ, (ev, f) => {
  if (!f || !f.endsWith('.json')) return;
  clearTimeout(debounce.get(f));
  debounce.set(f, setTimeout(() => {
    const name = f.replace(/\.json$/, '');
    const file = path.join(PROJ, f);
    let h = null;
    try { h = hash(fs.readFileSync(file, 'utf8')); } catch { /* 已删除 */ }
    const origin = h && lastWrite.get(name) === h ? 'ui' : 'external';
    const msg = `event: change\ndata: ${JSON.stringify({ name, hash: h, origin, exists: !!h })}\n\n`;
    for (const c of clients) c.write(msg);
  }, 120));
});

// 窗口（关掉窗口栗格就退出）：
//   · Windows 的 exe：WebView2 窗口（界面的顶栏就是标题栏）→ 没有 WebView2 用 Edge 应用模式 → 再不行开默认浏览器；
//   · Linux / WSL / macOS 的安装包：Edge / Chrome / Chromium 应用模式 → 没有就开默认浏览器；没有桌面（服务器、SSH）时只起服务；
//   · 源码模式：--open 开默认浏览器，--app 也用独立窗口。exe 加 --browser 改用默认浏览器、--no-open 只起服务。
const argv = process.argv.slice(2);
const wantOpen = (SEA && !argv.includes('--no-open') && hasDisplay()) || argv.includes('--open') || argv.includes('--app');
const appWindow = (SEA || argv.includes('--app')) && !argv.includes('--browser');

// 窗口程序没有终端：启动、窗口、出错都记到 out/ligrid.log（超过 256 KB 挪成 .1）
function note(msg) {
  console.log(`  ${msg}`);
  if (!SEA) return;
  try {
    fs.mkdirSync(OUT, { recursive: true });
    const f = path.join(OUT, 'ligrid.log');
    try { if (fs.statSync(f).size > 256 * 1024) fs.renameSync(f, f + '.1'); } catch { /* 还没有日志 */ }
    fs.appendFileSync(f, `${new Date().toISOString()}  ${msg}\n`);
  } catch { /* 写不了日志 */ }
}
function quit(why) {
  note(`${why}，栗格退出`);
  setTimeout(() => process.exit(0), 100);
}
// 子进程的输出逐行记日志
function pipeLog(child, tag) {
  for (const s of [child.stdout, child.stderr]) {
    if (!s) continue;
    let buf = '';
    s.setEncoding('utf8');
    s.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (line) note(`${tag}：${line}`);
      }
    });
  }
}

// 界面的实时连接（/api/events）：用来判断窗口是不是真的开着
const lifecycle = {
  seen: 0, watching: false, timer: null, waiter: null,
  connected() {
    this.seen++;
    clearTimeout(this.timer);
    if (this.waiter) { const w = this.waiter; this.waiter = null; w(true); }
  },
  left() { if (this.watching && !clients.size) this.wait(20_000, '界面已关闭'); },
  wait(ms, why) { clearTimeout(this.timer); this.timer = setTimeout(() => { if (!clients.size) quit(why); }, ms); },
  // 看连接过日子：最后一个断开 20 秒内没人连回来就退出；一直没人连上，boot 毫秒后退出
  watch(boot = 90_000) {
    if (this.watching) return;
    this.watching = true;
    if (!clients.size) this.wait(boot, '界面没有连上');
  },
  // 等界面连上，最多 ms 毫秒
  until(ms) {
    if (clients.size) return Promise.resolve(true);
    return new Promise((ok) => {
      const t = setTimeout(() => { this.waiter = null; ok(false); }, ms);
      this.waiter = (v) => { clearTimeout(t); ok(v); };
    });
  },
};

async function openUI(url, { handoff = false } = {}) {
  if (!appWindow) {
    openBrowser(url);
    note('用默认浏览器打开');
    if (SEA && !handoff) lifecycle.watch();
    return;
  }
  // 1) WebView2 窗口（Windows）：窗口进程就是窗口，它退出栗格就退出
  const host = hostExe(SRC);
  if (host) {
    const child = await openHostWindow(url, { exe: host, detached: handoff });
    if (child && handoff) return note('给已经在运行的栗格开一个新窗口');
    if (child) {
      note(`窗口：WebView2（pid ${child.pid}）`);
      pipeLog(child, '窗口');
      const code = await new Promise((ok) => child.once('exit', (c) => ok(c)));
      if (code === 0 || lifecycle.seen) return quit(code ? `窗口退出（退出码 ${code}）` : '窗口已关闭');
      note(`WebView2 窗口没起来（退出码 ${code}${code === 3 ? '：没有 WebView2 运行时' : ''}），改用 Edge 应用模式`);
    }
  }
  // 2) Edge / Chrome 应用模式
  // 栗格的窗口配置已经被一个浏览器开着（上次的栗格没正常退出、窗口还在）：网址交给它，改为看界面连接
  if (!handoff && profileBusy()) { handoff = true; lifecycle.watch(); }
  const t0 = Date.now();
  const child = await openAppWindow(url, { detached: handoff });
  if (handoff) { if (!child) openBrowser(url); return; }
  if (!child) { note('找不到 Edge / Chrome，用默认浏览器打开'); openBrowser(url); lifecycle.watch(); return; }
  note(`窗口：浏览器应用模式（pid ${child.pid}）`);
  // 浏览器进程可能在窗口关掉后还留在后台（启动加速），所以连接也要看
  lifecycle.watch();
  child.on('exit', async (code) => {
    const up = Date.now() - t0;
    note(`浏览器进程退出（退出码 ${code}，${(up / 1000).toFixed(1)} 秒）`);
    if (up > 5000) return quit('窗口已关闭');
    // 刚起来就退出：多半是把窗口交给了另一个浏览器进程，窗口其实开着。
    // 等界面连上——连上了就看连接过日子；15 秒还没连上才开默认浏览器（以前这里直接开，于是窗口和网页版一起出来）
    if (await lifecycle.until(15_000)) return note('窗口由另一个浏览器进程接管，改为看界面连接');
    note('15 秒没等到界面连上，改用默认浏览器');
    openBrowser(url);
  });
}

// 窗口程序没有终端：出错写到 out/ligrid.log
function fatal(msg) {
  console.error(msg);
  if (SEA) try { fs.mkdirSync(OUT, { recursive: true }); fs.appendFileSync(path.join(OUT, 'ligrid.log'), `${new Date().toISOString()}  ${msg}\n`); } catch { /* 写不了日志 */ }
  process.exit(1);
}
if (SEA) process.on('uncaughtException', (e) => fatal(e.stack || String(e)));

// 端口被占用：如果是另一个栗格在跑（比如 exe 双击了两次），给它再开一个窗口然后退出；否则换下一个端口
async function isLiGrid(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/hello`, { signal: AbortSignal.timeout(800) });
    // 只认新版自己：改名前的旧版（app = gewu）界面是旧的，不能把窗口交给它，换个端口自己起
    return (await r.json()).app === 'ligrid';
  } catch { return false; }
}
function listen(port, tries = 0) {
  server.once('error', async (e) => {
    if (e.code !== 'EADDRINUSE' || tries > 10) fatal(`栗格启动失败：${e.message}`);
    if (await isLiGrid(port)) {
      const url = `http://127.0.0.1:${port}/app/`;
      note(`栗格已经在运行 → ${url}`);
      if (wantOpen) {
        // 它的窗口还开着：让它把窗口提到前面；没开着（比如源码模式只起了服务）才新开一个窗口
        let shown = false;
        try { shown = !!(await (await fetch(`http://127.0.0.1:${port}/api/window`, { method: 'POST', headers: { 'x-gewu': '1' }, signal: AbortSignal.timeout(1500) })).json()).shown; } catch { /* 旧版没有这个接口 */ }
        if (shown) note('把已经开着的窗口提到前面');
        else await openUI(url, { handoff: true });
      }
      setTimeout(() => process.exit(0), 300);
      return;
    }
    listen(port + 1, tries + 1);
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/app/`;
    console.log(`\n  栗格 LiGrid ${VERSION} 已启动 → ${url}\n  项目目录 ${PROJ}\n  ${wantOpen && SEA ? '关掉栗格窗口即退出' : 'Ctrl+C 退出'}\n`);
    if (SEA) note(`栗格 ${VERSION} 启动 → ${url}（项目 ${PROJ}）`);
    if (wantOpen) openUI(url);
  });
}
listen(PORT);
