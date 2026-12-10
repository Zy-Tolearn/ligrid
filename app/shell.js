// 窗口外壳：在 WebView2 窗口（ligrid-host.exe）里，顶栏就是标题栏——
// 空白处拖动窗口、双击最大化、右键系统菜单（CSS app-region），右上角画最小化 / 最大化 / 关闭。
// 普通浏览器里什么都不做。
const wv = window.chrome?.webview;
export const inShell = !!wv;

const ICON = {
  min: '<svg viewBox="0 0 10 10"><path d="M0 5.5h10"/></svg>',
  max: '<svg viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" rx="1"/></svg>',
  restore: '<svg viewBox="0 0 10 10"><rect x=".5" y="2.5" width="7" height="7" rx="1"/><path d="M2.5 2.5v-1a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1"/></svg>',
  close: '<svg viewBox="0 0 10 10"><path d="m.5.5 9 9m0-9-9 9"/></svg>',
};

export function initShell() {
  if (!wv) return;
  const root = document.documentElement;
  root.classList.add('shell');
  const right = document.querySelector('.topbar .tb-right');
  if (!right) return;
  const wc = document.createElement('div');
  wc.className = 'wc';
  wc.innerHTML = `
    <button data-w="min" title="最小化" aria-label="最小化">${ICON.min}</button>
    <button data-w="max" title="最大化" aria-label="最大化">${ICON.max}</button>
    <button data-w="close" class="wc-close" title="关闭" aria-label="关闭">${ICON.close}</button>`;
  right.append(wc);
  const maxBtn = wc.querySelector('[data-w="max"]');
  wc.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-w]');
    if (b) wv.postMessage(`win:${b.dataset.w}`);
  });
  wv.addEventListener('message', (e) => {
    const m = String(e.data);
    if (m === 'win:max' || m === 'win:normal') {
      const max = m === 'win:max';
      root.classList.toggle('win-max', max);
      maxBtn.innerHTML = max ? ICON.restore : ICON.max;
      maxBtn.title = max ? '向下还原' : '最大化';
      maxBtn.setAttribute('aria-label', maxBtn.title);
    } else if (m === 'win:active' || m === 'win:inactive') {
      root.classList.toggle('win-inactive', m === 'win:inactive');
    }
  });
  // 窗口边框跟着深浅色走
  const theme = () => wv.postMessage(`theme:${root.dataset.theme === 'dark' ? 'dark' : 'light'}`);
  new MutationObserver(theme).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  theme();
  wv.postMessage('win:hello');
}

// 第二次双击 exe 时，服务通知这扇窗口到前面来
export function focusWindow() {
  if (wv) wv.postMessage('win:focus');
  else window.focus();
}
