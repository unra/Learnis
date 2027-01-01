// 各页共用的小件：跟着数据重画、挂立体画法、按钮、菜单、浮层、悬停提示。
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { store } from '../store.js';
import { drawNumber, numberWidth } from './shapes.js';

/** 整张桌面，main.jsx 建好以后放进来 */
export const desk = { draw() {}, setLight() {} };

/** 数据变了、或者过了一分钟才重画；每秒的跳动各自处理 */
export function useStore() {
  const [, redraw] = useReducer((n) => n + 1, 0);
  const minute = useRef(Math.floor(store.now().minute));
  useEffect(
    () =>
      store.on((reason) => {
        const now = Math.floor(store.now().minute);
        if (reason === 'tick' && now === minute.current) return;
        minute.current = now;
        redraw();
      }),
    [],
  );
}

/** 只换文字、不动结构，桌面就不用重画 */
export function setText(el, text) {
  if (!el.firstChild) el.textContent = text;
  else if (el.firstChild.data !== text) el.firstChild.data = text;
}

/** 每秒叫一次 */
export function useTick(fn) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
    fn();
  });
  useEffect(() => store.on((reason) => reason === 'tick' && latest.current()), []);
}

/** 给元素挂上自己的立体画法 */
export function useRelief(ref, draw) {
  useLayoutEffect(() => {
    ref.current.relief = draw;
    desk.draw();
  });
}

/** 元素有多大，变了就告诉 */
export function useSize(ref) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const read = () => {
      const { clientWidth: w, clientHeight: h } = ref.current;
      setSize((old) => (old.w === w && old.h === h ? old : { w, h }));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [ref]);
  return size;
}

/** 切块大数字：计时时立起来，暂停就沉进桌面 */
export function Number3D({ text, height, raised, className = '', ...rest }) {
  const ref = useRef(null);
  useRelief(ref, (pen, z) => drawNumber(pen, text, z, pen.color));
  return (
    <div
      ref={ref}
      data-z=""
      data-on={raised ? '1' : ''}
      className={`number ${className}`}
      style={{ width: numberWidth(text, height), height }}
      role="img"
      aria-label={text}
      {...rest}
    />
  );
}

/** 计划的颜色块 */
export const Chip = ({ id }) => <i className={`chip p${id}`} data-z="" />;

/** 图标都是直角线条，和桌上的方块一路 */
const ICONS = {
  play: 'M7 4l13 8-13 8z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  square: 'M5 5h14v14H5z',
  close: 'M5 5l14 14M19 5L5 19',
  check: 'M4 12l6 6L20 6',
  settings:
    'M3 6.75h9.75M18.75 6.75h3M3 17.25h2.25M11.25 17.25h9.75M12.75 3.75h6v6h-6zM5.25 14.25h6v6h-6z',
};
export const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** 一颗按键。kind：空 | main | quiet */
export function Key({ kind = '', tip, children, ...rest }) {
  return (
    <button type="button" data-z="" className={`key ${kind}`} data-tip={tip} {...rest}>
      {children}
    </button>
  );
}

/** 几选一：选中的那个按下去 */
export function Switch({ value, options, onChange, label }) {
  return (
    <div className="switch" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          data-z=""
          className="key"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

// ---------- 浮层：菜单和小窗共用一个位置 ----------
let showLayer = () => {};
/** items：[文字, 做什么, { danger, disabled }] 或 null（分隔线） */
export const openMenu = (e, items) => {
  e.preventDefault();
  e.stopPropagation();
  showLayer({ x: e.clientX, y: e.clientY, items });
};
/** 从一个按钮下面长出来的小窗，body 是 (关掉) => 内容 */
export const openPop = (e, body) => {
  const r = e.currentTarget.getBoundingClientRect();
  showLayer({ x: r.left, y: r.bottom + 8, above: r.top - 8, body });
};
export const closeLayer = () => showLayer(null);

export function LayerHost() {
  const [layer, setLayer] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    showLayer = setLayer;
    const away = (e) => ref.current && !ref.current.contains(e.target) && setLayer(null);
    const keys = (e) => e.key === 'Escape' && setLayer(null);
    const gone = () => setLayer(null);
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', keys);
    addEventListener('blur', gone);
    addEventListener('resize', gone);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('keydown', keys);
      removeEventListener('blur', gone);
      removeEventListener('resize', gone);
    };
  }, []);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    const { offsetWidth: w, offsetHeight: h } = box;
    const over = layer.y + h > innerHeight - 10;
    box.style.left = `${Math.max(8, Math.min(layer.x, innerWidth - w - 10))}px`;
    box.style.top = `${Math.max(8, over ? (layer.above ?? layer.y) - h : layer.y)}px`;
    (box.querySelector('input') ?? box).focus();
  }, [layer]);
  if (!layer) return null;
  const move = (e) => {
    if (!layer.items || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const all = [...ref.current.querySelectorAll('button:not(:disabled)')];
    const i = all.indexOf(document.activeElement);
    all.at(e.key === 'ArrowDown' ? (i + 1) % all.length : Math.max(-1, i - 1))?.focus();
  };
  return createPortal(
    <div
      ref={ref}
      tabIndex={-1}
      className={layer.items ? 'layer menu' : 'layer'}
      role={layer.items ? 'menu' : 'dialog'}
      onKeyDown={move}
      onContextMenu={(e) => e.preventDefault()}
    >
      {layer.items
        ? layer.items.map((it, i) =>
            it ? (
              <button
                key={it[0]}
                type="button"
                role="menuitem"
                disabled={it[2]?.disabled}
                className={it[2]?.danger ? 'danger' : ''}
                onClick={() => {
                  setLayer(null);
                  it[1]();
                }}
              >
                {it[0]}
              </button>
            ) : (
              <hr key={`line${i}`} />
            ),
          )
        : layer.body(() => setLayer(null))}
    </div>,
    document.body,
  );
}

/** 停 0.75 秒才出现的提示，文字写在 data-tip 里 */
export function TipHost() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer;
    let from = null;
    const over = (e) => {
      const el = e.target.closest?.('[data-tip]') ?? null;
      if (el === from) return;
      from = el;
      clearTimeout(timer);
      setTip(null);
      if (!el) return;
      timer = setTimeout(() => {
        const r = el.getBoundingClientRect();
        if (el.isConnected && el.dataset.tip)
          setTip({ text: el.dataset.tip, x: r.left + r.width / 2, y: r.bottom + 10, up: r.top });
      }, 750);
    };
    const hide = () => {
      clearTimeout(timer);
      setTip(null);
    };
    addEventListener('pointerover', over);
    addEventListener('pointerdown', hide, true);
    addEventListener('keydown', hide, true);
    return () => {
      clearTimeout(timer);
      removeEventListener('pointerover', over);
      removeEventListener('pointerdown', hide, true);
      removeEventListener('keydown', hide, true);
    };
  }, []);
  if (!tip) return null;
  const low = tip.y > innerHeight - 40;
  return createPortal(
    <div
      className="tip"
      role="tooltip"
      style={{
        left: Math.max(90, Math.min(tip.x, innerWidth - 90)),
        top: low ? tip.up - 34 : tip.y,
      }}
    >
      {tip.text}
    </div>,
    document.body,
  );
}
