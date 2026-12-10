// 栗格 LiGrid 核心入口：模块注册、栗格码解析、构建
import { SYS, address, colLetter, PALETTE } from './constants.js';
import { installGC, gcScope } from './geom.js';
import { BX } from './modules/bx.js';
import { LD } from './modules/ld.js';
import { BP } from './modules/bp.js';
import { TP } from './modules/tp.js';
import { CU } from './modules/cu.js';

export { SYS, address, colLetter, PALETTE };
export const MODULES = { BX, LD, TP, BP, CU };
export const TYPES = Object.keys(MODULES);

export function defaults(type) {
  const mod = MODULES[type];
  if (!mod) throw new Error(`未知类型 ${type}`);
  const p = {};
  for (const d of mod.params) p[d.key] = structuredClone(d.def);
  return p;
}

// 补全并夹紧参数
export function normalize(type, params = {}) {
  const mod = MODULES[type];
  const p = { ...defaults(type), ...params };
  for (const d of mod.params) {
    const v = p[d.key];
    if (d.type === 'int' || d.type === 'float') {
      let n = Number(v);
      if (!Number.isFinite(n)) n = d.def;
      if (d.type === 'int') n = Math.round(n);
      if (d.min != null) n = Math.max(d.min, n);
      if (d.max != null) n = Math.min(d.max, n);
      p[d.key] = n;
    } else if (d.type === 'bool') p[d.key] = !!v;
    else if (d.type === 'select') {
      const ok = d.options.map((o) => o[0]);
      const val = d.num ? Number(v) : v;
      p[d.key] = ok.includes(val) ? val : d.def;
    } else if (d.type === 'labels') p[d.key] = Array.isArray(v) ? v.map((s) => String(s ?? '')) : [];
    else if (d.type === 'pockets') p[d.key] = Array.isArray(v) ? v : [];
    else if (d.type === 'text') p[d.key] = String(v ?? '');
  }
  return p;
}

// ── 栗格码 ──────────────────────────────────────────────
// BX-2x1x3-4x2.M   TP-2x2x2-8   LD-2x1.S   BP-5x4.M   BP-F230x180   CU-2x1x3
export function formatCode(type, params) {
  const p = normalize(type, params);
  const mod = MODULES[type];
  let core;
  switch (type) {
    case 'BX': core = `${p.gx}x${p.gy}x${p.gz}` + (p.cols * p.rows > 1 ? `-${p.cols}x${p.rows}` : ''); break;
    case 'TP': core = `${p.gx}x${p.gy}x${TP.plan(p).gz}-${p.tape}`; break;
    case 'LD': core = `${p.gx}x${p.gy}`; break;
    case 'BP': core = p.fit ? `F${fmt(p.fitW)}x${fmt(p.fitD)}` : `${p.gx}x${p.gy}`; break;
    case 'CU': core = `${p.gx}x${p.gy}x${p.gz}`; break;
  }
  let flags = '';
  for (const [f, [k, v]] of Object.entries(mod.flags || {})) if (p[k] === v) flags += f;
  return `${type}-${core}${flags ? '.' + flags : ''}`;
}
const fmt = (n) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(1)));

