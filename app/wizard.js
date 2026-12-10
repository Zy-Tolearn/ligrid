// 底板向导：选放置方式（桌面 / IKEA SKÅDIS）+ 打印机 → 生成能一次打完的底板
import { PRINTERS, printerOf, SYS } from '/src/core/constants.js';
import { skadisXs } from '/src/core/modules/_skadis.js';

// 底板外形 n×42−0.5 能不能放进热床（含左前角禁放区）
export function plateFits(pr, gx, gy) {
  const W = gx * SYS.G - 0.5, D = gy * SYS.G - 0.5;
  if (W > pr.bedW - 1 || D > pr.bedD - 1) return false;
  const ex = pr.exclude;
  if (!ex) return true;
  return W <= pr.bedW - ex[0] - 1 || D <= pr.bedD - ex[1] - 1;
}
export function maxPlate(pr) {
  let best = [1, 1];
  for (let gx = 1; gx <= 12; gx++) for (let gy = 1; gy <= 12; gy++) {
    if (plateFits(pr, gx, gy) && gx * gy > best[0] * best[1] || (plateFits(pr, gx, gy) && gx * gy === best[0] * best[1] && gx > best[0])) best = [gx, gy];
  }
  return best;
}

export function createWizard(ctx) {
  const { S, esc, modal, closeModal } = ctx;
  let st = null;

  function open() {
    const plate = S.project.items.find((i) => i.type === 'BP');
    const pr = printerOf(S.project);
    const bp = ctx.bambuPrinter?.();
    const mount = plate?.params.mount || 'desk';
    const [mx, my] = maxPlate(pr);
    st = {
      printer: S.project.printer || bp || pr.id,
      mount,
      gx: plate ? Math.min(plate.params.gx, mx) : mx,
      gy: plate ? Math.min(plate.params.gy, my) : mount === 'skadis' ? Math.min(2, my) : my,
      touched: !!plate,
      bambu: bp,
    };
    draw();
  }

  function clampSize(resetToMax) {
    const pr = PRINTERS.find((p) => p.id === st.printer);
    const [mx, my] = maxPlate(pr);
    if (resetToMax) { st.gx = mx; st.gy = st.mount === 'skadis' ? Math.min(3, my) : my; }
    while (st.gx > 1 && !plateFits(pr, st.gx, Math.min(st.gy, my))) st.gx--;
    st.gy = Math.min(st.gy, my);
    while (st.gy > 1 && !plateFits(pr, st.gx, st.gy)) st.gy--;
  }

  // 第一次画整张弹窗；之后只换内容（不重放弹出动画，键盘焦点留在原来的按钮上）
  function draw() {
    const pr = PRINTERS.find((p) => p.id === st.printer);
    const plate = S.project.items.find((i) => i.type === 'BP');
    const [mx, my] = maxPlate(pr);
    const mag = plate?.params.magnets;
    const flags = (mag ? 'M' : '') + (st.mount === 'skadis' ? 'K' : '');
    const code = `BP-${st.gx}x${st.gy}${flags ? '.' + flags : ''}`;
    const outside = S.laid.filter((i) => i.type !== 'BP' && !i.on && (i.at[0] + i.size.gx > st.gx || i.at[1] + i.size.gy > st.gy)).length;
    const canX = plateFits(pr, st.gx + 1, st.gy), canY = plateFits(pr, st.gx, st.gy + 1);
    const atMax = !canX && !canY;
    const cards = PRINTERS.map((p) => {
      const [x, y] = maxPlate(p);
      return `<button class="pr-card${p.id === st.printer ? ' on' : ''}" data-wpr="${p.id}" aria-pressed="${p.id === st.printer}" title="热床 ${p.bedW}×${p.bedD} mm，底板一盘最大 ${x}×${y} 格">
        <span class="pr-bed"><i style="width:${(p.bedW / 350) * 100}%;height:${(p.bedD / 350) * 100}%"></i></span>
        <b>${esc(p.name)}${p.also ? `<small> / ${esc(p.also)}</small>` : ''}</b>
        <span>${p.bedW}×${p.bedD} · <i>${x}×${y}</i></span>
        ${p.id === st.bambu ? '<em>Bambu 当前</em>' : ''}
      </button>`;
    }).join('');
    const inner = `
      <div class="sheet-h"><div><h2>底板与打印机</h2><p>先选打印机，再选放在哪、多大。生成的底板一盘就能打完，整个项目也按这台打印机的热床分盘。</p></div><button class="ibtn" data-close aria-label="关闭"><svg class="i" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div>
      <div class="wiz-body">
        <div class="wiz-col">
          <div class="wiz-k">打印机 <span class="muted">Bambu Lab · 热床 mm · 最大格数</span></div>
          <div class="pr-grid">${cards}</div>
          ${pr.note ? `<div class="note">${esc(pr.note)}</div>` : ''}
          <div class="wiz-k">放在哪</div>
          <div class="mount-cards">
            <button class="mount${st.mount === 'desk' ? ' on' : ''}" data-wmount="desk" aria-pressed="${st.mount === 'desk'}">${ILL.desk}<b>桌面 / 抽屉</b><span>标准 Gridfinity 底板，镂空省料</span></button>
            <button class="mount${st.mount === 'skadis' ? ' on' : ''}" data-wmount="skadis" aria-pressed="${st.mount === 'skadis'}">${ILL.skadis}<b>IKEA SKÅDIS 洞洞板</b><span>实心层板 + 挂架，直接上墙</span></button>
          </div>
          <div class="wiz-k">尺寸</div>
          <div class="wiz-size">
            <div class="stepper"><button data-wstep="gx:-1" aria-label="减少宽" ${st.gx <= 1 ? 'disabled' : ''}>−</button><span><b>${st.gx}</b> 格宽</span><button data-wstep="gx:1" aria-label="增加宽" ${canX ? '' : `disabled title="${esc(pr.name)} 放不下更宽的"`}>+</button></div>
            <span class="x">×</span>
            <div class="stepper"><button data-wstep="gy:-1" aria-label="减少深" ${st.gy <= 1 ? 'disabled' : ''}>−</button><span><b>${st.gy}</b> 格深</span><button data-wstep="gy:1" aria-label="增加深" ${canY ? '' : `disabled title="${esc(pr.name)} 放不下更深的"`}>+</button></div>
            <button class="btn ghost sm" data-wmax ${atMax && st.gx * st.gy >= mx * my ? 'disabled' : ''}>最大</button>
          </div>
        </div>
        <div class="wiz-col wiz-right">
          ${preview(pr)}
          <div class="wiz-cap">热床 ${pr.bedW} × ${pr.bedD} mm · 底板 ${(st.gx * SYS.G - 0.5).toFixed(1)} × ${(st.gy * SYS.G - 0.5).toFixed(1)} mm${st.mount === 'skadis' ? ` · 蓝线是 ${skadisXs(st.gx * SYS.G - 0.5).length} 个挂架` : ''}</div>
          ${pr.exclude ? `<div class="note">左前角 ${pr.exclude[0]}×${pr.exclude[1]} mm 是切料区，底板和零件会让开</div>` : ''}
        </div>
      </div>
      <div class="wiz-foot">
        <div class="wiz-code"><code>${code}</code><span>${atMax ? `已是 ${esc(pr.name)} 一盘能打的最大尺寸` : `${esc(pr.name)} 一盘最大 ${mx}×${my}`}${outside ? ` · <em>${outside} 个零件会落在板外</em>` : ''}</span></div>
        <button class="btn ghost" data-close>取消</button>
        <button class="btn primary" data-wgo>${plate ? '更新底板' : '生成底板'}</button>
      </div>`;
    const sheet = document.querySelector('#modal .sheet.wiz');
    if (sheet) {
      // 记住焦点在哪个按钮上，换完内容再放回去
      const ae = document.activeElement;
      const key = ae && ['wstep', 'wpr', 'wmount'].map((k) => ae.dataset?.[k] != null && `[data-${k}="${ae.dataset[k]}"]`).find(Boolean);
      sheet.innerHTML = inner;
      const back = key && sheet.querySelector(key);
      if (back && !back.disabled) back.focus({ preventScroll: true });
      else if (key) sheet.querySelector('[data-wgo]')?.focus({ preventScroll: true });
      return;
    }
    modal(`<div class="sheet wiz" role="dialog" aria-modal="true" aria-label="底板与打印机">${inner}</div>`);
    document.querySelector('#modal .sheet').addEventListener('click', onClick);
  }

  function preview(pr) {
    const W = pr.bedW, D = pr.bedD;
    const pw = st.gx * SYS.G - 0.5, pd = st.gy * SYS.G - 0.5;
    const x0 = (W - pw) / 2, y0 = (D - pd) / 2;
    let s = `<svg class="wiz-prev" viewBox="-6 -6 ${W + 12} ${D + 12}" aria-label="热床预览"><rect class="bed" width="${W}" height="${D}" rx="8"/>`;
    for (let g = 42; g < W; g += 42) s += `<line class="bedg" x1="${g}" y1="0" x2="${g}" y2="${D}"/>`;
    for (let g = 42; g < D; g += 42) s += `<line class="bedg" x1="0" y1="${g}" x2="${W}" y2="${g}"/>`;
    if (pr.exclude) s += `<rect class="bedex" x="0" y="${D - pr.exclude[1]}" width="${pr.exclude[0]}" height="${pr.exclude[1]}"/>`;
    s += `<rect class="pl ${st.mount}" x="${x0}" y="${y0}" width="${pw}" height="${pd}" rx="4"/>`;
    for (let i = 1; i < st.gx; i++) s += `<line class="plg" x1="${x0 + i * SYS.G}" y1="${y0}" x2="${x0 + i * SYS.G}" y2="${y0 + pd}"/>`;
    for (let j = 1; j < st.gy; j++) s += `<line class="plg" x1="${x0}" y1="${y0 + j * SYS.G}" x2="${x0 + pw}" y2="${y0 + j * SYS.G}"/>`;
    if (st.mount === 'skadis') for (const x of skadisXs(pw)) s += `<line class="brk" x1="${x0 + pw / 2 + x}" y1="${y0 + 16}" x2="${x0 + pw / 2 + x}" y2="${y0 + pd}"/>`;
    return s + '</svg>';
  }

  function onClick(e) {
    const t = e.target;
    const pr = t.closest('[data-wpr]');
    if (pr) { st.printer = pr.dataset.wpr; clampSize(!st.touched); return draw(); }
    const mt = t.closest('[data-wmount]');
    if (mt) { st.mount = mt.dataset.wmount; if (!st.touched) clampSize(true); return draw(); }
    const sp = t.closest('[data-wstep]');
    if (sp) {
      const [k, d] = sp.dataset.wstep.split(':');
      const p = PRINTERS.find((x) => x.id === st.printer);
      const nv = Math.max(1, st[k] + Number(d));
      const test = { ...st, [k]: nv };
      if (plateFits(p, test.gx, test.gy)) { st[k] = nv; st.touched = true; }
      return draw();
    }
    if (t.closest('[data-wmax]')) { clampSize(true); st.touched = true; return draw(); }
    if (t.closest('[data-wgo]')) {
      closeModal();
      ctx.applyPlate({ printer: st.printer, gx: st.gx, gy: st.gy, mount: st.mount });
    }
  }
  return { open };
}

