// 界面共用的东西：状态、点阵字、图标、按钮、悬停提示、右键菜单、浮层。
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { store } from '../store.js';
import { ICONS, MID, SMALL, toPath, typeset } from './glyphs.js';
import { swatch } from './paint.js';
import { forgetWorlds } from './world.js';

// ---------- 像素大小：css 里的 n 像素对齐到屏幕的整数像素，缩放时边缘才不糊 ----------
export const snap = (n) => Math.max(1, Math.round(n * devicePixelRatio)) / devicePixelRatio;
function applyPixel() {
  document.documentElement.style.setProperty('--p', `${snap(2)}px`);
  refresh();
}

// ---------- 数据变化：data 和每过一分钟重画界面，tick 只通知读数 ----------
const views = new Set();
const ticks = new Set();
let minute = -1;
function refresh() {
  forgetWorlds();
  minute = Math.floor(store.now().minute);
  for (const fn of [...views]) fn();
}
store.on((reason) => {
  if (reason === 'data') refresh();
  if (document.hidden) return;
  if (Math.floor(store.now().minute) !== minute) refresh();
  for (const fn of [...ticks]) fn();
});
document.addEventListener('visibilitychange', () => document.hidden || refresh());
addEventListener('resize', () => applyPixel());

/** 数据或界面状态变了就重画这个组件 */
export function useData() {
  const [, redraw] = useReducer((n) => n + 1, 0);
  useLayoutEffect(() => {
    views.add(redraw);
    return () => views.delete(redraw);
  }, []);
}
/** 每秒调一次，不引起重画 */
export function useTick(fn) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  useEffect(() => {
    const run = () => latest.current();
    ticks.add(run);
    return () => ticks.delete(run);
  }, []);
}

// ---------- 界面状态 ----------
export const ui = {
  page: 'today',
  date: store.today, // 正在看哪天
  month: store.today.slice(0, 7),
  plan: 1, // 计划页选中的
  selected: null, // 选中的待办或记录：{ kind, id }
  shown: 'left', // 读数显示剩余还是已学
  side: 296,
  pop: null, // 浮层 { x, y, width, body }
  menu: null, // 右键菜单 { x, y, items }
  note: null, // 底部一句话
};
/** 改界面状态；切页、换日子时收起浮层 */
export function set(patch) {
  if ('page' in patch || 'date' in patch || 'month' in patch) {
    patch = { pop: null, menu: null, selected: null, ...patch };
  }
  Object.assign(ui, patch);
  for (const fn of [...views]) fn();
}
let noteTimer;
export function say(text) {
  clearTimeout(noteTimer);
  set({ note: text });
  noteTimer = setTimeout(() => set({ note: null }), 2400);
}

// ---------- 点阵字和图标 ----------
/** 点阵数字；m 中号，默认小号；size 是一个像素占几个基本像素 */
export function Px({ t, m, size = 1, className = '' }) {
  const { runs, width, height } = typeset(String(t), m ? MID : SMALL);
  return (
    <svg
      className={`px ${className}`}
      viewBox={`0 0 ${width} ${height}`}
      style={{ '--w': width * size, '--h': height * size }}
      role="img"
      aria-label={t}
    >
      <path d={toPath(runs)} />
    </svg>
  );
}
export function Icon({ name, size = 1 }) {
  const { runs } = typeset([name], ICONS);
  return (
    <svg className="px" viewBox="0 0 8 8" style={{ '--w': 8 * size, '--h': 8 * size }} aria-hidden>
      <path d={toPath(runs)} />
    </svg>
  );
}
/** 计划的小星球：几种地形颜色拼的一个圆点 */
export function Orb({ id }) {
  const [sea, land, cloud] = swatch(id);
  return (
    <svg className="px orb" viewBox="0 0 7 7" style={{ '--w': 7, '--h': 7 }} aria-hidden>
      <path fill={sea} d="M2 0h3v1h1v1h1v3h-1v1h-1v1h-3v-1h-1v-1h-1v-3h1v-1h1z" />
      <path fill={land} d="M1 1h3v1h1v2h-2v-1h-2zM4 5h2v1h-2z" />
      <path fill={cloud} d="M2 1h1v1h-1zM5 3h1v1h-1z" />
    </svg>
  );
}

