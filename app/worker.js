// 几何构建线程：manifold-3d 在这里跑，主线程不卡
// 构建结果按「几何源码版本 + 类型 + 参数」缓存在 IndexedDB，第二次打开同一个项目几乎瞬间出图。
// 几何源码（src/core）一改，服务端给的版本号就变，旧缓存自动作废。
import Module from '/node_modules/manifold-3d/manifold.js';
import { initManifold, buildMesh } from '/src/core/index.js';

const ready = initManifold(Module);
const geo = fetch('/api/hello').then((r) => r.json()).then((h) => h.geo || null).catch(() => null);
const KEEP = 240; // 最多留多少条

let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok) => {
    try {
      const r = indexedDB.open('gewu-mesh', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('m'); r.result.createObjectStore('t'); };
      r.onsuccess = () => ok(r.result);
      r.onerror = r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  return dbp;
}
// 一个事务：fn(stores) 返回 IDBRequest（或不返回），完成后给出它的 result；任何失败都当没缓存
async function tx(mode, fn) {
  const d = await db();
  if (!d) return null;
  return new Promise((ok) => {
    try {
      const t = d.transaction(['m', 't'], mode);
      const q = fn({ m: t.objectStore('m'), t: t.objectStore('t') });
      t.oncomplete = () => ok(q?.result ?? null);
      t.onerror = t.onabort = () => ok(null);
    } catch { ok(null); }
  });
}

// 清理：别的几何版本的缓存全删；同版本超过 KEEP 条删最久没用的
(async () => {
  const g = await geo;
  if (!g) return;
  await new Promise((r) => setTimeout(r, 1500 + Math.random() * 1500)); // 让开启动时的构建
  const keys = (await tx('readonly', (s) => s.t.getAllKeys())) || [];
  const times = (await tx('readonly', (s) => s.t.getAll())) || [];
  const mine = [], drop = [];
  keys.forEach((k, i) => (String(k).startsWith(g + '|') ? mine.push([k, times[i] || 0]) : drop.push(k)));
  mine.sort((a, b) => b[1] - a[1]);
  for (const [k] of mine.slice(KEEP)) drop.push(k);
  if (drop.length) await tx('readwrite', (s) => { for (const k of drop) { s.m.delete(k); s.t.delete(k); } });
})();

const transferOf = (r) => {
  const list = [r.positions.buffer, r.indices.buffer, r.print.positions.buffer, r.print.indices.buffer];
  for (const e of r.extras || []) list.push(e.positions.buffer, e.indices.buffer);
  if (r.ghost) list.push(r.ghost.positions.buffer, r.ghost.indices.buffer);
  return [...new Set(list)];
};

self.onmessage = async (e) => {
  const { id, type, params } = e.data;
  try {
    const g = await geo;
    const key = g && `${g}|${type}|${JSON.stringify(params)}`;
    if (key) {
      const hit = await tx('readonly', (s) => s.m.get(key));
      if (hit) {
        tx('readwrite', (s) => s.t.put(Date.now(), key));
        self.postMessage({ id, ok: true, result: { ...hit, ms: 0, cached: true } }, transferOf(hit));
        return;
      }
    }
    const M = await ready;
    const r = buildMesh(M, type, params);
    // 先存（结构化克隆会复制一份），再把原数组转交给主线程
    if (key) await tx('readwrite', (s) => { s.m.put(r, key); s.t.put(Date.now(), key); });
    self.postMessage({ id, ok: true, result: r }, transferOf(r));
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
