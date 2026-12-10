// 找到本机的 Bambu Studio，读它当前选的打印机 / 耗材颜色，用它打开 3MF。
// 只读 BambuStudio.conf 里的三项（机型、耗材色、版本），其余内容（账号、访问码等）一概不碰。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { printerFromBambu } from '../core/constants.js';

const run = (cmd, args) => new Promise((ok) => execFile(cmd, args, { windowsHide: true, timeout: 4000 }, (e, out) => ok(e ? '' : String(out))));

let cached = null;
export async function findBambu() {
  if (cached && fs.existsSync(cached.exe || '')) return cached;
  const env = process.env.BAMBU_STUDIO;
  if (env && fs.existsSync(env)) return (cached = { exe: env, how: 'env' });
  if (process.platform === 'win32') {
    // 安装程序注册的 bambustudio:// 协议里有 exe 的完整路径
    for (const key of ['HKCR\\bambustudio\\shell\\open\\command', 'HKCR\\Bambu.Studio.1\\shell\\open\\command']) {
      const out = await run('reg', ['query', key, '/ve']);
      const m = out.match(/"([^"]+bambu-studio\.exe)"/i) || out.match(/REG_SZ\s+(\S+bambu-studio\.exe)/i);
      if (m && fs.existsSync(m[1])) return (cached = { exe: m[1], how: 'registry' });
    }
    const guesses = [
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Bambu Studio', 'bambu-studio.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Bambu Studio', 'bambu-studio.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Bambu Studio', 'bambu-studio.exe'),
    ];
    for (const g of guesses) if (fs.existsSync(g)) return (cached = { exe: g, how: 'path' });
    return null;
  }
  if (process.platform === 'darwin') {
    for (const g of ['/Applications/BambuStudio.app', path.join(os.homedir(), 'Applications/BambuStudio.app')]) {
      if (fs.existsSync(g)) return (cached = { app: g, how: 'path' });
    }
    return null;
  }
  // Linux：AppImage / 包管理器 / flatpak
  const which = (await run('which', ['bambu-studio'])).trim();
  if (which) return (cached = { exe: which, how: 'path' });
  const fp = await run('flatpak', ['info', 'com.bambulab.BambuStudio']);
  if (fp) return (cached = { flatpak: 'com.bambulab.BambuStudio', how: 'flatpak' });
  return null;
}

function confPath() {
  if (process.platform === 'win32') return path.join(process.env.APPDATA || '', 'BambuStudio', 'BambuStudio.conf');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library/Application Support/BambuStudio/BambuStudio.conf');
  return path.join(os.homedir(), '.config/BambuStudio/BambuStudio.conf');
}

// → { machine, printer, filaments: ['#RRGGBB', …], version } ；读不到返回 null
export function readBambuPrefs() {
  try {
    const txt = fs.readFileSync(confPath(), 'utf8');
    const conf = JSON.parse(txt.replace(/^\s*#.*$/gm, ''));
    const pre = conf.presets || {};
    const machine = String(pre.machine || '');
    const filaments = String(pre.filament_colors || '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^#[0-9A-F]{6}$/.test(s));
    const version = String(conf.app?.version || conf.version || '').match(/^\d+\.\d+\.\d+\.\d+$/)?.[0] || null;
    return { machine, printer: printerFromBambu(machine)?.id || null, filaments, version };
  } catch {
    return null;
  }
}

export async function bambuStatus() {
  const b = await findBambu();
  return { found: !!b, exe: b?.exe || b?.app || b?.flatpak || null, prefs: readBambuPrefs() };
}

// 用 Bambu Studio 打开文件（不等待它退出）
export async function openInBambu(file) {
  const b = await findBambu();
  const opts = { detached: true, stdio: 'ignore', windowsHide: false };
  if (b?.exe) spawn(b.exe, [file], opts).unref();
  else if (b?.app) spawn('open', ['-a', b.app, file], opts).unref();
  else if (b?.flatpak) spawn('flatpak', ['run', b.flatpak, file], opts).unref();
  else {
    // 没找到：交给系统的 .3mf 默认程序
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', file], { ...opts, windowsHide: true }).unref();
    else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [file], opts).unref();
    return { ok: true, via: 'system' };
  }
  return { ok: true, via: 'bambu', exe: b.exe || b.app || b.flatpak };
}
