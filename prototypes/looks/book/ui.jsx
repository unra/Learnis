// 公共部件：读 store 的钩子、悬停提示、右键菜单、小浮层、底部提示
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { store } from '../store.js';

// ---------- 读数据 ----------
let version = 0;
store.on((reason) => reason === 'data' && (version += 1));
/** 数据变了才重画（每秒的走动不算） */
export const useData = () => useSyncExternalStore(store.on, () => version);
/** 只在 select 的结果变了时重画；select 要返回数字或文字 */
export const useLive = (select) => useSyncExternalStore(store.on, select);

// ---------- 浮层的状态放在组件外面，哪里都能叫 ----------
let layer = { menu: null, pop: null, tip: null, toast: null };
const watchers = new Set();
function setLayer(patch) {
  layer = { ...layer, ...patch };
  for (const fn of watchers) fn();
}
const watch = (fn) => (watchers.add(fn), () => watchers.delete(fn));

/** 右键菜单。items：{ label, hint, run, disabled, danger } 或 '-' */
export function openMenu(e, items) {
  e.preventDefault();
  e.stopPropagation();
  setLayer({ menu: { x: e.clientX, y: e.clientY, items }, tip: null });
}
/** 贴着某个东西的小浮层；render(close) 返回内容 */
export function openPop(anchor, render, side = 'below') {
  const r = anchor.getBoundingClientRect?.() ?? anchor;
  setLayer({ pop: { rect: r, render, side }, menu: null, tip: null });
}
export const closePop = () => setLayer({ pop: null });
/** 马上出现、跟着鼠标的读数（书口用） */
export const showTip = (tip) => setLayer({ tip });
export const hideTip = () => layer.tip && setLayer({ tip: null });
let toastTimer;
export function toast(text) {
  clearTimeout(toastTimer);
  setLayer({ toast: text });
  toastTimer = setTimeout(() => setLayer({ toast: null }), 2200);
}
export const layerOpen = () => Boolean(layer.menu || layer.pop);
export const closeLayers = () => setLayer({ menu: null, pop: null, tip: null });

/** 摆进窗口里：先量自己多大，再决定往哪边放 */
function usePlace(rect, side) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const gap = side === 'menu' ? 0 : 6;
    let x = side === 'right' ? rect.right + gap : rect.left;
    let y = side === 'right' ? rect.top : rect.bottom + gap;
    if (side !== 'right' && y + h > innerHeight - 8) y = rect.top - h - gap;
    if (side === 'right' && x + w > innerWidth - 8) x = rect.left - w - gap;
    el.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px`;
    el.style.top = `${Math.round(Math.max(8, Math.min(y, innerHeight - h - 8)))}px`;
  });
  return ref;
}

function Menu({ x, y, items }) {
  const ref = usePlace({ left: x, right: x, top: y, bottom: y }, 'menu');
  useEffect(() => ref.current.focus(), [ref]);
  const move = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const list = [...ref.current.querySelectorAll('button:not(:disabled)')];
    list.at((list.indexOf(document.activeElement) + step) % list.length)?.focus();
  };
  return (
    <div className="menu" role="menu" tabIndex={-1} ref={ref} onKeyDown={move}>
      {items.map((it, i) =>
        it === '-' ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            role="menuitem"
            disabled={it.disabled}
            className={it.danger ? 'danger' : ''}
            onClick={() => {
              setLayer({ menu: null });
              it.run();
            }}
          >
            {it.label}
            {it.hint && <kbd>{it.hint}</kbd>}
          </button>
        ),
      )}
    </div>
  );
}

function Pop({ rect, render, side }) {
  const ref = usePlace(rect, side);
  useEffect(() => {
    const first = ref.current.querySelector('[data-autofocus]') ?? ref.current;
    first.focus();
  }, [ref]);
  return (
    <div className="pop" tabIndex={-1} ref={ref}>
      {render(closePop)}
    </div>
  );
}

/** 提示：贴着鼠标，靠边时翻到另一边 */
function Tip({ x, y, content }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const left = x + 14 + el.offsetWidth > innerWidth - 8 ? x - el.offsetWidth - 12 : x + 14;
    const top = y + 18 + el.offsetHeight > innerHeight - 8 ? y - el.offsetHeight - 10 : y + 18;
    el.style.transform = `translate(${Math.max(8, left)}px, ${top}px)`;
  });
  return (
    <div className="tip" ref={ref}>
      {content}
    </div>
  );
}

export function Layer() {
  const { menu, pop, tip, toast: note } = useSyncExternalStore(watch, () => layer);
  // 带 data-tip 的东西停 0.75 秒出提示
  useEffect(() => {
    let timer;
    const over = (e) => {
      clearTimeout(timer);
      const el = e.target.closest?.('[data-tip]');
      if (!el) return;
      timer = setTimeout(
        () => setLayer({ tip: { x: e.clientX, y: e.clientY, content: el.dataset.tip, own: true } }),
        750,
      );
    };
    const out = () => {
      clearTimeout(timer);
      if (layer.tip?.own) setLayer({ tip: null });
    };
    const down = (e) => {
      out();
      if (e.target.closest?.('.menu, .pop')) return;
      if (layer.menu) setLayer({ menu: null });
      if (layer.pop) setLayer({ pop: null });
    };
    addEventListener('pointerover', over);
    addEventListener('pointerout', out);
    addEventListener('pointerdown', down, true);
    return () => {
      removeEventListener('pointerover', over);
      removeEventListener('pointerout', out);
      removeEventListener('pointerdown', down, true);
    };
  }, []);
  return (
    <>
      {pop && <Pop key={`${pop.rect.left},${pop.rect.top}`} {...pop} />}
      {menu && <Menu key={`${menu.x},${menu.y}`} {...menu} />}
      {tip && <Tip {...tip} />}
      {note && <div className="toast">{note}</div>}
    </>
  );
}

/** 能拖的分隔线 */
export function Splitter({ value, min, max, onChange, invert }) {
  const start = useRef(null);
  return (
    <div
      className="splitter"
      role="separator"
      aria-orientation="vertical"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { x: e.clientX, value };
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const by = (e.clientX - start.current.x) * (invert ? -1 : 1);
        onChange(Math.round(Math.max(min, Math.min(max, start.current.value + by))));
      }}
      onPointerUp={() => (start.current = null)}
      onDoubleClick={() => onChange(null)}
    />
  );
}

/** 一个容器现在多大 */
export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const read = () => setSize({ w: ref.current.clientWidth, h: ref.current.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}
