// 栗格 LiGrid 图标「格砖」：栗子工作室的栗子（粗棕描边）是一面马赛克墙，每块砖就是一个收纳格，
// 缝是栗壳棕，底下一排是栗底黄；左上抽走了一块（露出黑洞，砖浮在外面）= 一格一物。
// 几何只在这里定义一次：网页 favicon / 顶栏、README 的 logo.svg、exe 的 ICO、Linux 包的 PNG（scripts/logo.mjs 光栅化）、宣传片都用它。
// 坐标是 512×512 的画布。

export const LOGO_COLORS = {
  ink: '#2B170D', // 栗壳棕：描边、砖缝
  hole: '#1A0C05', // 抽走那块砖留下的洞
  orange: '#F2884A', // 栗橙（品牌色）
  yellow: '#F6D055', // 栗底黄
  gloss: '#FFFFFF', // 砖面左上角的高光（半透明）
  cream: '#FCF3E8', // 米白底
};

export const LOGO = {
  stroke: 22, // 外轮廓描边
  // 栗身：起点 + 6 段三次贝塞尔（右上角是尖）
  body: { start: [326, 56], curves: [
    [262, 86, 152, 128, 96, 194], [64, 232, 52, 270, 54, 308], [58, 394, 138, 456, 258, 456],
    [382, 456, 460, 394, 458, 302], [456, 220, 404, 150, 364, 110], [346, 92, 333, 76, 326, 56],
  ] },
  grout: 19, // 砖离轮廓线的距离（描边内侧 11 + 缝 8）；贴边的砖被栗身裁掉
  // 砖：边长、圆角、高光（相对砖中心的一道弧）
  brick: { size: 84, radius: 15, gloss: { d: 'M -28 -6 Q -28 -28 -6 -28', width: 7, opacity: 0.42 } },
  // [中心 x, 中心 y, 颜色, 有没有高光]；按 4×4 格排（间距 100），只留在栗身里的；顺序 = 从上往下、从左往右
  bricks: [
    [307, 92, '#F7A35E', 0],
    [107, 192, '#F59A55', 0], [207, 192, '#F9AC66', 1], [307, 192, '#F2904E', 1], [407, 192, '#EA7E40', 0],
    [107, 292, '#F2904E', 1], [207, 292, '#F59A55', 1], [307, 292, '#EB7E40', 1], [407, 292, '#E06C33', 1],
    [107, 392, '#F9DC6C', 0], [207, 392, '#F6D055', 1], [307, 392, '#F2C748', 1], [407, 392, '#EDBC3E', 0],
  ],
  // 抽出来的那块：bricks 里的第几块，浮到哪、转多少度；描边 16，投影偏移 (6, 18)、不透明度 0.22（都在砖自己的坐标里）
  lifted: { index: 2, to: [145, 96], rot: -12, stroke: 16, shadow: [6, 18, 0.22] },
  // App 图标的米白圆角底，图案缩到 80%、略往下放
  tile: { radius: 116, scale: 0.8, dy: 6 },
};

const pathD = ({ start, curves }, close = false) => `M ${start.join(' ')} ${curves.map((c) => `C ${c.join(' ')}`).join(' ')}${close ? ' Z' : ''}`;
export const LOGO_PATHS = { body: pathD(LOGO.body, true) };

// 一块砖（以砖中心为原点）。extra：额外属性（描边等）
export function brickSVG(color, gloss, extra = '') {
  const { size: s, radius: r, gloss: g } = LOGO.brick;
  return `<rect x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}" rx="${r}" fill="${color}"${extra}/>` +
    (gloss ? `<path d="${g.d}" fill="none" stroke="${LOGO_COLORS.gloss}" stroke-opacity="${g.opacity}" stroke-width="${g.width}" stroke-linecap="round"/>` : '');
}

// 栗子图案本身（不带底），返回 <g> 里的内容。uid 用来区分同一页面里的多个图标（clipPath 的 id）
export function logoMarkInner(uid = 'lg') {
  const C = LOGO_COLORS, L = LOGO, B = LOGO_PATHS.body, s = L.brick.size;
  const lf = L.lifted, [, , lcol] = L.bricks[lf.index];
  const bricks = L.bricks.map(([x, y, col, gl], i) => (i === lf.index
    ? `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="${L.brick.radius}" fill="${C.hole}"/>`
    : `<g transform="translate(${x} ${y})">${brickSVG(col, gl)}</g>`)).join('');
  const [sx, sy, so] = lf.shadow;
  return `<defs><clipPath id="${uid}-c"><path d="${B}"/></clipPath></defs>` +
    `<path d="${B}" fill="${C.ink}" stroke="${C.ink}" stroke-width="${L.stroke}" stroke-linejoin="round"/>` +
    `<g clip-path="url(#${uid}-c)">${bricks}<path d="${B}" fill="none" stroke="${C.ink}" stroke-width="${L.grout * 2}"/></g>` +
    `<g transform="translate(${lf.to[0]} ${lf.to[1]}) rotate(${lf.rot})">` +
    `<rect x="${sx - s / 2}" y="${sy - s / 2}" width="${s}" height="${s}" rx="${L.brick.radius}" fill="${C.ink}" fill-opacity="${so}"/>` +
    brickSVG(lcol, 1, ` stroke="${C.ink}" stroke-width="${lf.stroke}"`) + `</g>`;
}

// 完整的 SVG。tile = true：米白圆角底（App 图标、README）；false：只有栗子（favicon、顶栏）
export function logoSVG({ tile = true, size = 512, uid = 'lg' } = {}) {
  const { radius, scale, dy } = LOGO.tile;
  const inner = logoMarkInner(uid);
  const body = tile
    ? `<rect width="512" height="512" rx="${radius}" fill="${LOGO_COLORS.cream}"/><g transform="translate(${256 - 256 * scale} ${256 - 256 * scale + dy}) scale(${scale})">${inner}</g>`
    : inner;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">${body}</svg>`;
}
