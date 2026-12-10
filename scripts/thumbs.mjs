// 生成组件库缩略图 → app/thumbs/*.png
//   --out <目录>  换个输出目录    --scale <n>  放大 n 倍（分享站用 2 倍）
import fs from 'node:fs';
import Module from 'manifold-3d';
import { initManifold, buildMesh, parseCode, normalize } from '../src/core/index.js';
import { PRESETS } from '../src/core/presets.js';
import { defaultColor } from '../src/core/scene.js';
import { binDims } from '../src/core/modules/_bin.js';
import { hingeFrame } from '../src/core/modules/_hinge.js';
import { renderRGBA, encodePNG } from '../src/node/render.js';
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = arg('--out', 'app/thumbs'), SCALE = Number(arg('--scale', 1)) || 1;
const M = await initManifold(Module);
fs.mkdirSync(OUT, { recursive: true });

// 翻盖掀开 deg 度后放到盒口上（绕合页轴旋转顶点）
function openLid(positions, W, D, zRim, deg) {
  const { yA, zA } = hingeFrame(W, D, 0);
  const a = (-deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const y = positions[i + 1] - yA, z = positions[i + 2] - zA;
    out[i] = positions[i];
    out[i + 1] = y * c - z * s + yA;
    out[i + 2] = y * s + z * c + zA + zRim;
  }
  return out;
}

for (const pr of PRESETS) {
  const { type, params } = parseCode(pr.code);
  const p = normalize(type, { ...params, ...(pr.params || {}) });
  const r = buildMesh(M, type, p);
  const color = type === 'BP' ? '#5A5E66' : defaultColor(type);
  const meshes = [{ positions: r.positions, indices: r.indices, color }];
  if (pr.lid) {
    const l = parseCode(pr.lid.code);
    const lr = buildMesh(M, l.type, { ...l.params, gx: p.gx, gy: p.gy, _host: p });
    const { W, D, zRim } = binDims(p.gx, p.gy, p.gz, false);
    meshes.push({ positions: openLid(lr.positions, W, D, zRim, 100), indices: lr.indices, color: pr.lid.color || defaultColor('LD') });
  }
  const img = renderRGBA(meshes, { width: 220 * SCALE, height: 150 * SCALE, view: pr.view || { az: 30, el: 34 }, transparent: true, flat: true, pad: 0.1 });
  fs.writeFileSync(`${OUT}/${pr.id}.png`, encodePNG(img));
  console.log('✓', pr.id, pr.code);
}
