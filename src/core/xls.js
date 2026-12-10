// 最小的 .xls（Excel 97–2003，BIFF8）读取器：只取单元格的值，够读立创商城导出的订单 / BOM。
// 纯 JS，只用 Uint8Array / DataView / TextDecoder，浏览器和 Node 共用，不依赖任何库。
//   readXls(bytes) → [{ name, rows: [[cell, …], …] }, …]   cell 是 string | number | null
// 结构：复合文档（CFB）容器 → Workbook 流 → BIFF 记录（SST 共享字符串 + 每张表的单元格记录）。

const ENDOFCHAIN = 0xfffffffe, FREESECT = 0xffffffff;

// ── 复合文档（CFB）──
function cfbStream(u8, wanted) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0xe011cfd0 || dv.getUint32(4, true) !== 0xe11ab1a1) throw new Error('不是 .xls 文件（缺少复合文档头）');
  const secSize = 1 << dv.getUint16(0x1e, true);
  const miniSize = 1 << dv.getUint16(0x20, true);
  const cutoff = dv.getUint32(0x38, true);
  const sec = (n) => (n + 1) * secSize;
  // FAT 扇区表：头部 109 个 + DIFAT 链
  const fatSecs = [];
  for (let i = 0; i < 109; i++) { const s = dv.getUint32(0x4c + i * 4, true); if (s < ENDOFCHAIN) fatSecs.push(s); }
  let dif = dv.getUint32(0x44, true);
  for (let guard = 0; dif < ENDOFCHAIN && guard < 1e5; guard++) {
    const o = sec(dif), per = secSize / 4 - 1;
    for (let i = 0; i < per; i++) { const s = dv.getUint32(o + i * 4, true); if (s < ENDOFCHAIN) fatSecs.push(s); }
    dif = dv.getUint32(o + per * 4, true);
  }
  const fat = new Uint32Array(fatSecs.length * (secSize / 4));
  fatSecs.forEach((s, k) => { for (let i = 0; i < secSize / 4; i++) fat[k * (secSize / 4) + i] = dv.getUint32(sec(s) + i * 4, true); });
  const chain = (start, table) => {
    const out = [];
    for (let s = start; s < ENDOFCHAIN && s !== FREESECT && out.length < table.length + 1; s = table[s]) out.push(s);
    return out;
  };
  const readChain = (start, size) => {
    const out = new Uint8Array(size);
    let p = 0;
    for (const s of chain(start, fat)) {
      if (p >= size) break;
      const n = Math.min(secSize, size - p);
      out.set(u8.subarray(sec(s), sec(s) + n), p);
      p += n;
    }
    return out;
  };
  // 目录
  const dirStart = dv.getUint32(0x30, true);
  const dirBytes = readChain(dirStart, chain(dirStart, fat).length * secSize);
  const ddv = new DataView(dirBytes.buffer);
  const entries = [];
  for (let o = 0; o + 128 <= dirBytes.length; o += 128) {
    const nlen = ddv.getUint16(o + 0x40, true);
    const type = dirBytes[o + 0x42];
    if (!type) continue;
    let name = '';
    for (let i = 0; i + 2 < nlen && i < 64; i += 2) name += String.fromCharCode(ddv.getUint16(o + i, true));
    entries.push({ name, type, start: ddv.getUint32(o + 0x74, true), size: ddv.getUint32(o + 0x78, true) });
  }
  const root = entries.find((e) => e.type === 5);
  const ent = entries.find((e) => e.type === 2 && wanted.includes(e.name));
  if (!ent) throw new Error('.xls 里没有工作簿数据');
  if (ent.size >= cutoff || !root) return readChain(ent.start, ent.size);
  // 小流：在 mini stream 里，按 mini FAT 取
  const ministream = readChain(root.start, root.size);
  const mfStart = dv.getUint32(0x3c, true);
  const mfBytes = readChain(mfStart, chain(mfStart, fat).length * secSize);
  const mdv = new DataView(mfBytes.buffer);
  const minifat = new Uint32Array(mfBytes.length / 4).map((_, i) => mdv.getUint32(i * 4, true));
  const out = new Uint8Array(ent.size);
  let p = 0;
  for (const s of chain(ent.start, minifat)) {
    if (p >= ent.size) break;
    const n = Math.min(miniSize, ent.size - p);
    out.set(ministream.subarray(s * miniSize, s * miniSize + n), p);
    p += n;
  }
  return out;
}

// ── BIFF8 ──
const utf16 = new TextDecoder('utf-16le');
const latin1 = (u8, a, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(u8[a + i]); return s; };

function rk(v) {
  let x;
  if (v & 2) x = v >> 2; // 30 位有符号整数
  else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xfffffffc, true); x = b.getFloat64(0, true); }
  return v & 1 ? x / 100 : x;
}

