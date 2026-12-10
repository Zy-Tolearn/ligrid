// WebView2 SDK（NuGet 包 Microsoft.Web.WebView2）：窗口外壳 src/host/LiGridHost.cs 要引用它的两个 .NET 程序集，
// 运行时还要带上 WebView2Loader.dll。版本和 SHA-512 写死；下载一次缓存在 node_modules/.cache/ligrid-webview2/。
// SDK 是 BSD 许可，可以再分发（随程序带上 LICENSE.txt）。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const WEBVIEW2 = {
  version: '1.0.4314.35',
  sha512: 'cOaiVqP3BmQHMnxGpZzANM22tUXgycrisyJHjIGNzIaMsm8iXj7Kx+ceYg+RbYwJtzT009qfcFTocvVLY+ekMw==',
};
// 包里要用的文件 → 本地文件名
const FILES = {
  'lib/net462/Microsoft.Web.WebView2.Core.dll': 'Microsoft.Web.WebView2.Core.dll',
  'lib/net462/Microsoft.Web.WebView2.WinForms.dll': 'Microsoft.Web.WebView2.WinForms.dll',
  'runtimes/win-x64/native/WebView2Loader.dll': 'WebView2Loader.dll',
  'LICENSE.txt': 'WebView2-LICENSE.txt',
};

// 返回放着上面 4 个文件的目录
export async function webview2Sdk(root) {
  const dir = path.join(root, 'node_modules', '.cache', 'ligrid-webview2', WEBVIEW2.version);
  if (Object.values(FILES).every((f) => fs.existsSync(path.join(dir, f)))) return dir;
  const url = `https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/${WEBVIEW2.version}/microsoft.web.webview2.${WEBVIEW2.version}.nupkg`;
  const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(600_000) });
  if (!r.ok) throw new Error(`下载 WebView2 SDK 失败：HTTP ${r.status} ${url}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const got = crypto.createHash('sha512').update(buf).digest('base64');
  if (got !== WEBVIEW2.sha512) throw new Error(`WebView2 SDK 校验不对（${got.slice(0, 16)}…）`);
  const entries = unzip(buf);
  fs.mkdirSync(dir, { recursive: true });
  for (const [from, to] of Object.entries(FILES)) {
    if (!entries.has(from)) throw new Error(`WebView2 SDK 里没有 ${from}`);
    fs.writeFileSync(path.join(dir, to), entries.get(from));
  }
  return dir;
}

// 最小的 zip 读取：中央目录 → 每个文件（存储 / deflate）
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是 zip 文件');
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip 中央目录损坏');
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const rawName = buf.toString('utf8', p + 46, p + 46 + nlen);
    let name = rawName;
    try { name = decodeURIComponent(rawName); } catch { /* 名字里有 % 但不是编码 */ }
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + csize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, zlib.inflateRawSync(raw));
    p += 46 + nlen + xlen + clen;
  }
  return out;
}