// 小插图（currentColor 线稿）
const ILL = {
  desk: `<svg viewBox="0 0 120 64" class="ill" aria-hidden="true"><path d="M10 50 60 62 110 50 60 38Z" class="f1"/><path d="M10 50v4l50 12 50-12v-4" class="s"/><path d="M27 46.2 60 54l33-7.8M43.5 42.1l33 7.8M35 44 85 32M51.5 40.2l33 7.7" class="s t"/><path d="M48 30l14 3.3 14-3.3V22l-14-3.3L48 22z" class="f2"/><path d="M48 22l14 3.3L76 22M62 25.3V33" class="s"/></svg>`,
  skadis: `<svg viewBox="0 0 120 64" class="ill" aria-hidden="true"><rect x="22" y="4" width="76" height="56" rx="2" class="f1"/>${[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4].map((c) => `<rect x="${30 + c * 14 + (r % 2) * 7}" y="${9 + r * 12}" width="2.4" height="7" rx="1.2" class="hole"/>`).join('')).join('')}<path d="M30 38h60l-4 8H34z" class="f2"/><path d="M36 46l6 9M84 46l-6 9" class="s"/><path d="M40 30l8 2 8-2v-6l-8-2-8 2zM64 30l8 2 8-2v-6l-8-2-8 2z" class="f3"/></svg>`,
};
