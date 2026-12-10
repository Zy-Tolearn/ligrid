// 测试用：在内存里拼一个最小的 Excel 97（BIFF8）.xls —— 复合文档容器 + Workbook 流。
// 不依赖任何库，也不需要把真实订单（含收货信息）放进仓库。
//   makeXls([{ name, rows: [[cell, …], …] }]) → Uint8Array
//   cell: string（进共享字符串表）| 整数（RK）| 小数（NUMBER）| null
const u16 = (v) => [v & 255, (v >> 8) & 255];
const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const f64 = (v) => { const b = new DataView(new ArrayBuffer(8)); b.setFloat64(0, v, true); return [...new Uint8Array(b.buffer)]; };
const utf16 = (s) => [...s].flatMap((c) => { const k = c.charCodeAt(0); return u16(k); });
const rec = (type, data) => [...u16(type), ...u16(data.length), ...data];
const MAX = 8224;

// SST 超过一条记录的上限时拆进 CONTINUE：字符串头放不下就整个挪到下一段；正文被拆开时新段先写一个字节的「双字节」标志
function sstRecords(strings) {
  const segs = [[...u32(strings.length), ...u32(strings.length)]];
  const cur = () => segs[segs.length - 1];
  for (const s of strings) {
    if (cur().length + 3 > MAX) segs.push([]);
    cur().push(...u16(s.length), 1);
    let chars = utf16(s);
    while (chars.length) {
      const room = (MAX - cur().length) & ~1;
      if (room <= 0) { segs.push([1]); continue; }
      cur().push(...chars.slice(0, room));
      chars = chars.slice(room);
      if (chars.length) segs.push([1]);
    }
  }
  return segs.flatMap((d, i) => rec(i === 0 ? 0x00fc : 0x003c, d));
}

function biff(sheets) {
  const strings = [];
  const sidx = (s) => { let i = strings.indexOf(s); if (i < 0) { i = strings.length; strings.push(s); } return i; };
  const bodies = sheets.map(({ rows }) => {
    const out = rec(0x0809, [...u16(0x0600), ...u16(0x0010), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    rows.forEach((r, ri) => r.forEach((v, ci) => {
      if (v == null) return;
      if (typeof v === 'string') out.push(...rec(0x00fd, [...u16(ri), ...u16(ci), ...u16(0), ...u32(sidx(v))]));
      else if (Number.isInteger(v) && Math.abs(v) < 2 ** 29) out.push(...rec(0x027e, [...u16(ri), ...u16(ci), ...u16(0), ...u32(((v << 2) | 2) >>> 0)]));
      else out.push(...rec(0x0203, [...u16(ri), ...u16(ci), ...u16(0), ...f64(v)]));
    }));
    out.push(...rec(0x000a, []));
    return out;
  });
  const bof = rec(0x0809, [...u16(0x0600), ...u16(0x0005), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const sst = sstRecords(strings);
  const bsLen = sheets.map((s) => 4 + 8 + utf16(s.name).length);
  let pos = bof.length + bsLen.reduce((a, b) => a + b, 0) + sst.length + 4;
  const bounds = sheets.flatMap((s, i) => {
    const r = rec(0x0085, [...u32(pos), 0, 0, s.name.length, 1, ...utf16(s.name)]);
    pos += bodies[i].length;
    return r;
  });
  return new Uint8Array([...bof, ...bounds, ...sst, ...rec(0x000a, []), ...bodies.flat()]);
}

export function makeXls(sheets) {
  let wb = biff(sheets);
  if (wb.length < 4096) { const p = new Uint8Array(4096); p.set(wb); wb = p; } // 留在普通扇区，不进 mini stream
  const nS = Math.ceil(wb.length / 512);
  if (nS + 2 > 128) throw new Error('测试表太大');
  const out = new Uint8Array(512 * (3 + nS));
  const dv = new DataView(out.buffer);
  // 头
  [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1].forEach((b, i) => { out[i] = b; });
  dv.setUint16(0x18, 0x3e, true); dv.setUint16(0x1a, 3, true); dv.setUint16(0x1c, 0xfffe, true);
  dv.setUint16(0x1e, 9, true); dv.setUint16(0x20, 6, true);
  dv.setUint32(0x2c, 1, true); dv.setUint32(0x30, 1, true); dv.setUint32(0x38, 4096, true);
  dv.setUint32(0x3c, 0xfffffffe, true); dv.setUint32(0x44, 0xfffffffe, true);
  for (let i = 0; i < 109; i++) dv.setUint32(0x4c + i * 4, i === 0 ? 0 : 0xffffffff, true);
  // FAT（扇区 0）：0 = FAT 自己，1 = 目录，2.. = Workbook 链
  const fat = (k, v) => dv.setUint32(512 + k * 4, v, true);
  for (let k = 0; k < 128; k++) fat(k, 0xffffffff);
  fat(0, 0xfffffffd); fat(1, 0xfffffffe);
  for (let k = 0; k < nS; k++) fat(2 + k, k === nS - 1 ? 0xfffffffe : 3 + k);
  // 目录（扇区 1）：根 + Workbook
  const dir = (n, name, type, start, size, child) => {
    const o = 1024 + n * 128;
    utf16(name).forEach((b, i) => { out[o + i] = b; });
    dv.setUint16(o + 0x40, (name.length + 1) * 2, true);
    out[o + 0x42] = type; out[o + 0x43] = 1;
    dv.setUint32(o + 0x44, 0xffffffff, true); dv.setUint32(o + 0x48, 0xffffffff, true); dv.setUint32(o + 0x4c, child, true);
    dv.setUint32(o + 0x74, start, true); dv.setUint32(o + 0x78, size, true);
  };
  dir(0, 'Root Entry', 5, 0xfffffffe, 0, 1);
  dir(1, 'Workbook', 2, 2, wb.length, 0xffffffff);
  out.set(wb, 512 * 3);
  return out;
}
