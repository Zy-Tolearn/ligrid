// 左侧顶部「收纳」：projects/ 里每套收纳一行（底板字母、名字、物料种数、种类色条），点一下切换。
// 同时缓存所有收纳文件，给物料页「全部收纳」、物料表跨文件查找用。当前打开的那套直接读界面里的实时状态。
import { layout } from '/src/core/scene.js';
import { inventory, shelfSummary, normMaterial, locOf, catOf } from '/src/core/materials.js';

const svg = (d) => `<svg class="i" viewBox="0 0 16 16">${d}</svg>`;
const CHEV = svg('<path d="M6 4.5 9.5 8 6 11.5"/>');
const PLUS = svg('<path d="M8 3v10M3 8h10"/>');

export function createShelf(ctx) {
  const { S, $, esc, open, create } = ctx;
  const el = $('#shelf');
  const files = new Map(); // name → { name, title, mtime, data, laid, sum }
  let collapsed = false;
  try { collapsed = localStorage.getItem('gewu.shelf') === 'closed'; } catch { /* 隐私模式 */ }

  async function fetchOne(p) {
    try {
      const data = JSON.parse(await (await fetch(`/api/project/${encodeURIComponent(p.name)}`)).text());
      data.materials = (data.materials || []).map(normMaterial);
      let laid = [];
      try { laid = layout(data); } catch { /* 坏文件也列出来 */ }
      return { name: p.name, title: data.name || p.title, mtime: p.mtime, data, laid, sum: shelfSummary(data, laid) };
    } catch {
      return { name: p.name, title: p.title, mtime: p.mtime, data: { items: [], materials: [] }, laid: [], sum: shelfSummary({}, []) };
    }
  }
  // 重新读目录；只重读改过的文件
  async function refresh() {
    let list = [];
    try { list = await (await fetch('/api/projects')).json(); } catch { return; }
    const names = new Set(list.map((p) => p.name));
    for (const k of [...files.keys()]) if (!names.has(k)) files.delete(k);
    await Promise.all(list.map(async (p) => {
      const old = files.get(p.name);
      if (old && old.mtime === p.mtime) return;
      files.set(p.name, await fetchOne(p));
    }));
    render();
    ctx.onChange?.();
  }

  // 当前这套用界面里的实时数据，其余用缓存
  const live = (f) => (f.name === S.name ? { ...f, title: S.project.name || f.title, data: S.project, laid: S.laid, sum: shelfSummary(S.project, S.laid) } : f);
  const all = () => {
    const out = [...files.values()].map(live);
    if (S.name && !files.has(S.name)) out.push(live({ name: S.name, title: S.project.name, mtime: 0 }));
    return out.sort((a, b) => a.title.localeCompare(b.title, 'zh'));
  };

  // 所有收纳的物料（每条带上 _file / _title / _loc），物料页「全部收纳」和物料表用
  function entries() {
    return all().flatMap((f) => inventory(f.data.materials || [], f.laid).map((m) => ({ ...m, _file: f.name, _title: f.title, _loc: locOf(m, f.laid) })));
  }

  function render() {
    if (!el) return;
    const rows = all().map((f) => {
      const s = f.sum;
      const cur = f.name === S.name;
      const bar = s.cats.length ? `<span class="sf-bar">${s.cats.map((c) => `<i style="--c:${catOf(c.key).color};flex-grow:${c.kinds}"></i>`).join('')}</span>` : '<span class="sf-bar empty"></span>';
      const tip = `projects/${f.name}.json\n${s.boxes} 个盒子 · ${s.kinds} 种物料${s.registered ? `（${s.registered} 种记了数量）` : ''}`;
      return `<button class="sf${cur ? ' on' : ''}" data-sf="${esc(f.name)}" title="${esc(tip)}">
        <span class="sf-ico">${esc(s.letter)}</span>
        <span class="sf-txt"><span class="sf-n">${esc(f.title)}</span>${bar}</span>
        <span class="sf-c">${s.kinds || ''}</span>
      </button>`;
    }).join('');
    el.innerHTML = `<div class="shelf-h">
        <button class="shelf-t${collapsed ? '' : ' open'}" data-sh="toggle" title="${collapsed ? '展开' : '收起'}">${CHEV}<b>收纳</b><span>${all().length}</span></button>
        <button class="ibtn" data-sh="new" title="新建收纳">${PLUS}</button>
      </div>
      <div class="shelf-list${collapsed ? ' hidden' : ''}">${rows}</div>`;
    // 换了收纳：把它滚进可见范围（只在切换时滚，不打断手动滚动）
    if (shown !== S.name) {
      shown = S.name;
      const on = el.querySelector('.sf.on'), box = on?.parentElement;
      if (on && box.clientHeight && (on.offsetTop < box.scrollTop || on.offsetTop + on.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = on.offsetTop - (box.clientHeight - on.offsetHeight) / 2;
    }
  }
  let shown = null;

  el?.addEventListener('click', (e) => {
    const t = e.target.closest('[data-sh],[data-sf]');
    if (!t) return;
    if (t.dataset.sh === 'toggle') {
      collapsed = !collapsed;
      try { localStorage.setItem('gewu.shelf', collapsed ? 'closed' : 'open'); } catch { /* 隐私模式 */ }
      return render();
    }
    if (t.dataset.sh === 'new') return create();
    if (t.dataset.sf && t.dataset.sf !== S.name) open(t.dataset.sf);
  });

  return { refresh, render, entries, files: all };
}
