// 零依赖软件光栅化预览（Node）：正交投影 + 平面着色 + 描边，输出 PNG
import zlib from 'node:zlib';

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const hex = (h) => { const n = parseInt(String(h).replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

const VIEWS = {
  iso: { az: 32, el: 32 },
  iso2: { az: -38, el: 38 },
  top: { az: 0, el: 89.9 },
  front: { az: 0, el: 0.1 },
  back: { az: 180, el: 35 },
};

/**
 * meshes: [{ positions, indices, color, offset:[x,y,z] }]
 * opt: { width, height, view: 'iso'|'top'|..., bg, pad, title }
 */
export function renderRGBA(meshes, opt = {}) {
  const SS = 2;
  const W = (opt.width || 900) * SS, H = (opt.height || 640) * SS;
  const v = typeof opt.view === 'object' ? opt.view : VIEWS[opt.view || 'iso'];
  const az = (v.az * Math.PI) / 180, el = (v.el * Math.PI) / 180;
  const c = norm([Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el)]);
  const f = [-c[0], -c[1], -c[2]];
  const r = norm(cross(f, [0, 0, 1]));
  const u = cross(r, f);
  // 包围盒（屏幕空间）
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (const m of meshes) {
    const P = m.positions, o = m.offset || [0, 0, 0];
    for (let i = 0; i < P.length; i += 3) {
      const p = [P[i] + o[0], P[i + 1] + o[1], P[i + 2] + o[2]];
      const sx = dot(p, r), sy = dot(p, u);
      if (sx < minx) minx = sx; if (sx > maxx) maxx = sx; if (sy < miny) miny = sy; if (sy > maxy) maxy = sy;
    }
  }
  const pad = (opt.pad ?? 0.08);
  const scale = Math.min((W * (1 - 2 * pad)) / (maxx - minx || 1), (H * (1 - 2 * pad)) / (maxy - miny || 1));
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
  const toS = (p) => [W / 2 + (dot(p, r) - cx) * scale, H / 2 - (dot(p, u) - cy) * scale, dot(p, c)];

  const zb = new Float32Array(W * H).fill(-Infinity);
  const nb = new Float32Array(W * H * 3);
  const cb = new Float32Array(W * H * 3);
  const L1 = norm([0.45, -0.6, 0.85]), L2 = norm([-0.7, 0.3, 0.4]);

  for (const m of meshes) {
    const P = m.positions, I = m.indices, o = m.offset || [0, 0, 0];
    const base = hex(m.color || '#FFFFFF').map((x) => x / 255);
    const S = new Float32Array((P.length / 3) * 3);
    for (let i = 0; i < P.length; i += 3) {
      const s = toS([P[i] + o[0], P[i + 1] + o[1], P[i + 2] + o[2]]);
      S[i] = s[0]; S[i + 1] = s[1]; S[i + 2] = s[2];
    }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3;
      const e1 = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]];
      const e2 = [P[d] - P[a], P[d + 1] - P[a + 1], P[d + 2] - P[a + 2]];
      const n = norm(cross(e1, e2));
      if (dot(n, c) <= 0) continue; // 背面剔除
      const lam = 0.38 + 0.52 * Math.max(0, dot(n, L1)) + 0.18 * Math.max(0, dot(n, L2)) + 0.08 * n[2];
      const col = base.map((x) => Math.min(1, x * lam));
      const x0 = S[a], y0 = S[a + 1], z0 = S[a + 2], x1 = S[b], y1 = S[b + 1], z1 = S[b + 2], x2 = S[d], y2 = S[d + 1], z2 = S[d + 2];
      const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.abs(area) < 1e-9) continue;
      const bx0 = Math.max(0, Math.floor(Math.min(x0, x1, x2))), bx1 = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
      const by0 = Math.max(0, Math.floor(Math.min(y0, y1, y2))), by1 = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      for (let y = by0; y <= by1; y++) {
        const py = y + 0.5;
        for (let x = bx0; x <= bx1; x++) {
          const px = x + 0.5;
          const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
          const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const z = w0 * z0 + w1 * z1 + w2 * z2;
          const k = y * W + x;
          if (z <= zb[k]) continue;
          zb[k] = z;
          nb[k * 3] = n[0]; nb[k * 3 + 1] = n[1]; nb[k * 3 + 2] = n[2];
          cb[k * 3] = col[0]; cb[k * 3 + 1] = col[1]; cb[k * 3 + 2] = col[2];
        }
      }
    }
  }
  // 描边：法线 / 深度不连续
  const bg = hex(opt.bg || '#F3F4F6').map((x) => x / 255);
  const out = new Float32Array(W * H * 3);
  const depthTol = Math.max(0.6, 4 / scale);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x;
    if (zb[k] === -Infinity) {
      const g = opt.flat ? 1 : 1 - (y / H) * 0.05;
      out[k * 3] = bg[0] * g; out[k * 3 + 1] = bg[1] * g; out[k * 3 + 2] = bg[2] * g;
      continue;
    }
    let edge = 0;
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const xx = x + dx, yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      const kk = yy * W + xx;
      if (zb[kk] === -Infinity) { edge = Math.max(edge, 0.55); continue; }
      const nd = nb[k * 3] * nb[kk * 3] + nb[k * 3 + 1] * nb[kk * 3 + 1] + nb[k * 3 + 2] * nb[kk * 3 + 2];
      if (nd < 0.82) edge = Math.max(edge, 0.32);
      if (Math.abs(zb[k] - zb[kk]) > depthTol) edge = Math.max(edge, 0.45);
    }
    const dk = 1 - edge * 0.55;
    out[k * 3] = cb[k * 3] * dk; out[k * 3 + 1] = cb[k * 3 + 1] * dk; out[k * 3 + 2] = cb[k * 3 + 2] * dk;
  }
  // 下采样
  const w = W / SS, h = H / SS;
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let rr = 0, gg = 0, bb = 0, cov = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) {
      const q = (y * SS + j) * W + (x * SS + i), k = q * 3;
      // 透明背景：只平均有物体的子像素，覆盖率作为 alpha（浅色 / 深色界面都能用）
      if (opt.transparent && zb[q] === -Infinity) continue;
      rr += out[k]; gg += out[k + 1]; bb += out[k + 2]; cov++;
    }
    const n = opt.transparent ? Math.max(1, cov) : SS * SS, o = (y * w + x) * 4;
    rgba[o] = Math.round((rr / n) * 255); rgba[o + 1] = Math.round((gg / n) * 255); rgba[o + 2] = Math.round((bb / n) * 255);
    rgba[o + 3] = opt.transparent ? Math.round((cov / (SS * SS)) * 255) : 255;
  }
  return { rgba, width: w, height: h };
}

// 多视图拼接
export function renderSheet(meshes, views = ['iso', 'top'], opt = {}) {
  const tiles = views.map((v) => renderRGBA(meshes, { ...opt, view: v }));
  const w = tiles.reduce((s, t) => s + t.width, 0), h = Math.max(...tiles.map((t) => t.height));
  const rgba = new Uint8Array(w * h * 4);
  let x0 = 0;
  for (const t of tiles) {
    for (let y = 0; y < t.height; y++) rgba.set(t.rgba.subarray(y * t.width * 4, (y + 1) * t.width * 4), (y * w + x0) * 4);
    x0 += t.width;
  }
  return { rgba, width: w, height: h };
}

export function encodePNG({ rgba, width, height }) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) >>> 0 : crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
