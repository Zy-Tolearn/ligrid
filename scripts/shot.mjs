// 界面截图（开发 / 自检用）：用本机 Edge/Chrome 无头模式通过 DevTools 协议截图，并打印控制台错误
//   node scripts/shot.mjs "http://127.0.0.1:5178/app/?p=smd-drawer-a" out/ui.png [宽] [高] [等待ms] [脚本] [像素比]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [url, out = 'out/ui.png', W = '1600', H = '960', wait = '6000', script0 = '', dpr = '1'] = process.argv.slice(2);
const script = script0.startsWith('@') ? fs.readFileSync(script0.slice(1), 'utf8') : script0; // @文件：脚本太长时从文件读
const candidates = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const exe = candidates.find((p) => fs.existsSync(p));
if (!exe) { console.error('找不到 Edge / Chrome'); process.exit(1); }
const port = 9300 + Math.floor(Math.random() * 500);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ligrid-shot-'));
const proc = spawn(exe, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, '--no-first-run',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--hide-scrollbars', `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 50; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch { /* 还没起来 */ }
  await sleep(200);
}
if (!ws) { console.error('DevTools 连接失败'); proc.kill(); process.exit(1); }
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const waiters = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.type.toUpperCase() + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level)) logs.push('LOG ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; waiters.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +W, height: +H, deviceScaleFactor: +dpr || 1, mobile: false });
// 自动截图默认关掉首次教程（要截教程就在 URL 里写 tour=1）
const nav = /[?&]tour=/.test(url) ? url : url + (url.includes('?') ? '&' : '?') + 'tour=0';
await send('Page.navigate', { url: nav });
await sleep(+wait);
if (script) {
  const r = await send('Runtime.evaluate', { expression: script, awaitPromise: true, returnByValue: true });
  if (r.result?.result?.value !== undefined) console.log('eval →', JSON.stringify(r.result.result.value));
  if (r.result?.exceptionDetails) logs.push('EVAL ' + r.result.exceptionDetails.text);
  await sleep(1500);
}
const shot = await send('Page.captureScreenshot', { format: 'png' });
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log(`→ ${out}`);
for (const l of logs) console.log(l);
ws.close();
proc.kill();
setTimeout(() => { try { fs.rmSync(prof, { recursive: true, force: true }); } catch { /* 浏览器尚未释放 */ } process.exit(0); }, 400);
