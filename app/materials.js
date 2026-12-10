// 物料：左侧「物料」页、右侧物料卡片、物料表弹窗。
// 物料 = 登记过的（project.materials，有数量、型号…）+ 只写了标签的格子（inventory 推出来，slot: true）。
// 只有标签的格子在卡片里填了数量 / 型号就登记成正式物料。放置、3D 点亮在 main.js（要动零件和视图），这里通过 ctx 调用。
import { CATS, catOf, autoPlace, locOf, filterMaterials, materialStats, projectsOf, materialsCSV, normMaterial, inventory, registerSlot, isSlot } from '/src/core/materials.js';

const yuan = (v) => `¥${(+v || 0).toFixed(2)}`;
const amt = (m) => (+m.qty || 0) * (+m.price || 0);
const int = (n) => (+n || 0).toLocaleString('en-US');
const svg = (d) => `<svg class="i" viewBox="0 0 16 16">${d}</svg>`;
const IC = {
  search: svg('<circle cx="7" cy="7" r="4.2"/><path d="m10.2 10.2 3.3 3.3"/>'),
  table: svg('<rect x="2.5" y="3" width="11" height="10" rx="1.5"/><path d="M2.5 6.5h11M2.5 9.8h11M6.5 6.5V13"/>'),
  x: svg('<path d="M4 4l8 8M12 4l-8 8"/>'),
  trash: svg('<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.2a1 1 0 0 0 1 .8h3.8a1 1 0 0 0 1-.8l.6-8.2"/>'),
  pin: svg('<path d="M8 14s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C3.5 9.8 8 14 8 14z"/><circle cx="8" cy="6.5" r="1.6"/>'),
  chip: svg('<rect x="4" y="4" width="8" height="8" rx="1.2"/><path d="M6 2v2M10 2v2M6 12v2M10 12v2M2 6h2M2 10h2M12 6h2M12 10h2"/>'),
  move: svg('<path d="M8 2.5v11M2.5 8h11M8 2.5 6.3 4.2M8 2.5l1.7 1.7M8 13.5l-1.7-1.7M8 13.5l1.7-1.7M2.5 8l1.7-1.7M2.5 8l1.7 1.7M13.5 8l-1.7-1.7M13.5 8l-1.7 1.7"/>'),
  ext: svg('<path d="M9.5 2.5h4v4M13.5 2.5 8 8M11.5 9.5v3a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3"/>'),
};
// 地址自然排序：B·A1-3 < B·A1-10 < B·B1
const addrKey = (s) => String(s || '~').replace(/\d+/g, (d) => d.padStart(4, '0'));
const splitTags = (v) => [...new Set(String(v || '').split(/[,，/]/).map((s) => s.trim()).filter(Boolean))];