// SST 可能被拆进若干 CONTINUE 记录：字符串正文跨段时，新段开头多一个「是否双字节」标志
function readSST(segs) {
  let si = 0, p = 8;
  const cur = () => segs[si];
  const need = () => { while (si < segs.length && p >= cur().length) { si++; p = 0; } };
  const u8 = () => { need(); return cur()[p++]; };
  const u16 = () => u8() | (u8() << 8);
  const u32 = () => (u16() | (u16() << 16)) >>> 0;
  const skip = (n) => { while (n > 0) { need(); const k = Math.min(n, cur().length - p); p += k; n -= k; } };
  const total = segs[0].length >= 8 ? new DataView(segs[0].buffer, segs[0].byteOffset).getUint32(4, true) : 0;
  const out = [];
  for (let k = 0; k < total; k++) {
    need();
    if (si >= segs.length) break;
    let cch = u16();
    const flags = u8();
    let wide = flags & 1;
    const runs = flags & 8 ? u16() : 0;
    const ext = flags & 4 ? u32() : 0;
    let s = '';
    while (cch > 0) {
      // 正文跨进下一段（包括字符串头刚好写满上一段的情况）：新段第一个字节是「是否双字节」标志
      if (p >= cur().length) { si++; p = 0; if (si >= segs.length) break; wide = cur()[p++] & 1; }
      const seg = cur();
      const n = Math.min(cch, Math.floor((seg.length - p) / (wide ? 2 : 1)));
      if (n <= 0) { p = seg.length; continue; }
      s += wide ? utf16.decode(seg.subarray(p, p + n * 2)) : latin1(seg, p, n);
      p += n * (wide ? 2 : 1);
      cch -= n;
    }
    skip(runs * 4 + ext);
    out.push(s);
  }
  return out;
}

function xlString(u8, o, lenBytes = 2) {
  const cch = lenBytes === 2 ? u8[o] | (u8[o + 1] << 8) : u8[o];
  const flags = u8[o + lenBytes];
  const a = o + lenBytes + 1;
  return flags & 1 ? utf16.decode(u8.subarray(a, a + cch * 2)) : latin1(u8, a, cch);
}

export function readXls(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const wb = cfbStream(bytes, ['Workbook', 'Book']);
  const dv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
  // 按记录切开，SST 连同后面的 CONTINUE 一起收集
  const recs = [];
  for (let o = 0; o + 4 <= wb.length;) {
    const type = dv.getUint16(o, true), len = dv.getUint16(o + 2, true);
    recs.push({ type, off: o, data: wb.subarray(o + 4, o + 4 + len) });
    o += 4 + len;
  }
  let sst = [];
  const sheets = [];
  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    if (r.type === 0x00fc) {
      const segs = [r.data];
      while (recs[i + 1]?.type === 0x003c) segs.push(recs[++i].data);
      sst = readSST(segs);
    } else if (r.type === 0x0085) {
      const d = r.data, ddv = new DataView(d.buffer, d.byteOffset, d.byteLength);
      if (d[5] === 0) sheets.push({ pos: ddv.getUint32(0, true), name: xlString(d, 6, 1) }); // 只要普通工作表
    }
  }
  return sheets.map(({ pos, name }) => {
    const rows = [];
    const put = (r, c, v) => { (rows[r] ||= [])[c] = v; };
    let k = recs.findIndex((r) => r.off === pos);
    let pendingFormula = null;
    for (k = k < 0 ? recs.length : k + 1; k < recs.length; k++) {
      const { type, data: d } = recs[k];
      if (type === 0x000a) break; // EOF
      const g = new DataView(d.buffer, d.byteOffset, d.byteLength);
      const row = d.length >= 4 ? g.getUint16(0, true) : 0, col = d.length >= 4 ? g.getUint16(2, true) : 0;
      if (type === 0x00fd) put(row, col, sst[g.getUint32(6, true)] ?? '');
      else if (type === 0x0203) put(row, col, g.getFloat64(6, true));
      else if (type === 0x027e) put(row, col, rk(g.getUint32(6, true)));
      else if (type === 0x0204) put(row, col, xlString(d, 6));
      else if (type === 0x00bd) {
        const last = g.getUint16(d.length - 2, true);
        for (let c = col, o = 4; c <= last; c++, o += 6) put(row, c, rk(g.getUint32(o + 2, true)));
      } else if (type === 0x0006) {
        if (g.getUint16(12, true) === 0xffff) { if (d[6] === 0) pendingFormula = [row, col]; else if (d[6] === 1) put(row, col, d[8] ? 'TRUE' : 'FALSE'); }
        else put(row, col, g.getFloat64(6, true));
      } else if (type === 0x0207 && pendingFormula) { put(...pendingFormula, xlString(d, 0)); pendingFormula = null; }
    }
    for (let r = 0; r < rows.length; r++) rows[r] = Array.from(rows[r] || [], (v) => (v === undefined ? null : v));
    return { name, rows };
  });
}
