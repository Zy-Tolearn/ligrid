// 首次打开的交互式教程：聚光灯 + 卡片，部分步骤要用户真的动手（点盒子、掀盖子）
//   · 第一次打开自动开始；做完或结束后记在 localStorage（gewu.tour = done）
//   · 右上角 ? 按钮随时重看；URL 加 ?tour=0 关掉，?tour=1 强制开始（截图用）
//   · 不拦截点击：遮罩只是变暗，用户随时可以直接操作；有弹窗时教程先让开
import { MODULES } from '/src/core/index.js';

const KEY = 'gewu.tour';

export function createTour(ctx) {
  const { S, viewer, select, $ } = ctx;
  let root = null, idx = 0, steps = [], raf = 0, passTimer = 0, last = '';

  // 示例零件：优先挑一个带翻盖的盒子
  const demoBox = () => {
    const laid = S.laid.filter((i) => i.type !== 'BP' && !i.on && !i.hidden);
    return laid.find((i) => i.params.hinge && S.laid.some((c) => c.on === i.id)) || laid[0] || null;
  };
  const leftTab = (t) => $(`.tabs[data-for="left"] [data-tab="${t}"]`)?.click();
  const rightTab = (t) => $(`.tabs[data-for="right"] [data-tab="${t}"]`)?.click();
  const selItem = () => S.laid.find((i) => i.id === S.sel);

  // 把栗格码念成一句话（跟着当前选中的零件走，和黑卡片上的码对得上）
  function explain(it) {
    const p = it.params, name = MODULES[it.type]?.name || it.type;
    const parts = [name];
    if (p.gx) parts.push(`${p.gx}×${p.gy} 格`);
    if (p.gz) parts.push(`${p.gz} 层高`);
    if (it.type === 'BX' && p.cols) parts.push(`${p.cols}×${p.rows} 分格`);
    if (p.hinge || p.style === 'hinge') parts.push('翻盖');
    if (p.magnets) parts.push('磁铁');
    return parts.join(' · ');
  }

  function build() {
    const box = demoBox();
    return [
      {
        title: '欢迎来到栗格',
        body: `参数化的 Gridfinity 收纳系统。记住两个数就够了：<b>1 格 = 42 mm</b> 管宽和深，<b>1 层 = 7 mm</b> 管高。下面花 40 秒认识一下界面。`,
        art: ART.grid,
        next: '开始',
      },
      {
        target: '#paneLayers', side: 'right', hl: '#layers .l-addr',
        title: '图层与位置码',
        body: `每行一个零件，盖子缩进在盒子下面。右侧的小标签是<b>位置码</b>：<code>C2</code> = C 列第 2 行（列从左往右，行从前往后，像棋盘）。完整写法前面加底板号：<code>A·C2</code>。`,
        enter: () => leftTab('layers'),
      },
      box && {
        target: '#viewport', side: 'inside', ring: () => box.id,
        title: '试一试：点一个盒子',
        body: `在 3D 里单击圈出的盒子。<b>第一次点选中整组</b>（盒 + 盖），再点一次深入到盖子。按住拖动可以换格子，方向键一格一格挪。`,
        try: '在 3D 里点一下盒子',
        enter: () => select(null),
        check: () => !!selItem() && selItem().type !== 'BP',
        ok: () => `已选中 ${selItem()?.address || ''}`,
      },
      {
        target: '#paneDesign', side: 'left',
        title: '这串字就是零件本身',
        body: () => {
          const it = selItem() || box;
          return it
            ? `黑卡片上的 <code>${it.code}</code> 是它的<b>栗格码</b>：${explain(it)}。复制给朋友、敲进命令行、或者念给 Claude，出来的都是同一个零件。下面的参数一改，3D 马上跟着变。`
            : `每个零件都有一个<b>栗格码</b>，复制给朋友、敲进命令行、或者念给 Claude，出来的都是同一个零件。`;
        },
        enter: () => { rightTab('design'); if (!S.sel && box) select(box.id); },
      },
      {
        target: '[data-act="spread"]', side: 'top', pad: 4, lite: true,
        title: '点盒子就开盖',
        body: `在 3D 里点一下盒子：盖子自动掀开，每一格上浮出装的物料和数量；点空白处合上。<kbd>O</kbd> 全部开盖，<kbd>T</kbd> 摊开叠着的盒子，<kbd>⇧</kbd><kbd>T</kbd> 把所有收纳摆在一起看。`,
        try: '在 3D 里点一个盒子',
        enter: () => { if (S.sel) select(null); },
        check: () => !!S.sel && viewer.flags.open,
        ok: () => '盖子掀开了',
        hold: 1800,
      },
      {
        target: '#paneAssets', side: 'right',
        title: '组件库',
        body: `点一下就加进项目，自动放到底板的第一个空位。上面的输入框可以直接敲栗格码回车；顶部命令栏 <kbd>Ctrl</kbd> <kbd>K</kbd> 也行。`,
        enter: () => leftTab('assets'),
        leave: () => leftTab('layers'),
      },
      {
        target: '#shelf', side: 'right',
        title: '收纳',
        body: `你所有的收纳都在这里，一套一行，右边是它装了几种物料。在 Claude Code 里新建的收纳也会马上出现在这儿。`,
      },
      {
        target: '#paneMats', side: 'right',
        title: '物料',
        body: `分格上写的标签就是物料：<code>10k</code>、<code>100n</code> 会按盒子一格一格列出来。点一条，3D 里掀开盒盖、点亮那一格，右边可以填数量、型号、用在哪个项目。按项目、种类筛选，也能看全部收纳。`,
        enter: () => leftTab('mats'),
        leave: () => leftTab('layers'),
      },
      {
        target: '[data-act="wizard"]', side: 'left', pad: 4,
        title: '底板与打印机',
        body: `选放在<b>桌面</b>还是挂在 <b>IKEA SKÅDIS 洞洞板</b>上，再选拓竹打印机型号，生成一次就能打完的底板。`,
        enter: () => { rightTab('design'); select(null); },
      },
      {
        target: '#btnExportAll', side: 'bottom', pad: 4,
        title: '去打印',
        body: `按热床自动分盘、按 AMS 里装的耗材颜色配槽位，一键送进 Bambu Studio。`,
      },
      {
        target: '#btnTour', side: 'bottom', pad: 4,
        title: '就这些',
        body: `想再看一遍，点这个问号。右边「计数规则」是速查表，左边的按钮切换深浅色。常用键：<kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> 切视角、<kbd>F</kbd> 聚焦选中、<kbd>X</kbd> 剖面。`,
        next: '开始用',
      },
    ].filter(Boolean);
  }

  function start() {
    stop(false);
    steps = build();
    idx = 0;
    root = document.createElement('div');
    root.className = 'tour';
    root.innerHTML = `<div class="tour-spot"></div><div class="tour-ring"></div>
      <div class="tour-card" role="dialog" aria-modal="false" aria-labelledby="tourTitle"></div>`;
    document.body.appendChild(root);
    root.querySelector('.tour-card').addEventListener('click', onClick);
    window.addEventListener('keydown', onKey, true);
    show(0);
    requestAnimationFrame(() => root?.classList.add('in'));
    const loop = () => { place(); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
  }

  function stop(markDone = true) {
    if (markDone) { try { localStorage.setItem(KEY, 'done'); } catch { /* 隐私模式 */ } }
    if (!root) return;
    steps[idx]?.leave?.();
    cancelAnimationFrame(raf); clearTimeout(passTimer);
    window.removeEventListener('keydown', onKey, true);
    document.querySelectorAll('.tour-hl').forEach((x) => x.classList.remove('tour-hl'));
    const r = root; root = null;
    r.classList.remove('in');
    setTimeout(() => r.remove(), 220);
  }

  function show(k) {
    clearTimeout(passTimer);
    if (k !== idx) steps[idx]?.leave?.();
    document.querySelectorAll('.tour-hl').forEach((x) => x.classList.remove('tour-hl'));
    idx = Math.max(0, Math.min(steps.length - 1, k));
    const st = steps[idx];
    st.done = false;
    st.enter?.();
    // 进来时已经满足条件（比如本来就选着盒子）：不自动跳走，显示「已经会了」，等用户点下一步
    st.armed = !(st.check && st.check());
    if (st.hl) document.querySelectorAll(st.hl).forEach((x) => x.classList.add('tour-hl'));
    const card = root.querySelector('.tour-card');
    const n = steps.length - 1; // 欢迎页不计数
    const body = typeof st.body === 'function' ? st.body() : st.body;
    card.innerHTML = `
      ${st.art || ''}
      <div class="tour-k">${idx === 0 ? '新手指引' : `${idx} / ${n}`}</div>
      <h3 id="tourTitle">${st.title}</h3>
      <p>${body}</p>
      ${st.try ? `<div class="tour-try"><i></i><span>${st.try}</span></div>` : ''}
      <div class="tour-foot">
        <div class="tour-dots">${idx === 0 ? '' : steps.slice(1).map((_, i) => `<b class="${i + 1 === idx ? 'on' : i + 1 < idx ? 'done' : ''}"></b>`).join('')}</div>
        ${idx < steps.length - 1 ? `<button class="btn ghost sm" data-t="skip">${idx === 0 ? '跳过' : '结束指引'}</button>` : ''}
        ${idx > 0 ? '<button class="btn line sm" data-t="back">上一步</button>' : ''}
        ${st.try
          ? '<button class="btn line sm" data-t="next">先跳过</button>'
          : `<button class="btn primary sm" data-t="next">${st.next || '下一步'}</button>`}
      </div>`;
    card.classList.toggle('wide', !!st.art);
    root.classList.toggle('lite', !!st.lite);
    last = '';
    card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
    if (!st.armed) markDone(st, card, true);
    setTimeout(() => card.querySelector('[data-t="next"]')?.focus({ preventScroll: true }), 30);
  }

  // 交互步骤完成：提示变绿，「先跳过」变成主按钮「下一步」
  function markDone(st, card, already) {
    st.done = true;
    const t = card.querySelector('.tour-try');
    if (t) { t.classList.add('ok'); t.querySelector('span').textContent = already ? `已经会了 · ${st.ok?.() || ''}` : st.ok?.() || '完成'; }
    const nb = card.querySelector('[data-t="next"]');
    if (nb) { nb.textContent = '下一步'; nb.classList.replace('line', 'primary'); nb.focus({ preventScroll: true }); }
  }

  function next() { if (idx >= steps.length - 1) return stop(true); show(idx + 1); }

  function onClick(e) {
    const b = e.target.closest('[data-t]');
    if (!b) return;
    if (b.dataset.t === 'next') next();
    else if (b.dataset.t === 'back') show(idx - 1);
    else stop(true);
  }

  // 只接管 Esc（结束教程）；回车 / 空格由聚焦的「下一步」按钮处理，方向键留给挪零件
  function onKey(e) {
    if (!root || e.key !== 'Escape') return;
    if (document.querySelector('#modal:not(.hidden)')) return; // 先关弹窗
    e.stopPropagation(); e.preventDefault();
    stop(true);
  }

  // 每帧：对齐聚光灯 / 圈 / 卡片，检查交互步骤是否完成
  function place() {
    if (!root) return;
    const st = steps[idx];
    const spot = root.querySelector('.tour-spot'), ring = root.querySelector('.tour-ring'), card = root.querySelector('.tour-card');
    // 有弹窗（计数规则、底板向导）时教程让开
    const paused = !!document.querySelector('#modal:not(.hidden)');
    root.classList.toggle('paused', paused);
    if (paused) return;
    const vw = innerWidth, vh = innerHeight;
    const el = st.target && document.querySelector(st.target);
    let r = null;
    if (el && el.offsetParent !== null) {
      const b = el.getBoundingClientRect();
      const p = st.pad ?? 6, e = 4; // 聚光框不出窗口边
      const x0 = Math.max(e, b.left - p), y0 = Math.max(e, b.top - p);
      const x1 = Math.min(vw - e, b.right + p), y1 = Math.min(vh - e, b.bottom + p);
      r = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    }
    // 交互步骤：只有进来时还没做的，做完才自动进下一步
    if (st.check && !st.done && st.check()) {
      markDone(st, card, false);
      st.passed?.();
      if (st.armed) passTimer = setTimeout(next, st.hold || 1300);
    }
    // 圈出示例盒子
    let ringKey = 'none';
    if (st.ring && !st.done) {
      const id = st.ring();
      const host = document.querySelector('#viewport').getBoundingClientRect();
      const q = id && viewer.screenOf(id);
      if (q?.ok) {
        const R = Math.max(26, Math.min(90, q.r * 0.72));
        ringKey = `${Math.round(host.left + q.x)},${Math.round(host.top + q.y)},${Math.round(R)}`;
      }
    }
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const pos = cardPos(r, st.side, cw, ch, vw, vh);
    const key = `${r ? [r.x, r.y, r.w, r.h].map(Math.round).join(',') : 'c'}|${ringKey}|${pos.join(',')}`;
    if (key === last) return;
    last = key;
    if (r) Object.assign(spot.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', borderRadius: (st.pad ?? 6) <= 4 ? '9px' : '12px' });
    else Object.assign(spot.style, { left: vw / 2 + 'px', top: vh / 2 + 'px', width: '0px', height: '0px' });
    spot.classList.toggle('none', !r);
    if (ringKey !== 'none') {
      const [x, y, R] = ringKey.split(',').map(Number);
      Object.assign(ring.style, { left: x - R + 'px', top: y - R * 0.62 + 'px', width: R * 2 + 'px', height: R * 1.24 + 'px' });
      ring.classList.add('on');
    } else ring.classList.remove('on');
    card.style.left = pos[0] + 'px';
    card.style.top = pos[1] + 'px';
  }

  function cardPos(r, side, cw, ch, vw, vh) {
    const m = 14, g = 12;
    const clampX = (x) => Math.max(m, Math.min(vw - cw - m, x));
    const clampY = (y) => Math.max(m, Math.min(vh - ch - m, y));
    if (!r) return [Math.round((vw - cw) / 2), Math.round((vh - ch) / 2 - 20)];
    const tries = {
      right: () => r.x + r.w + g + cw <= vw - m && [r.x + r.w + g, clampY(r.y + 8)],
      left: () => r.x - g - cw >= m && [r.x - g - cw, clampY(r.y + 8)],
      bottom: () => r.y + r.h + g + ch <= vh - m && [clampX(r.x + r.w - cw), r.y + r.h + g],
      top: () => r.y - g - ch >= m && [clampX(r.x + r.w / 2 - cw / 2), r.y - g - ch],
      inside: () => [clampX(r.x + 20), clampY(r.y + 20)],
    };
    const order = [side, 'right', 'left', 'bottom', 'top', 'inside'];
    for (const s of order) { const p = s && tries[s]?.(); if (p) return p.map(Math.round); }
    return [Math.round((vw - cw) / 2), Math.round((vh - ch) / 2)];
  }

  // 第一次打开：等项目和弹窗都就绪再开始
  function auto(q = new URLSearchParams(location.search).get('tour')) {
    if (q === '0') return;
    let done = false;
    try { done = localStorage.getItem(KEY) === 'done'; } catch { /* 隐私模式 */ }
    if (done && q !== '1') return;
    const t0 = Date.now();
    // 等弹窗关掉、零件都生成完（最多等 20 秒）再开始，免得画面还在跳
    const built = () => S.laid.every((i) => i.hidden || S.meshes.has(i.id)) || Date.now() - t0 > 20000;
    const ready = () => !document.querySelector('#modal:not(.hidden)') && S.laid.length > 0 && built();
    const wait = () => (ready() ? setTimeout(start, 500) : Date.now() - t0 < 120000 && setTimeout(wait, 400));
    wait();
  }

  return { start, stop, auto, get active() { return !!root; } };
}

// 欢迎卡插图：2×1 底板上放一个 2×1×3 的四格盒，标出格和层
function artGrid() {
  const k = 1.0, kz = 1.45;
  const P = (x, y, z) => [(x - y) * 0.866 * k, (x + y) * 0.5 * k - z * k * kz];
  const f1 = (v) => v.toFixed(1);
  const poly = (a, c) => `<polygon points="${a.map((p) => P(...p).map(f1).join(',')).join(' ')}" class="${c}"/>`;
  const line = (a, b, c) => { const [x1, y1] = P(...a), [x2, y2] = P(...b); return `<line x1="${f1(x1)}" y1="${f1(y1)}" x2="${f1(x2)}" y2="${f1(y2)}" class="${c}"/>`; };
  const bw = 84, bd = 42, t = 4, h = 21;
  let g = '';
  // 底板（和盒子同尺寸，中间一条格线）
  g += poly([[bw, 0, 0], [bw, bd, 0], [bw, bd, t], [bw, 0, t]], 'pl-s1');
  g += poly([[0, bd, 0], [bw, bd, 0], [bw, bd, t], [0, bd, t]], 'pl-s2');
  // 盒子
  const z0 = t + 0.6, zt = z0 + h;
  g += poly([[bw, 0, z0], [bw, bd, z0], [bw, bd, zt], [bw, 0, zt]], 'bx-s1');
  g += poly([[0, bd, z0], [bw, bd, z0], [bw, bd, zt], [0, bd, zt]], 'bx-s2');
  g += poly([[0, 0, zt], [bw, 0, zt], [bw, bd, zt], [0, bd, zt]], 'bx-t');
  g += poly([[3, 3, zt], [bw - 3, 3, zt], [bw - 3, bd - 3, zt], [3, bd - 3, zt]], 'bx-in');
  for (const x of [21, 42, 63]) g += line([x, 3, zt], [x, bd - 3, zt], 'bx-d');
  g += line([3, 21, zt], [bw - 3, 21, zt], 'bx-d');
  g += line([42, bd, 0], [42, bd, t], 'pl-g');
  // 标注：宽沿前左下沿外侧，高沿右前竖边外侧
  const oy = bd + 12, ox = bw + 12;
  g += line([0, oy, 0], [bw, oy, 0], 'dm') + line([0, bd + 2, 0], [0, oy + 3, 0], 'dt') + line([bw, bd + 2, 0], [bw, oy + 3, 0], 'dt');
  // 高度只量盒子（从盒底到口沿），沿右后竖边外侧，标签放在盒子右边的空白里
  const hx0 = bw + 10;
  g += line([hx0, 0, z0], [hx0, 0, zt], 'dm') + line([bw + 2, 0, z0], [hx0 + 3, 0, z0], 'dt') + line([bw + 2, 0, zt], [hx0 + 3, 0, zt], 'dt');
  const [wx, wy] = P(bw / 2, oy, 0), [hx, hy] = P(hx0, 0, (z0 + zt) / 2);
  g += `<text x="${f1(wx - 8)}" y="${f1(wy + 18)}" class="tx" text-anchor="end">2 格 = 84 mm</text>`;
  g += `<text x="${f1(hx + 8)}" y="${f1(hy + 4)}" class="tx">3 层 = 21 mm</text>`;
  return `<svg class="tour-art" viewBox="-150 -50 300 136" aria-hidden="true"><g transform="translate(-34 0)">${g}</g></svg>`;
}
const ART = { grid: artGrid() };
