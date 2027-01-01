// 小工具：就地更新 DOM、浮层、菜单、提示、图标
export const esc = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );
export const $ = (selector, root = document) => root.querySelector(selector);

/** 按新内容修补旧节点：没变的不动，正在输入的、获得焦点的都留着 */
export function morph(el, html) {
  const box = document.createElement('template');
  box.innerHTML = html;
  sync(el, box.content);
}
function sync(old, next) {
  const list = [...next.childNodes];
  const keyOf = (node) => node?.dataset?.key;
  const keep = new Set(list.map(keyOf));
  let a = old.firstChild;
  for (const b of list) {
    // 前面有东西加了、删了，后面的节点也还是原来那个，输入框才不会丢焦点
    while (keyOf(a) && !keep.has(keyOf(a))) {
      const gone = a;
      a = a.nextSibling;
      gone.remove();
    }
    if (a?.nodeName !== b.nodeName || keyOf(a) !== keyOf(b)) {
      if (!a || keyOf(a)) old.insertBefore(b, a);
      else {
        const gone = a;
        a = a.nextSibling;
        gone.replaceWith(b);
      }
      continue;
    }
    if (a.nodeType === 3) {
      if (a.data !== b.data) a.data = b.data;
    } else {
      for (const { name, value } of [...b.attributes])
        if (a.getAttribute(name) !== value) a.setAttribute(name, value);
      for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
      sync(a, b);
    }
    a = a.nextSibling;
  }
  while (a) {
    const gone = a;
    a = a.nextSibling;
    gone.remove();
  }
}

// ---------- 图标 ----------
const icon = (body, size = 14) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const matrix = (n, r) => {
  const step = 14 / n;
  const dots = Array.from(
    { length: n * n },
    (_, i) =>
      `<circle cx="${((i % n) + 0.5) * step}" cy="${(Math.floor(i / n) + 0.5) * step}" r="${r}"/>`,
  ).join('');
  return `<svg width="14" height="14" viewBox="0 0 14 14" fill="currentColor">${dots}</svg>`;
};
export const icons = {
  // 三页是同一片点看远看近：一个、几个、一大片
  today: matrix(1, 4),
  month: matrix(3, 1.6),
  plan: matrix(5, 0.95),
  play: '<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><path d="M1.5 .6v8.8L9.2 5z"/></svg>',
  pause:
    '<svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor"><path d="M1 .5h2.8v9H1zM6.2.5H9v9H6.2z"/></svg>',
  prev: icon('<path d="M8.5 3.5 5 7l3.5 3.5"/>'),
  next: icon('<path d="M5.5 3.5 9 7l-3.5 3.5"/>'),
  close: icon('<path d="m4 4 6 6M10 4l-6 6"/>'),
  check: icon('<path d="m2.5 6 2.2 2.2L8.8 3.6"/>', 11),
  gear: icon(
    '<path d="M2 4h5M10.500 4H12M2 10h1.500M7 10h5"/><rect x="7" y="2.500" width="3" height="3"/><rect x="3.800" y="8.500" width="3" height="3"/>',
  ),
  min: '<svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor"><path d="M0 5.500h10"/></svg>',
  max: '<svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor" fill="none"><path d="M.5.5h9v9h-9z"/></svg>',
  shut: '<svg width="10" height="10" viewBox="0 0 10 10" stroke="currentColor"><path d="m0 0 10 10M10 0 0 10"/></svg>',
};

// ---------- 浮层 ----------
const box = $('#float');
let back = null;
export const floating = () => !box.hidden;
/** at：{ x, y } 或一个元素（贴在它下面） */
export function openFloat(html, at, cls = '') {
  back ??= document.activeElement;
  box.className = `float ${cls}`;
  box.innerHTML = html;
  box.hidden = false;
  const r = at.getBoundingClientRect?.();
  const x = r ? r.left : at.x;
  const y = r ? r.bottom + 4 : at.y;
  const { offsetWidth: w, offsetHeight: h } = box;
  box.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 8))}px`;
  box.style.top = `${Math.max(6, y + h > innerHeight - 8 ? (r ? r.top : y) - h - 4 : y)}px`;
  // 菜单打开时不预先选中哪一项，按方向键才从第一项开始
  (cls === 'menu' ? box : ($('[autofocus]', box) ?? $('button:not(:disabled), input', box)))?.focus(
    {
      focusVisible: false,
    },
  );
  return box;
}
export function closeFloat() {
  if (box.hidden) return false;
  box.hidden = true;
  box.innerHTML = '';
  back?.isConnected && back.focus({ focusVisible: false });
  back = null;
  return true;
}
let menuItems = [];
/** items：[文字, 做什么, 快捷键] 或 '-'；第二项不给就是不能点 */
export function openMenu(items, at) {
  menuItems = items;
  openFloat(
    items
      .map((it, i) =>
        it === '-'
          ? '<hr />'
          : `<button data-menu="${i}" ${it[1] ? '' : 'disabled'}><span>${esc(it[0])}</span>${it[2] ? `<kbd>${it[2]}</kbd>` : ''}</button>`,
      )
      .join(''),
    at,
    'menu',
  );
}
box.addEventListener('click', (e) => {
  const button = e.target.closest('[data-menu]');
  if (!button) return;
  const run = menuItems[Number(button.dataset.menu)][1];
  closeFloat();
  run();
});
box.addEventListener('keydown', (e) => {
  if (!box.classList.contains('menu') || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const list = [...box.querySelectorAll('button:not(:disabled)')];
  const i = list.indexOf(document.activeElement);
  list.at(e.key === 'ArrowDown' ? (i + 1) % list.length : i <= 0 ? -1 : i - 1).focus();
});
addEventListener(
  'pointerdown',
  (e) => !box.hidden && !box.contains(e.target) && closeFloat(),
  true,
);
addEventListener('blur', () => box.classList.contains('menu') && closeFloat());

// ---------- 提示 ----------
const tip = $('#tip');
let wait = 0;
export function showTip(html, x, y) {
  tip.innerHTML = html;
  tip.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = tip;
  tip.style.left = `${Math.max(6, Math.min(x, innerWidth - w - 8))}px`;
  tip.style.top = `${y + h > innerHeight - 6 ? y - h - 30 : y}px`;
}
export function hideTip() {
  clearTimeout(wait);
  tip.hidden = true;
}
/** 控件上的名称提示：停 0.75 秒才出来 */
addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[data-tip]');
  clearTimeout(wait);
  if (!el) return;
  wait = setTimeout(() => {
    if (!el.isConnected) return;
    const r = el.getBoundingClientRect();
    showTip(esc(el.dataset.tip), r.left, r.bottom + 6);
  }, 750);
});
addEventListener('pointerout', (e) => e.target.closest?.('[data-tip]') && hideTip());
addEventListener('pointerdown', hideTip, true);
