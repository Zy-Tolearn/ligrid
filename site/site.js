// 栗格分享站：示例需求、复制、栗格码拆解、模型画廊。数据来自 gallery/index.js（scripts/build-site.mjs 生成）
(() => {
  const G = window.LIGRID_GALLERY || { kits: [], parts: [], repo: '', url: '' };
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 网站地址：部署后（https）用实际地址；本地预览时显示将来的正式地址
  const SITE = location.protocol === 'https:' ? new URL('./', location.href).href : G.url;
  const SKILL = `${SITE}skill.md`;

  const ICON = {
    copy: '<svg class="i ic-copy" viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 5.5v-1.4a1.6 1.6 0 0 0-1.6-1.6H4.1a1.6 1.6 0 0 0-1.6 1.6v4.8a1.6 1.6 0 0 0 1.6 1.6h1.4"/></svg>',
    ok: '<svg class="i ic-ok" viewBox="0 0 16 16"><path d="m3.5 8.4 3 3 6-6.6"/></svg>',
    down: '<svg class="i" viewBox="0 0 16 16"><path d="M8 2.5v8M4.5 7.5 8 11l3.5-3.5M3 13.5h10"/></svg>',
    close: '<svg class="i" viewBox="0 0 16 16"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
  };

  // ── 通用：复制、提示条、按钮上的「已复制」 ──
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* 非安全上下文：退回老办法 */ }
    const t = Object.assign(document.createElement('textarea'), { value: text });
    t.style.cssText = 'position:fixed;top:0;opacity:0';
    (document.querySelector('dialog[open]') || document.body).append(t);
    t.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* 复制不了 */ }
    t.remove();
    return ok;
  }
  const toastEl = $('#toast');
  let toastT = 0;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }
  function flash(btn, ok) {
    const label = $('span', btn);
    btn.dataset.label ||= label.textContent;
    label.textContent = ok ? '已复制' : '复制失败，请手动选中';
    btn.classList.toggle('done', ok);
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.classList.remove('done'); label.textContent = btn.dataset.label; }, 1700);
  }

  // ── 链接、主题、顶栏 ──
  for (const a of $$('[data-gh]')) a.href = `https://github.com/${G.repo}${a.dataset.gh ? '/' + a.dataset.gh : ''}`;
  $('#themeBtn').addEventListener('click', () => {
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem('ligrid.theme', next); } catch { /* 隐私模式 */ }
  });
  const nav = $('#nav');
  const onScroll = () => nav.classList.toggle('stuck', window.scrollY > 8);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // ── 首页那句话 ──
  // reply：AI 大概会怎么回（示意）。栗格码、数量取自官方模型和示例收纳，不是编的
  const ASKS = [
    {
      tab: '阻容元件盒', ask: '帮我做一套 0402 阻容的收纳盒：10 种阻值、10 种容值，配翻盖。我的打印机是 A1 mini。',
      reply: {
        say: '写好了，两个翻盖盒各 10 格，盖面刻上了阻值和容值。',
        rows: [['A·A1', 'BX-2x1x2-5x2.H', '电阻 0402'], ['A·C1', 'BX-2x1x2-5x2.H', '电容 0402'], ['A', 'BP-4x4', '底板']],
        ok: '检查没有问题，A1 mini 一盘打完底板',
      },
    },
    {
      tab: '照着实物做', ask: '给照片里这把镊子做个定制盒，旁边那枚 1 元硬币是参照。', hint: '把照片一起发过去',
      reply: {
        say: '按 1 元硬币 ⌀25 mm 换算，镊子约 115 × 9 mm。挖了两条槽，中间留一个取物指槽。',
        rows: [['T·A1', 'CU-3x1x3', '镊子 · 槽深 9 mm']],
        ok: '检查没有问题。要贴合得更紧，给我一个卡尺读数',
      },
    },
    {
      tab: '挂上洞洞板', ask: '把我的贴片元件盒整套挂到 IKEA SKÅDIS 洞洞板上，然后开始打印。',
      reply: {
        say: '底板换成了洞洞板层板，挂架平躺另打，已经按热床分好盘。',
        rows: [['W', 'BP-4x2.K', '层板'], ['W', '洞洞板挂架', '× 2，平躺打印']],
        ok: '已在 Bambu Studio 打开第 1 盘',
      },
    },
    {
      tab: '按订单分盒', ask: '按这张立创订单做收纳，每一格标上物料。', hint: '把订单 .xls 一起发过去，收货信息不会写进项目',
      reply: {
        say: '订单里 17 种物料，按封装分进 5 个翻盖盒，每格标上了值。',
        rows: [['B·A1', 'BX-1x1x3-2x2.H', '电阻 0402'], ['B·C1', 'BX-2x1x3-3x2.H', '电容'], ['B·C2', 'BX-2x2x3.H', 'LED 编带卷']],
        ok: '17 种都放好了，收货信息没有写进项目',
      },
    },
  ];
  const skillUrl = $('#skillUrl'), askEl = $('#promptAsk'), hintEl = $('#promptHint'), asksEl = $('#asks');
  skillUrl.textContent = SKILL;
  let askI = 0;

  // AI 的回复：换需求时一行一行重新冒出来
  const replyEl = $('#reply');
  function showReply(i, delay = 0) {
    const r = ASKS[i].reply;
    replyEl.classList.remove('show');
    $('#replySay').textContent = r.say;
    $('#replyRows').innerHTML = r.rows.map(([a, c, n]) => `<li class="st"><span class="addr">${esc(a)}</span><code>${esc(c)}</code><span class="nm">${esc(n)}</span></li>`).join('');
    $('#replyOk').textContent = r.ok;
    const parts = [$('.reply-head', replyEl), $('#replySay'), ...$$('#replyRows li'), $('#replyOk')];
    parts.forEach((el, k) => { el.classList.add('st'); el.style.setProperty('--d', `${delay + k * 110}ms`); });
    void replyEl.offsetWidth;
    replyEl.classList.add('show');
  }
  showReply(0, calm ? 0 : 500);
  asksEl.innerHTML = ASKS.map((a, i) => `<button type="button" role="tab" aria-selected="${i === 0}" data-i="${i}">${esc(a.tab)}</button>`).join('');
  asksEl.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || +b.dataset.i === askI) return;
    askI = +b.dataset.i;
    for (const x of $$('button', asksEl)) x.setAttribute('aria-selected', String(x === b));
    askEl.textContent = ASKS[askI].ask;
    hintEl.textContent = ASKS[askI].hint || '';
    hintEl.hidden = !ASKS[askI].hint;
    askEl.classList.remove('swap');
    void askEl.offsetWidth; // 重新触发淡入
    askEl.classList.add('swap');
    showReply(askI, 160);
  });

  // ── 官方配色：「经典」主题里各类物料的盖子颜色（拓竹官方 PLA，和 src/core/themes.js 一致）──
  const LIDS = [['电阻', '#F7D959'], ['电容', '#A3D8E1'], ['电感', '#C2E189'], ['LED', '#E8AFCF'], ['二极管', '#DE4343', 1], ['晶体管', '#AE96D4'], ['芯片', '#9B9EA0'], ['晶振', '#F99963'], ['保险丝', '#B15533', 1], ['连接器', '#56B7E6'], ['开关', '#61C680'], ['其他', '#CBC6B8']];
  $('#swatches').innerHTML = LIDS.map(([n, k, dk]) => `<span class="lid${dk ? ' dk' : ''}" style="--k:${k}">${n}</span>`).join('');
  $('#copyPrompt').addEventListener('click', async (e) => flash(e.currentTarget, await copy(`读一下 ${SKILL}，然后${ASKS[askI].ask}`)));

  // ── 栗格码拆解：悬停 / 聚焦 / 点按高亮对应的一段；没人碰的时候自己轮播 ──
  const an = $('#anatomy');
  const SEGS = ['plate', 'pos', 'type', 'wd', 'h', 'div', 'flag'];
  let segI = 2, segAuto = 0;
  const setSeg = (k) => { segI = SEGS.indexOf(k); for (const el of $$('[data-seg]', an)) el.classList.toggle('on', el.dataset.seg === k); };
  const pick = (e) => { const el = e.target.closest('[data-seg]'); if (el) { clearInterval(segAuto); segAuto = -1; setSeg(el.dataset.seg); } };
  an.addEventListener('pointerover', pick);
  an.addEventListener('focusin', pick);
  an.addEventListener('click', pick);
  setSeg(SEGS[segI]);
  if (!calm && 'IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => {
      if (segAuto === -1) return;
      clearInterval(segAuto);
      segAuto = en.isIntersecting ? setInterval(() => setSeg(SEGS[(segI + 1) % SEGS.length]), 1900) : 0;
    }, { threshold: 0.4 }).observe(an);
  }

  // ── 官方模型 ──
  const kitsEl = $('#kits'), partsEl = $('#parts');
  const kitPrompt = (k) => `读一下 ${SKILL}，照 ${SITE}gallery/${k.slug}.json 给我做一套「${k.name}」，分格标签按我手头的元件改。`;
  const kitTags = (k) => [k.printer.name, k.hinge && '翻盖', k.hang && '洞洞板'].filter(Boolean).map((t) => `<span class="tag">${esc(t)}</span>`).join('');
  const kitCount = (k) => [`${k.counts.boxes} 个盒子`, k.counts.lids && `${k.counts.lids} 个盖`, `${k.counts.cells} 格`].filter(Boolean).join(' · ');
  const dot = (c) => `<i class="dot" style="--k:${esc(c.hex || c)}"${c.name ? ` title="${esc(c.name)}"` : ''}></i>`;

  $('#nKits').textContent = G.kits.length;
  $('#nParts').textContent = G.parts.length;
  kitsEl.innerHTML = G.kits.map((k, i) => `
    <article class="kit reveal" style="--d:${i * 70}ms" tabindex="0" role="button" data-slug="${esc(k.slug)}" aria-label="查看 ${esc(k.name)}">
      <div class="kit-img bed">
        <div class="tags">${kitTags(k)}</div>
        <img src="./gallery/${esc(k.slug)}.png" width="1200" height="840" alt="" loading="lazy">
      </div>
      <div class="kit-body">
        <div class="kit-top"><h3>${esc(k.name)}</h3><span class="kit-code">${esc(k.plate)}</span></div>
        <p class="kit-note">${esc(k.note)}</p>
        <div class="kit-meta"><span>${esc(kitCount(k))}</span><span class="dots">${k.colors.map(dot).join('')}</span></div>
      </div>
    </article>`).join('');
  partsEl.innerHTML = G.parts.map((p, i) => `
    <button class="part reveal" style="--d:${(i % 5) * 50}ms" type="button" data-code="${esc(p.code)}" title="点一下复制栗格码">
      <span class="part-img"><img src="./gallery/parts/${esc(p.id)}.png" width="440" height="300" alt="" loading="lazy"></span>
      <span class="part-group">${esc(p.group)}</span>
      <span class="cp">${ICON.copy}</span>
      <b>${esc(p.name)}</b>
      <code>${esc(p.code)}${p.lid ? `<small>+ ${esc(p.lid)}</small>` : ''}</code>
    </button>`).join('');
  partsEl.addEventListener('click', async (e) => {
    const b = e.target.closest('.part');
    if (b) toast((await copy(b.dataset.code)) ? `已复制 ${b.dataset.code}` : '复制失败');
  });

  for (const tab of $$('.sec-head .tabs [data-tab]')) tab.addEventListener('click', () => {
    for (const t of $$('.sec-head .tabs [data-tab]')) t.setAttribute('aria-selected', String(t === tab));
    kitsEl.hidden = tab.dataset.tab !== 'kits';
    partsEl.hidden = tab.dataset.tab !== 'parts';
  });

  // ── 模型详情 ──
  const sheet = $('#kitDialog');
  function openKit(slug, push = true) {
    const k = G.kits.find((x) => x.slug === slug);
    if (!k) return;
    sheet.innerHTML = `
      <div class="sheet-view bed">
        <img src="./gallery/${esc(k.slug)}.png" width="1200" height="840" alt="${esc(k.name)} 预览图">
        <div class="tabs sm" role="tablist" aria-label="视角">
          <button type="button" role="tab" data-view="" aria-selected="true">立体</button>
          <button type="button" role="tab" data-view="-top" aria-selected="false">顶视</button>
        </div>
      </div>
      <div class="sheet-side">
        <button class="icon-btn sheet-close" type="button" aria-label="关闭">${ICON.close}</button>
        <div class="sheet-scroll">
          <div class="tags">${kitTags(k)}</div>
          <h2 id="kitName">${esc(k.name)}</h2>
          <p class="sheet-note">${esc(k.note)}</p>
          <dl class="facts">
            <div><dt>打印机</dt><dd>${esc(k.printer.name)}，热床 ${esc(k.printer.bed)} mm</dd></div>
            <div><dt>底板</dt><dd class="mono">${esc(k.plate)}</dd></div>
            <div><dt>内容</dt><dd>${esc(kitCount(k))}${k.counts.labels ? `，${k.counts.labels} 格写了标签` : ''}</dd></div>
            <div><dt>耗材</dt><dd class="swatches">${k.colors.map((c) => `<span>${dot(c.hex)}${esc(c.name)}</span>`).join('')}</dd></div>
          </dl>
          <h4>零件清单<span>${k.parts.length}</span></h4>
          <table class="plist"><tbody>${k.parts.map((p) => `
            <tr><td><span class="addr">${esc(p.addr)}</span></td><td><span class="code">${dot(p.color)}${esc(p.code)}</span></td><td>${esc(p.name)}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="sheet-actions">
          <button class="btn primary lg" type="button" data-act="copy">${ICON.copy}${ICON.ok}<span>复制给 AI</span></button>
          <a class="btn line lg" href="./gallery/${esc(k.slug)}.json" download="${esc(k.slug)}.json">${ICON.down}下载项目文件</a>
        </div>
      </div>`;
    sheet.dataset.slug = slug;
    if (!sheet.open) sheet.showModal();
    $('.sheet-scroll', sheet).scrollTop = 0;
    if (push) history.replaceState(null, '', `#kit=${slug}`);
  }
  sheet.addEventListener('click', async (e) => {
    if (e.target === sheet || e.target.closest('.sheet-close')) return sheet.close();
    const view = e.target.closest('[data-view]');
    if (view) {
      for (const t of $$('[data-view]', sheet)) t.setAttribute('aria-selected', String(t === view));
      $('.sheet-view img', sheet).src = `./gallery/${sheet.dataset.slug}${view.dataset.view}.png`;
    }
    const act = e.target.closest('[data-act="copy"]');
    if (act) flash(act, await copy(kitPrompt(G.kits.find((x) => x.slug === sheet.dataset.slug))));
  });
  sheet.addEventListener('close', () => { if (location.hash.startsWith('#kit=')) history.replaceState(null, '', location.pathname + location.search); });
  kitsEl.addEventListener('click', (e) => { const c = e.target.closest('.kit'); if (c) openKit(c.dataset.slug); });
  kitsEl.addEventListener('keydown', (e) => {
    const c = e.target.closest('.kit');
    if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openKit(c.dataset.slug); }
  });
  const fromHash = () => { const m = location.hash.match(/^#kit=([\w-]+)$/); if (m) openKit(m[1], false); };
  window.addEventListener('hashchange', fromHash);
  fromHash();

  // ── 进场 ──
  const reveals = $$('.reveal');
  $$('.flow li').forEach((el) => el.style.setProperty('--d', `${[...el.parentElement.children].indexOf(el) * 80}ms`));
  if (calm || !('IntersectionObserver' in window)) reveals.forEach((el) => el.classList.add('in'));
  else {
    const io = new IntersectionObserver((list) => {
      for (const en of list) if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }, { rootMargin: '0px 0px -8% 0px' });
    reveals.forEach((el) => io.observe(el));
  }
})();