export function createMaterials(ctx) {
  const { S, $, esc, toast, modal, closeModal, download, edit, reveal, startPick, clear, hover, openProject, shelf } = ctx;
  const st = { q: '', cats: new Set(), project: '', group: 'loc', scope: 'file' };
  const T = { sort: 'loc', dir: 1, scope: 'file' };
  const list = () => S.project.materials || (S.project.materials = []);
  const inv = () => inventory(list(), S.laid);
  const byId = (id) => inv().find((m) => m.id === id);
  const lidColor = (boxId) => S.project.items.find((i) => i.on === boxId && i.type === 'LD')?.color || null;
  // 「全部收纳」：当前这套用实时数据，其余从 shelf 缓存拿
  const scoped = (scope) => (scope === 'all' ? shelf.entries() : inv().map((m) => ({ ...m, _file: S.name, _title: S.project.name, _loc: locOf(m, S.laid) })));
  const knownProjects = () => projectsOf(shelf.entries().filter((m) => !isSlot(m)));
  // 搜索 + 筛选：位置码、收纳名也能搜
  const search = (rows, useCats = true) => {
    const q = st.q.trim().toLowerCase();
    return filterMaterials(rows, { cats: useCats ? st.cats : null, project: st.project })
      .filter((m) => !q || [m.value, m.mpn, m.id, m.desc, m.pkg, m.brand, m._loc, m._title, ...(m.projects || [])].some((x) => String(x || '').toLowerCase().includes(q)));
  };

  // ── 改物料：登记过的直接改；只有标签的格子改了就登记 ──
  function patch(id, p) {
    let made = null;
    edit(() => {
      const L = list();
      const i = L.findIndex((m) => m.id === id);
      if (i >= 0) { L[i] = normMaterial({ ...L[i], ...p }); return; }
      const s = inv().find((m) => m.id === id && isSlot(m));
      if (!s) return;
      made = registerSlot(s, p);
      L.push(made);
      if (S.mat === id) S.mat = made.id;
    });
    if (made) toast(`已登记 ${made.value || made.id} · ${locOf(made, S.laid)}`);
  }
  function remove(id) {
    const m = list().find((x) => x.id === id);
    if (!m) return;
    if (S.mat === id) clear();
    edit(() => { S.project.materials = list().filter((x) => x.id !== id); });
    toast(`已删除 ${m.value || m.id}${m.in ? '（分格标签还在）' : ''}`, '撤销', () => ctx.undo());
  }
  // 点一行：同一套里直接点亮；别的收纳先打开它
  async function go(id, file) {
    if (file && file !== S.name) {
      await openProject(file);
      const m = byId(id);
      if (m) (m.in ? reveal(m) : startPick(m));
      return;
    }
    const m = byId(id);
    if (!m) return;
    if (!m.in || !S.laid.some((i) => i.id === m.in)) return startPick(m);
    reveal(m);
  }

  // ── 左侧面板 ──
  const pane = $('#paneMats');
  pane.innerHTML = `
    <div class="mat-top">
      <label class="mat-search">${IC.search}<input id="matQ" placeholder="搜值、型号、编号、位置" spellcheck="false" autocomplete="off"><button class="ibtn mq-x hidden" data-m="q-clear" aria-label="清空">${IC.x}</button></label>
      <button class="ibtn" data-m="table" title="物料表 · 统计">${IC.table}</button>
    </div>
    <div class="mat-body" id="matBody"></div>`;
  const body = $('#matBody');

  function chipsHTML(all) {
    const real = all.filter((m) => !isSlot(m));
    const projs = projectsOf(real);
    const pc = (k, label, n) => `<button class="mpj${st.project === k ? ' on' : ''}" data-mp="${esc(k)}">${esc(label)}${n != null ? `<span>${n}</span>` : ''}</button>`;
    const projRow = projs.length ? `<div class="mat-proj">${pc('', '全部项目')}${projs.map((p) => pc(p, p, real.filter((m) => (m.projects || []).includes(p)).length)).join('')}${(() => { const n = all.filter((m) => !(m.projects || []).length).length; return n ? pc('-', '未归项目', n) : ''; })()}</div>` : '';
    const inProj = search(all, false);
    const cats = CATS.filter((c) => all.some((m) => m.cat === c.key));
    const catRow = cats.length > 1 ? `<div class="mat-cats">${cats.map((c) => {
      const n = inProj.filter((m) => m.cat === c.key).length;
      return `<button class="mchip${st.cats.has(c.key) ? ' on' : ''}${!n ? ' zero' : ''}" data-mc="${c.key}" title="${esc(c.name)}"><i style="--c:${c.color}"></i>${esc(c.name)}<span>${n}</span></button>`;
    }).join('')}</div>` : '';
    return projRow + catRow;
  }

  function rowHTML(m, inBox) {
    const c = catOf(m.cat);
    const slot = isSlot(m);
    const other = m._file !== S.name;
    const loc = m._loc;
    const cls = `mrow${!other && S.mat === m.id ? ' sel' : ''}${!other && S.matPick === m.id ? ' picking' : ''}${slot ? ' slot' : ''}`;
    const sub = [m.pkg, slot ? '只写了标签' : m.desc || m.mpn].filter(Boolean).join(' · ');
    const badge = inBox ? (loc.includes('-') ? loc.split('-').pop() : '') : loc ? (other ? loc : loc.split('·')[1] || loc) : '未放';
    return `<div class="${cls}" data-mid="${esc(m.id)}" data-mf="${esc(m._file)}" title="${esc([m.mpn, m.brand, m.desc, slot ? '' : m.id].filter(Boolean).join('\n'))}">
      <i class="mdot${slot ? ' hollow' : ''}" style="--c:${c.color}"></i>
      <div class="mm"><b>${esc(m.value || m.mpn || m.id)}</b><small>${esc(sub)}</small></div>
      <span class="mqty${slot ? ' none' : ''}">${slot ? '—' : int(m.qty)}</span>
      ${badge ? `<span class="maddr${loc ? '' : ' none'}${inBox ? ' cell' : ''}">${esc(badge)}</span>` : ''}
    </div>`;
  }

  function groups(rows) {
    const all = st.scope === 'all';
    if (st.group === 'project') {
      const keys = [...projectsOf(rows), ...(rows.some((m) => !(m.projects || []).length) ? ['-'] : [])];
      return keys.map((k) => ({ key: k, title: k === '-' ? '未归项目' : k, rows: rows.filter((m) => (k === '-' ? !(m.projects || []).length : (m.projects || []).includes(k))) }));
    }
    if (st.group === 'cat') return CATS.map((c) => ({ key: c.key, title: c.name, color: c.color, rows: rows.filter((m) => m.cat === c.key) })).filter((g) => g.rows.length);
    // 按位置：一个盒子一组（全部收纳时前面带上收纳名）；没放的单独一组
    const out = [];
    const un = rows.filter((m) => !m._loc);
    if (un.length) out.push({ key: '-', title: '还没放进分格', rows: un });
    const keyOf = (m) => `${m._file}\u0001${m.in}`;
    const boxes = new Map();
    for (const m of rows.filter((x) => x._loc)) (boxes.get(keyOf(m)) || boxes.set(keyOf(m), []).get(keyOf(m))).push(m);
    const files = shelf.files();
    for (const [, ms] of [...boxes].sort((a, b) => (all ? a[1][0]._title.localeCompare(b[1][0]._title, 'zh') : 0) || addrKey(a[1][0]._loc).localeCompare(addrKey(b[1][0]._loc)))) {
      const m0 = ms[0];
      const f = files.find((x) => x.name === m0._file);
      const box = f?.laid.find((i) => i.id === m0.in);
      const color = m0._file === S.name ? lidColor(m0.in) : f?.data.items?.find((i) => i.on === m0.in && /^LD/.test(i.code || i.type || ''))?.color || null;
      out.push({ key: keyOf(m0), box: true, title: `${box?.address || m0._loc.split('-')[0]}  ${box?.name || ''}`, file: all ? m0._title : '', color, rows: ms.sort((x, y) => (x.cell || 0) - (y.cell || 0)) });
    }
    return out;
  }

  // 还没放的物料里，有几种能按分格标签直接放（在副本上试一遍）
  const canPlace = () => (list().some((m) => !locOf(m, S.laid)) ? autoPlace(list().map((m) => ({ ...m })), S.laid) : 0);

  function render() {
    const mine = inv();
    const tab = document.querySelector('.tabs[data-for="left"] [data-tab="mats"] span');
    if (tab) tab.textContent = mine.length || '';
    const all = scoped(st.scope);
    const others = shelf.files().filter((f) => f.name !== S.name && f.sum.kinds).length;
    const scopeSeg = `<div class="seg sm mat-scope"><button class="${st.scope === 'file' ? 'on' : ''}" data-ms="file">这套收纳</button><button class="${st.scope === 'all' ? 'on' : ''}" data-ms="all">全部收纳<span>${shelf.files().length}</span></button></div>`;
    if (!all.length) {
      $('.mat-top', pane).classList.add('hidden');
      body.innerHTML = `${others ? `<div class="mat-filt">${scopeSeg}</div>` : ''}<div class="mat-empty">
        <div class="me-art">${IC.chip}</div>
        <b>这套收纳还没有物料</b>
        <p>给盒子的分格写上标签（10k、100n、SOT-23…），这里就按格列出来；点一条，在右侧填数量、型号、用在哪个项目。</p>
      </div>`;
      return;
    }
    $('.mat-top', pane).classList.remove('hidden');
    const rows2 = search(all);
    const gs = groups(rows2);
    const sAll = materialStats(all), sSel = materialStats(rows2);
    const filtered = rows2.length !== all.length;
    const np = st.scope === 'file' ? canPlace() : 0;
    body.innerHTML = `
      <div class="mat-filt">${others || st.scope === 'all' ? scopeSeg : ''}${chipsHTML(all)}</div>
      <div class="mat-bar">
        <span>${filtered ? `筛出 <b>${rows2.length}</b> / ${all.length} 种 · <a class="link" data-m="clear">清除</a>` : `<b>${all.length}</b> 种`}</span>
        <div class="seg sm">${[['loc', '位置'], ['cat', '种类'], ['project', '项目']].map(([k, n]) => `<button class="${st.group === k ? 'on' : ''}" data-mg="${k}">${n}</button>`).join('')}</div>
      </div>
      <div class="mat-list">${gs.map((g) => `
        <div class="mgh${g.box ? ' box' : ''}"${g.box ? ` data-mbox="${esc(g.key)}"` : ''}>${g.color ? `<i style="--c:${g.color}"></i>` : ''}${g.file ? `<em>${esc(g.file)}</em>` : ''}<b>${esc(g.title)}</b><span>${g.rows.length} 种${g.rows.some((m) => !isSlot(m)) ? ` · ${int(g.rows.reduce((s, m) => s + (+m.qty || 0), 0))} 件` : ''}</span></div>
        ${g.rows.map((m) => rowHTML(m, !!g.box)).join('')}`).join('') || '<div class="mat-none">没有符合条件的物料</div>'}
      </div>
      ${np ? `<div class="mat-tip">${IC.pin}<span><b>${np}</b> 种能按分格标签放好</span><button class="btn primary sm" data-m="auto" title="值和空格的标签对得上就放进去，比如标着 10k 的空格放 10k 电阻">放进去</button></div>` : ''}
      <div class="mat-foot">
        <span><b>${int(sSel.total.qty)}</b> 件${sSel.total.amount ? ` · ${yuan(sSel.total.amount)}` : ''}</span>
        <span title="记了数量的 / 全部（只写了标签的格子在右侧填数量就会登记）">已登记 ${sAll.total.registered}/${sAll.total.kinds}</span>
      </div>`;
    if (S.mat) $(`.mrow.sel`, body)?.scrollIntoView({ block: 'nearest' });
  }

  pane.addEventListener('input', (e) => {
    if (e.target.id !== 'matQ') return;
    st.q = e.target.value;
    $('.mq-x', pane).classList.toggle('hidden', !st.q);
    render();
  });
  pane.addEventListener('keydown', (e) => { if (e.target.id === 'matQ' && e.key === 'Escape' && st.q) { e.stopPropagation(); e.target.value = ''; st.q = ''; $('.mq-x', pane).classList.add('hidden'); render(); } });
  pane.addEventListener('click', (e) => {
    const t = e.target;
    const m = t.closest('[data-m]')?.dataset.m;
    if (m === 'table') return openTable();
    if (m === 'auto') {
      let n = 0;
      edit(() => { n = autoPlace(list(), S.laid); });
      return toast(`按标签放好 ${n} 种`);
    }
    if (m === 'clear') { st.cats.clear(); st.project = ''; st.q = ''; $('#matQ').value = ''; $('.mq-x', pane).classList.add('hidden'); return render(); }
    if (m === 'q-clear') { $('#matQ').value = ''; st.q = ''; t.closest('button').classList.add('hidden'); return render(); }
    const ms = t.closest('[data-ms]');
    if (ms) { st.scope = ms.dataset.ms; return render(); }
    const mp = t.closest('[data-mp]');
    if (mp) { st.project = mp.dataset.mp; return render(); }
    const mc = t.closest('[data-mc]');
    if (mc) { const k = mc.dataset.mc; st.cats.has(k) ? st.cats.delete(k) : st.cats.add(k); return render(); }
    const mg = t.closest('[data-mg]');
    if (mg) { st.group = mg.dataset.mg; return render(); }
    const box = t.closest('[data-mbox]');
    if (box) { const [file, id] = box.dataset.mbox.split('\u0001'); return ctx.selectBox(id, file); }
    const row = t.closest('.mrow');
    if (row) return go(row.dataset.mid, row.dataset.mf);
  });
  pane.addEventListener('mouseover', (e) => {
    const row = e.target.closest('.mrow,[data-mbox]');
    if (!row) return hover(null);
    if (row.dataset.mbox) { const [file, id] = row.dataset.mbox.split('\u0001'); return hover(file === S.name ? id : null); }
    hover(row.dataset.mf === S.name ? byId(row.dataset.mid)?.in || null : null);
  });
  pane.addEventListener('mouseleave', () => hover(null));
  // 筛选条一行放不下时横向滚：鼠标滚轮直接横着滚
  pane.addEventListener('wheel', (e) => { const r = e.target.closest('.mat-cats,.mat-proj'); if (r && Math.abs(e.deltaY) > Math.abs(e.deltaX) && r.scrollWidth > r.clientWidth) { e.preventDefault(); r.scrollLeft += e.deltaY; } }, { passive: false });

  // ── 右侧物料卡片（选中一条物料时，显示在零件属性上面）──
  function cardHTML() {
    const m = S.mat && byId(S.mat);
    if (!m) return '';
    const c = catOf(m.cat);
    const slot = isSlot(m);
    const loc = locOf(m, S.laid);
    const f = (k, label, v, extra = '') => `<label class="field text"><span class="fl">${label}</span><input data-mk="${k}" value="${esc(v || '')}" spellcheck="false" placeholder="—" ${extra}></label>`;
    const lcsc = /^C\d+$/.test(m.id) ? `<a class="mc-link" href="https://so.szlcsc.com/global.html?k=${encodeURIComponent(m.id)}" target="_blank" rel="noopener" title="在立创商城搜这个编号">${esc(m.id)}${IC.ext}</a>` : '';
    return `<div class="sec mcard" style="--c:${c.color}">
      <div class="mc-top">
        <i class="mdot${slot ? ' hollow' : ''}"></i>
        <input class="mc-val" data-mk="value" value="${esc(m.value || '')}" placeholder="值" spellcheck="false" title="${slot ? '分格标签上的值；改这里会登记成物料，标签不变' : '值'}">
        <span class="mc-loc">${esc(loc || '未放')}</span>
        <button class="ibtn" data-mc="close" title="关闭  Esc">${IC.x}</button>
      </div>
      ${slot ? '<div class="mc-note">这一格只写了标签。填上数量、型号或项目，就登记成物料。</div>' : ''}
      <div class="mc-b">
        <div class="pair">
          <label class="field"><span class="fl">种类</span><select data-mk="cat">${CATS.map((k) => `<option value="${k.key}"${k.key === m.cat ? ' selected' : ''}>${esc(k.name)}</option>`).join('')}</select></label>
          ${f('pkg', '封装', m.pkg)}
        </div>
        <div class="mc-qty">
          <span class="lbl">数量</span>
          <div class="stepper">
            <button data-mstep="-1" title="−1（⇧ −10）">−</button>
            <input data-mk="qty" inputmode="numeric" value="${slot ? '' : +m.qty || 0}" placeholder="—">
            <button data-mstep="1" title="+1（⇧ +10）">+</button>
          </div>
          ${m.price ? `<span class="mc-amt">¥${(+m.price).toFixed(+m.price < 1 ? 4 : 2)} · <b>${yuan(amt(m))}</b></span>` : ''}
        </div>
        ${f('mpn', '型号', m.mpn)}
        ${f('projects', '项目', (m.projects || []).join('，'), 'list="mcProjs"')}
        <datalist id="mcProjs">${knownProjects().map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
        ${m.desc ? `<div class="mc-desc">${esc(m.desc)}</div>` : ''}
        ${f('note', '备注', m.note)}
        <div class="mc-foot">
          ${lcsc}${m.brand ? `<span class="muted">${esc(m.brand)}</span>` : ''}
          <span class="sp"></span>
          ${slot ? '' : `<button class="btn ghost sm" data-mc="move" title="点 3D 视图或分格图里的格子">${IC.move}换格子</button><button class="ibtn" data-mc="del" title="删除这条物料（分格标签保留）">${IC.trash}</button>`}
        </div>
      </div>
    </div>`;
  }
  const design = $('#paneDesign');
  design.addEventListener('change', (e) => {
    const k = e.target.dataset.mk;
    if (!k || !S.mat) return;
    const v = e.target.value;
    const m = byId(S.mat);
    if (!m) return;
    if (k === 'qty') { if (isSlot(m) && v.trim() === '') return; return patch(m.id, { qty: Math.max(0, Math.round(+v || 0)) }); }
    if (k === 'projects') return patch(m.id, { projects: splitTags(v) });
    if (k === 'value' && isSlot(m) && v.trim() === (m.value || '')) return;
    patch(m.id, { [k]: k === 'cat' ? v : v.trim() });
  });
  design.addEventListener('keydown', (e) => {
    if (!e.target.dataset.mk) return;
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    if (e.target.dataset.mk === 'qty' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const m = byId(S.mat);
      if (m) patch(m.id, { qty: Math.max(0, (+m.qty || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)) });
    }
  });
  design.addEventListener('click', (e) => {
    const step = e.target.closest('[data-mstep]');
    const act = e.target.closest('[data-mc]')?.dataset.mc;
    const m = S.mat && byId(S.mat);
    if (!m || (!step && !act)) return;
    if (step) return patch(m.id, { qty: Math.max(0, (+m.qty || 0) + +step.dataset.mstep * (e.shiftKey ? 10 : 1)) });
    if (act === 'close') return clear(true);
    if (act === 'move') return startPick(m);
    if (act === 'del') return remove(m.id);
  });

  // ── 物料表 ──
  function tableRows() {
    const hit = search(scoped(T.scope));
    const key = {
      loc: (m) => (T.scope === 'all' ? m._title : '') + addrKey(m._loc), cat: (m) => String(CATS.findIndex((c) => c.key === m.cat)).padStart(2, '0') + (m.value || ''),
      value: (m) => m.value || '', pkg: (m) => m.pkg || '', qty: (m) => +m.qty || 0, amount: amt, price: (m) => +m.price || 0,
      project: (m) => (m.projects || []).join(','), id: (m) => (isSlot(m) ? '~' : m.id), file: (m) => m._title,
    }[T.sort] || ((m) => m._loc);
    return hit.sort((a, b) => { const x = key(a), y = key(b); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'zh')) * T.dir; });
  }
  function statsHTML(rows) {
    const s = materialStats(rows);
    const tot = s.total.amount || 1;
    const bar = s.total.amount
      ? s.cats.map((c) => `<i style="--c:${catOf(c.key).color};flex-grow:${Math.max(c.amount, tot * 0.004)}" title="${esc(catOf(c.key).name)} ${yuan(c.amount)}"></i>`).join('')
      : s.cats.map((c) => `<i style="--c:${catOf(c.key).color};flex-grow:${c.kinds}" title="${esc(catOf(c.key).name)} ${c.kinds} 种"></i>`).join('');
    const leg = s.cats.map((c) => `<button class="mt-leg${st.cats.has(c.key) ? ' on' : ''}" data-mc="${c.key}"><i style="--c:${catOf(c.key).color}"></i><b>${esc(catOf(c.key).name)}</b><span>${c.kinds} 种${c.qty ? ` · ${int(c.qty)} 件` : ''}${c.amount ? ` · ${yuan(c.amount)}` : ''}</span></button>`).join('');
    const pj = s.projects.filter((p) => p.key !== '-').map((p) => `<span class="mt-pj"><b>${esc(p.key)}</b> ${p.kinds} 种 · ${yuan(p.amount)}</span>`).join('');
    return `<div class="mt-sum">
        <div class="mt-big"><b>${s.total.kinds}</b><span>种</span></div><div class="mt-big"><b>${s.total.registered}<small>/${s.total.kinds}</small></b><span>记了数量</span></div><div class="mt-big"><b>${int(s.total.qty)}</b><span>件</span></div><div class="mt-big"><b>${yuan(s.total.amount)}</b><span>金额</span></div>
      </div>
      <div class="mt-bar" title="${s.total.amount ? '按金额' : '按种数'}">${bar}</div>
      <div class="mt-legs">${leg}</div>
      ${pj ? `<div class="mt-pjs">按项目　${pj}</div>` : ''}`;
  }
  function tableHTML(rows) {
    const th = (k, n, cls = '') => `<th class="${cls}${T.sort === k ? ' sorted' : ''}" data-ts="${k}">${n}${T.sort === k ? (T.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
    const other = T.scope === 'all';
    const body = rows.map((m) => {
      const c = catOf(m.cat);
      const ro = m._file !== S.name;
      const slot = isSlot(m);
      const inp = (k, v, cls = '', ph = '—') => `<input class="mt-in ${cls}" data-te="${k}" value="${esc(v)}" placeholder="${ph}" spellcheck="false">`;
      return `<tr data-tid="${esc(m.id)}" data-tfile="${esc(m._file)}" class="${ro ? 'ro' : ''}${slot ? ' slot' : ''}">
        <td><button class="maddr${m._loc ? '' : ' none'}" data-tloc>${m._loc ? esc(m._loc) : '未放'}</button></td>
        ${other ? `<td class="muted f">${esc(m._title)}</td>` : ''}
        <td><i class="mdot${slot ? ' hollow' : ''}" style="--c:${c.color}"></i>${esc(c.name)}</td>
        <td class="v">${ro ? esc(m.value || '') : inp('value', m.value || '')}</td>
        <td class="muted">${esc(m.pkg || '')}</td>
        <td class="mpn"><b>${esc(m.mpn || '')}</b><span>${esc(m.brand || '')}</span></td>
        <td class="d" title="${esc(m.desc || '')}">${esc(m.desc || (slot ? '只写了标签' : ''))}</td>
        <td class="n">${ro ? (slot ? '—' : int(m.qty)) : inp('qty', slot ? '' : +m.qty || 0, 'n')}</td>
        <td class="n muted">${m.price ? `¥${(+m.price).toFixed(+m.price < 1 ? 4 : 2)}` : '—'}</td>
        <td class="n">${m.price ? yuan(amt(m)) : '—'}</td>
        <td>${ro ? esc((m.projects || []).join('，')) : inp('projects', (m.projects || []).join('，'))}</td>
        <td class="id">${/^C\d+$/.test(m.id) ? `<a href="https://so.szlcsc.com/global.html?k=${encodeURIComponent(m.id)}" target="_blank" rel="noopener">${esc(m.id)}</a>` : ''}</td>
        <td>${ro || slot ? '' : `<button class="ibtn" data-tdel="${esc(m.id)}" title="删除这条物料">${IC.trash}</button>`}</td>
      </tr>`;
    }).join('');
    return `<table class="mt"><thead><tr>${th('loc', '位置')}${other ? th('file', '收纳') : ''}${th('cat', '种类')}${th('value', '值')}${th('pkg', '封装')}<th>型号 · 品牌</th><th>描述</th>${th('qty', '数量', 'n')}${th('price', '单价', 'n')}${th('amount', '金额', 'n')}${th('project', '项目')}${th('id', '立创编号')}<th></th></tr></thead>
      <tbody>${body || `<tr><td colspan="13" class="muted" style="padding:24px;text-align:center">没有符合条件的物料</td></tr>`}</tbody></table>`;
  }
  const $$ = (s, r) => [...r.querySelectorAll(s)];
  function drawTable() {
    const sh = document.querySelector('.sheet.mats');
    if (!sh) return;
    const rows = tableRows();
    $('.mt-filt', sh).innerHTML = chipsHTML(scoped(T.scope));
    $('.mt-stats', sh).innerHTML = statsHTML(rows);
    $('.mt-wrap', sh).innerHTML = tableHTML(rows);
    $$('.mt-scope button', sh).forEach((b) => b.classList.toggle('on', b.dataset.scope === T.scope));
  }
  function openTable() {
    T.scope = st.scope;
    modal(`<div class="sheet mats">
      <div class="sheet-h"><div><h2>物料表</h2><p>数量、值、项目直接在表里改；点位置码回到 3D 里看它在哪。空心点是只写了标签的格子，填数量就登记</p></div>
        <div class="mt-acts"><div class="seg mt-scope"><button data-scope="file">${esc(S.project.name)}</button><button data-scope="all">全部收纳</button></div>
        <button class="btn line" data-tcsv>导出 CSV</button><button class="ibtn" data-close aria-label="关闭">${IC.x}</button></div></div>
      <div class="mt-tools"><label class="mat-search">${IC.search}<input id="mtQ" value="${esc(st.q)}" placeholder="搜值、型号、编号、位置" spellcheck="false" autocomplete="off"></label><div class="mt-filt"></div></div>
      <div class="mt-stats"></div>
      <div class="mt-wrap"></div>
    </div>`);
    const sh = document.querySelector('.sheet.mats');
    sh.addEventListener('input', (e) => { if (e.target.id === 'mtQ') { st.q = e.target.value; $('#matQ').value = st.q; drawTable(); render(); } });
    sh.addEventListener('change', (e) => {
      const f = e.target.dataset.te;
      if (!f) return;
      const id = e.target.closest('tr').dataset.tid;
      const v = e.target.value;
      const m = byId(id);
      if (!m) return;
      if (f === 'qty') { if (isSlot(m) && v.trim() === '') return; patch(id, { qty: Math.max(0, Math.round(+v || 0)) }); }
      if (f === 'value') patch(id, { value: v.trim() });
      if (f === 'projects') patch(id, { projects: splitTags(v) });
      drawTable();
    });
    sh.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.classList.contains('mt-in')) e.target.blur(); });
    sh.addEventListener('click', async (e) => {
      const t = e.target;
      const sc = t.closest('[data-scope]');
      if (sc) { T.scope = sc.dataset.scope; return drawTable(); }
      if (t.closest('[data-tcsv]')) {
        const rows = tableRows();
        const csv = materialsCSV(rows.map(({ _loc, _file, _title, ...m }) => ({ ...m, _loc: T.scope === 'all' ? `${_title} ${_loc}` : _loc })));
        return download(new TextEncoder().encode(csv), `${T.scope === 'all' ? '全部收纳' : S.project.name}_物料.csv`, 'text/csv');
      }
      const ts = t.closest('[data-ts]');
      if (ts) { if (T.sort === ts.dataset.ts) T.dir = -T.dir; else { T.sort = ts.dataset.ts; T.dir = 1; } return drawTable(); }
      const mp = t.closest('[data-mp]');
      if (mp) { st.project = mp.dataset.mp; drawTable(); return render(); }
      const mc = t.closest('[data-mc]');
      if (mc) { const k = mc.dataset.mc; st.cats.has(k) ? st.cats.delete(k) : st.cats.add(k); drawTable(); return render(); }
      const del = t.closest('[data-tdel]');
      if (del) { remove(del.dataset.tdel); return drawTable(); }
      const tl = t.closest('[data-tloc]');
      if (tl) {
        const tr = tl.closest('tr');
        closeModal();
        ctx.showTab();
        return go(tr.dataset.tid, tr.dataset.tfile);
      }
    });
    drawTable();
  }

  return { render, openTable, cardHTML, byId, inv };
}