/** 按钮宽度收到 8 像素的格子上，缩放时边缘才不会落在半个像素 */
const fitWidth = (text, icon) => {
  const letters = [...text].reduce((sum, c) => sum + (c > '\u2e80' ? 13 : 7.2), 0);
  return Math.ceil((letters + (icon ? 24 : 0) + 28) / 8) * 8;
};
export function Button({ icon, children, tip, kind = '', ...rest }) {
  return (
    <button
      type="button"
      className={`btn ${kind} ${children ? '' : 'only'}`}
      data-tip={tip}
      aria-label={children ? undefined : tip}
      style={children ? { width: fitWidth([children].flat().join(''), icon) } : undefined}
      {...rest}
    >
      {icon && <Icon name={icon} />}
      {children}
    </button>
  );
}

// ---------- 悬停提示：停 0.75 秒出现 ----------
let showTip = () => {};
/** 画布上的东西自己说提示是什么；text 为 null 收起 */
export const tipAt = (text, x, y) => showTip(text, x, y);
export function TipHost() {
  const [tip, setTip] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    let timer;
    let current = null;
    const hide = () => {
      clearTimeout(timer);
      current = null;
      setTip(null);
    };
    showTip = (text, x, y) => {
      if (text === current) return;
      clearTimeout(timer);
      setTip(null);
      current = text;
      if (text) timer = setTimeout(() => setTip({ text, x, y }), 750);
    };
    const over = (e) => {
      const el = e.target.closest?.('[data-tip]');
      // 出在东西下边，不盖住它
      if (el) showTip(el.dataset.tip, e.clientX, el.getBoundingClientRect().bottom - 12);
      else if (!e.target.closest?.('canvas')) hide();
    };
    addEventListener('pointerover', over);
    addEventListener('pointerdown', hide);
    addEventListener('keydown', hide);
    return () => {
      removeEventListener('pointerover', over);
      removeEventListener('pointerdown', hide);
      removeEventListener('keydown', hide);
    };
  }, []);
  useInside(box, tip, 16);
  return tip ? (
    <div className="tip" ref={box} role="tooltip">
      {tip.text}
    </div>
  ) : null;
}

/** 浮着的东西放到 (x, y)，贴边时挪回窗口里 */
function useInside(ref, at, drop = 0) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !at) return;
    const { offsetWidth: w, offsetHeight: h } = el;
    const x = Math.min(at.x, innerWidth - w - 8);
    const y = at.y + drop + h > innerHeight - 8 ? Math.max(8, at.y - h - 4) : at.y + drop;
    const grid = (n) => Math.round(n / 4) * 4;
    el.style.transform = `translate(${grid(Math.max(8, x))}px, ${grid(y)}px)`;
  });
}

// ---------- 右键菜单 ----------
/** items：[文字, 做什么, 说明?]，null 是分隔线，做什么为空就是禁用 */
export function openMenu(e, items) {
  e.preventDefault();
  set({ menu: { x: e.clientX, y: e.clientY, items } });
}
export function MenuHost() {
  useData();
  const box = useRef(null);
  const { menu } = ui;
  useInside(box, menu);
  useEffect(() => {
    if (menu) box.current.querySelector('button:enabled')?.focus({ preventScroll: true });
  }, [menu]);
  if (!menu) return null;
  const move = (e) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const all = [...box.current.querySelectorAll('button:enabled')];
    all.at((all.indexOf(document.activeElement) + step) % all.length).focus();
  };
  return (
    <div className="menu float" ref={box} role="menu" onKeyDown={move}>
      {menu.items.map((item, i) =>
        item ? (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={!item[1]}
            onClick={() => {
              set({ menu: null });
              item[1]();
            }}
          >
            <span>{item[0]}</span>
            <small>{item[2]}</small>
          </button>
        ) : (
          <hr key={i} />
        ),
      )}
    </div>
  );
}

// ---------- 浮层：从按钮旁边打开的小表单 ----------
export function openPop(e, width, body) {
  const at = e.currentTarget.getBoundingClientRect();
  set({ menu: null, pop: { x: at.left, y: at.bottom + 4, width, body } });
}
export function PopHost() {
  useData();
  const box = useRef(null);
  const { pop } = ui;
  useInside(box, pop);
  useEffect(() => {
    if (pop) box.current.querySelector('input, button')?.focus({ preventScroll: true });
  }, [pop]);
  return pop ? (
    <div className="pop float" ref={box} style={{ width: pop.width }} role="dialog">
      {pop.body}
    </div>
  ) : null;
}
/** 点浮层外面就收起 */
addEventListener('pointerdown', (e) => {
  if ((ui.pop || ui.menu) && !e.target.closest?.('.float')) set({ pop: null, menu: null });
});

/** 元素的大小，变了就重画 */
export function useSize(ref) {
  const [size, setSize] = useState(null);
  useLayoutEffect(() => {
    const read = () => setSize([ref.current.clientWidth, ref.current.clientHeight]);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

applyPixel();
