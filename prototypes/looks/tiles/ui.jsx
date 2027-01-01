// 公共件：数据订阅、右键菜单、小浮层、悬停提示
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { store } from '../store.js';

// ---------- 数据 ----------
let changes = 0;
let ticks = 0;
store.on((reason) => (reason === 'tick' ? (ticks += 1) : (changes += 1)));
/** 数据变了才重画 */
export const useData = () => useSyncExternalStore(store.on, () => changes);
/** 每秒都重画，只给读数用 */
export const useTick = () => useSyncExternalStore(store.on, () => `${changes}.${ticks}`);

/** 计划的颜色和布的花纹，和 id 一一对应 */
export const LOOKS = {
  1: { color: '#f2694b', pattern: 0 },
  2: { color: '#f4c04e', pattern: 1 },
  3: { color: '#58c2a3', pattern: 2 },
  4: { color: '#b7a2ea', pattern: 3 },
};
export const colorOf = (planId) => LOOKS[planId]?.color ?? '#aebac0';

export const UiContext = createContext(null);
export const useUi = () => useContext(UiContext);

/** 量一个元素的大小 */
export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const measure = () => setSize({ w: ref.current.clientWidth, h: ref.current.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, size];
}

/** 按钮：鼠标点了不抢焦点，空格键就始终是开始 / 暂停 */
export function Button({ kind = '', tip, children, ...rest }) {
  return (
    <button
      type="button"
      className={`btn ${kind}`}
      data-tip={tip}
      onMouseDown={(e) => e.preventDefault()}
      {...rest}
    >
      {children}
    </button>
  );
}

// ---------- 浮在上面的东西：菜单和小浮层，一次只开一个 ----------
export function useFloating() {
  const [open, setOpen] = useState(null);
  return {
    open,
    close: () => setOpen(null),
    /** items：{ label, keys, run, disabled, checked } 或 '-' */
    menu(e, items) {
      e.preventDefault();
      e.stopPropagation();
      setOpen({ kind: 'menu', x: e.clientX, y: e.clientY, items, id: Math.random() });
    },
    /** 贴着某个元素打开一块小浮层，body 是 (close) => 内容 */
    pop(e, title, body) {
      e.stopPropagation();
      const box = e.currentTarget.getBoundingClientRect();
      setOpen({ kind: 'pop', box, title, body, id: Math.random() });
    },
  };
}

export function Floating({ floating }) {
  const { open, close } = floating;
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!open) return;
    const el = ref.current;
    const { offsetWidth: w, offsetHeight: h } = el;
    let x = open.x;
    let y = open.y;
    if (open.kind === 'pop') {
      x = open.box.left;
      y = open.box.bottom + 6;
      if (y + h > innerHeight - 8) y = open.box.top - h - 6;
    } else if (y + h > innerHeight - 8) y -= h;
    el.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px`;
    el.style.top = `${Math.round(Math.max(40, y))}px`;
    if (open.kind === 'pop') el.querySelector('input,select,button')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => !ref.current?.contains(e.target) && close();
    addEventListener('pointerdown', away, true);
    addEventListener('blur', close);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('blur', close);
    };
  }, [open]);
  if (!open) return null;
  if (open.kind === 'pop')
    return (
      <div className="pop" ref={ref} key={open.id} role="dialog" aria-label={open.title}>
        <div className="pop-title">{open.title}</div>
        <div className="pop-body">{open.body(close)}</div>
      </div>
    );
  return (
    <div className="menu" ref={ref} key={open.id} role="menu">
      {open.items.map((item, i) =>
        item === '-' ? (
          <hr key={i} />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              close();
              item.run();
            }}
          >
            <span className="check">{item.checked ? '✓' : ''}</span>
            <span className="label">{item.label}</span>
            <kbd>{item.keys}</kbd>
          </button>
        ),
      )}
    </div>
  );
}

/** 菜单开着时方向键走一格 */
export function stepMenu(key) {
  const list = [...document.querySelectorAll('.menu button:not(:disabled)')];
  if (!list.length) return false;
  const at = list.indexOf(document.activeElement);
  const step = key === 'ArrowDown' ? 1 : -1;
  list[(at + step + list.length) % list.length].focus();
  return true;
}

// ---------- 悬停 0.75 秒后出现的提示；写在 data-tip 里，换行用 \n ----------
export function Tooltip() {
  const [tip, setTip] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    let timer = 0;
    let shown = '';
    let mouse = { x: 0, y: 0 };
    const hide = () => {
      clearTimeout(timer);
      shown = '';
      setTip(null);
    };
    const over = (e) => {
      mouse = { x: e.clientX, y: e.clientY };
      const text = e.target.closest?.('[data-tip]')?.dataset.tip;
      if (!text) return hide();
      if (text === shown) return;
      clearTimeout(timer);
      shown = text;
      setTip(null);
      timer = setTimeout(() => setTip({ text, ...mouse }), 750);
    };
    const move = (e) => (mouse = { x: e.clientX, y: e.clientY });
    addEventListener('mouseover', over);
    addEventListener('mousemove', move);
    addEventListener('pointerdown', hide, true);
    document.documentElement.addEventListener('mouseleave', hide);
    return () => {
      hide();
      removeEventListener('mouseover', over);
      removeEventListener('mousemove', move);
      removeEventListener('pointerdown', hide, true);
      document.documentElement.removeEventListener('mouseleave', hide);
    };
  }, []);
  useLayoutEffect(() => {
    if (!tip) return;
    const { offsetWidth: w, offsetHeight: h } = ref.current;
    const y = tip.y + 20 + h > innerHeight - 4 ? tip.y - h - 8 : tip.y + 20;
    ref.current.style.transform = `translate(${Math.max(6, Math.min(tip.x, innerWidth - w - 6))}px, ${y}px)`;
  }, [tip]);
  return tip ? (
    <div className="tip" ref={ref} role="tooltip">
      {tip.text}
    </div>
  ) : null;
}