export function parseCode(code) {
  const s = String(code).trim().toUpperCase().replace(/[×*]/g, 'X').replace(/\s+/g, '');
  const m = s.match(/^([A-Z]{2})-([^.]+?)(?:\.([A-Z]+))?$/);
  if (!m) throw new Error(`栗格码格式不对：${code}`);
  const [, type, body, flagStr = ''] = m;
  const mod = MODULES[type];
  if (!mod) throw new Error(`未知类型 ${type}（可用：${TYPES.join(' ')}）`);
  const p = defaults(type);
  const nums = (str) => str.split('X').map(Number);
  const parts = body.split('-');
  const bad = () => { throw new Error(`栗格码尺寸段不对：${code}`); };
  switch (type) {
    case 'BX': {
      const [gx, gy, gz] = nums(parts[0]); if (!(gx && gy && gz)) bad();
      Object.assign(p, { gx, gy, gz });
      if (parts[1]) { const [c, r] = nums(parts[1]); Object.assign(p, { cols: c || 1, rows: r || 1 }); }
      else Object.assign(p, { cols: 1, rows: 1 });
      break;
    }
    case 'TP': {
      const [gx, gy, gz] = nums(parts[0]); if (!(gx && gy)) bad();
      Object.assign(p, { gx, gy, gz: gz || 0 });
      if (parts[1]) p.tape = Number(parts[1]);
      break;
    }
    case 'LD': { const [gx, gy] = nums(parts[0]); if (!(gx && gy)) bad(); Object.assign(p, { gx, gy }); break; }
    case 'CU': { const [gx, gy, gz] = nums(parts[0]); if (!(gx && gy && gz)) bad(); Object.assign(p, { gx, gy, gz }); break; }
    case 'BP': {
      if (parts[0].startsWith('F')) { const [w, d] = nums(parts[0].slice(1)); if (!(w && d)) bad(); Object.assign(p, { fit: true, fitW: w, fitD: d }); }
      else { const [gx, gy] = nums(parts[0]); if (!(gx && gy)) bad(); Object.assign(p, { gx, gy }); }
      break;
    }
  }
  for (const f of flagStr) {
    const fl = mod.flags?.[f];
    if (!fl) throw new Error(`${type} 不支持标记 .${f}（可用：${Object.keys(mod.flags || {}).join(' ') || '无'}）`);
    p[fl[0]] = fl[1];
  }
  return { type, params: normalize(type, p) };
}

export function info(type, params) {
  const p = normalize(type, params);
  const i = MODULES[type].info(p);
  return { code: formatCode(type, p), ...i };
}

// ── 构建 ────────────────────────────────────────────────
let _M = null;
export async function initManifold(loader) {
  if (_M) return _M;
  const wasm = await loader();
  wasm.setup();
  installGC(wasm);
  _M = wasm;
  return _M;
}

/**
 * 构建一个零件，返回纯数组网格（可跨线程传输）
 * @returns {{ code, positions: Float32Array, indices: Uint32Array, print: {positions, indices}|null, volume, bbox, ms }}
 */
export function buildMesh(M, type, params, opts = {}) {
  const p = normalize(type, params);
  const code = formatCode(type, p);
  const t0 = Date.now();
  return gcScope(() => {
    const res = MODULES[type].build(M, p, { code: opts.engraveCode === false ? '' : code.replace('-', ' ') });
    let model = res.model;
    const st = model.status?.();
    const statusName = typeof st === 'object' ? (st?.constructor?.name || String(st?.value ?? st)) : String(st);
    // display：显示用（如底板 + 挂架装配）；model：打印主体；extras：另外的打印件；ghost：只显示的示意件
    const out = { code, ...meshArrays(res.display || model), volume: model.volume(), status: statusName };
    if (res.ghost) out.ghost = meshArrays(res.ghost);
    if (res.extras) {
      out.extras = res.extras.map((e) => {
        const b = e.model.boundingBox();
        const m = e.model.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]);
        out.volume += e.model.volume() * (e.qty || 1);
        return { name: e.name, qty: e.qty || 1, ...meshArrays(m) };
      });
    }
    const bb = model.boundingBox();
    out.bbox = { min: [...bb.min], max: [...bb.max] };
    // 打印姿态：底面贴 z=0，需要时翻转
    let pm = res.flipForPrint ? model.rotate([180, 0, 0]) : model;
    const pb = pm.boundingBox();
    pm = pm.translate([-(pb.min[0] + pb.max[0]) / 2, -(pb.min[1] + pb.max[1]) / 2, -pb.min[2]]);
    out.print = meshArrays(pm);
    out.ms = Date.now() - t0;
    return out;
  });
}

function meshArrays(m) {
  const mesh = m.getMesh();
  const np = mesh.numProp;
  const vp = mesh.vertProperties;
  const nv = vp.length / np;
  const positions = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    positions[i * 3] = vp[i * np];
    positions[i * 3 + 1] = vp[i * np + 1];
    positions[i * 3 + 2] = vp[i * np + 2];
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}
