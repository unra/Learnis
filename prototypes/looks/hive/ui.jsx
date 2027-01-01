// 各处共用的小零件：数据订阅、按钮、右键菜单、浮层、悬停提示、大数字。
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { store } from '../store.js';

export const Desk = createContext(null);
export const useDesk = () => useContext(Desk);

/** 数据变了重画一次；没人操作时每过一分钟重画一次（读数自己按秒走） */
export function useData() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let minute = Math.floor(store.now().minute);
    return store.on((reason) => {
      const now = Math.floor(store.now().minute);
      if (reason === 'tick' && now === minute) return;
      minute = now;
      setVersion((v) => v + 1);
    });
  }, []);
  return version;
}

/** 每秒和数据变了都叫一次，给只改自己那一小块的部件用 */
export function useTick(fn) {
  const last = useRef(fn);
  useLayoutEffect(() => {
    last.current = fn;
  });
  useEffect(() => {
    const back = () => document.hidden || last.current('data');
    document.addEventListener('visibilitychange', back);
    const off = store.on(
      (reason) => (document.hidden && reason === 'tick') || last.current(reason),
    );
    return () => {
      off();
      document.removeEventListener('visibilitychange', back);
    };
  }, []);
}

export function Btn({ children, main, small, className = '', ...rest }) {
  return (
    <button
      type="button"
      className={`btn ${main ? 'main' : ''} ${small ? 'small' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

/** 只有图标的按钮，停 0.75 秒出名字 */
export function IconBtn({ label, children, className = '', ...rest }) {
  return (
    <button
      type="button"
      className={`icon ${className}`}
      aria-label={label}
      data-tip={label}
      {...rest}
    >
      {children}
    </button>
  );
}

/** 把浮层放在点的位置附近，不出窗口 */
function usePlace(at) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const { width, height } = el.getBoundingClientRect();
    const x = at.right ? at.right - width : at.x;
    const over = at.y + height > innerHeight - 8;
    el.style.left = `${Math.max(8, Math.min(x, innerWidth - width - 8))}px`;
    el.style.top = `${Math.max(8, over ? (at.top ?? at.y) - height - 4 : at.y)}px`;
  });
  return ref;
}

/** 右键菜单：items 里 null 是分隔线 */
export function Menu({ at, items, close }) {
  const ref = usePlace(at);
  useEffect(() => ref.current.querySelector('button:not(:disabled)')?.focus(), [ref]);
  const move = (e) => {
    if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const list = [...ref.current.querySelectorAll('button:not(:disabled)')];
    const i = list.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    list.at(i % list.length)?.focus();
  };
  return createPortal(
    <div
      className="layer"
      onPointerDown={close}
      onContextMenu={(e) => (e.preventDefault(), close())}
    >
      <div
        ref={ref}
        className="menu"
        role="menu"
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={move}
      >
        {items.map((it, i) =>
          it ? (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              disabled={it.off}
              onClick={() => {
                close();
                it.run();
              }}
            >
              {it.label}
              {it.hint && <small>{it.hint}</small>}
            </button>
          ) : (
            <hr key={i} />
          ),
        )}
      </div>
    </div>,
    document.body,
  );
}

/** 小浮层：表单、拆分这类就地展开的东西 */
export function Popover({ at, close, children, title }) {
  const ref = usePlace(at);
  useEffect(() => {
    (ref.current.querySelector('input, select') ?? ref.current.querySelector('button'))?.focus();
  }, [ref]);
  return createPortal(
    <div className="layer" onPointerDown={close}>
      <div
        ref={ref}
        className="pop"
        role="dialog"
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <h3>{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** 整个窗口共用一个悬停提示：带 data-tip 的元素停 0.75 秒出现 */
export function Tips() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer = 0;
    let from = null;
    const off = () => {
      clearTimeout(timer);
      from = null;
      setTip(null);
    };
    const over = (e) => {
      const el = e.target instanceof Element ? e.target.closest('[data-tip]') : null;
      if (el === from) return;
      off();
      from = el;
      if (!el) return;
      timer = setTimeout(() => {
        const box = el.getBoundingClientRect();
        setTip({ text: el.dataset.tip, x: box.left + box.width / 2, y: box.bottom + 6, box });
      }, 750);
    };
    addEventListener('pointerover', over);
    addEventListener('pointerdown', off, true);
    addEventListener('blur', off);
    return () => {
      clearTimeout(timer);
      removeEventListener('pointerover', over);
      removeEventListener('pointerdown', off, true);
      removeEventListener('blur', off);
    };
  }, []);
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!tip) return;
    const { width, height } = ref.current.getBoundingClientRect();
    const y = tip.y + height > innerHeight ? tip.box.top - height - 6 : tip.y;
    ref.current.style.left = `${Math.max(6, Math.min(tip.x - width / 2, innerWidth - width - 6))}px`;
    ref.current.style.top = `${y}px`;
  });
  return (
    tip &&
    createPortal(
      <div ref={ref} className="tip">
        {tip.text}
      </div>,
      document.body,
    )
  );
}

// ---------- 大数字：沿着六边形的边画，宽 √3、高 3 ----------
const SHAPES = {
  0: 'M1 0L2 1V5L1 6L0 5V1Z',
  1: 'M.1 1L1.2 0V6',
  2: 'M0 1L1 0L2 1V2L0 4.6V6H2',
  3: 'M0 1L1 0L2 1V2L1 3L2 4V5L1 6L0 5',
  4: 'M0 0V3L1 4L2 3M2 0V6',
  5: 'M2 0H0V3L1 2L2 3V5L1 6L0 5',
  6: 'M2 1L1 0L0 1V5L1 6L2 5V4L1 3L0 4',
  7: 'M0 0H2V1L.9 3V6',
  8: 'M1 3L0 2V1L1 0L2 1V2L1 3L0 4V5L1 6L2 5V4Z',
  9: 'M0 5L1 6L2 5V1L1 0L0 1V2L1 3L2 2',
};
const [KX, KY] = [0.866, 0.5];
/** 把 0–2、0–6 的坐标换成真实比例 */
const scaled = (path) => {
  const out = path.replace(/([MLHV])([\d.]*)(?: ([\d.]+))?/g, (_, c, a, b) =>
    c === 'V' ? `V${a * KY}` : c === 'H' ? `H${a * KX}` : `${c}${a * KX} ${b * KY}`,
  );
  return out;
};
const PATHS = Object.fromEntries(Object.entries(SHAPES).map(([k, v]) => [k, scaled(v)]));

/** 时间读数。unitOf 给每一位标上它代表几秒，拖动时用 */
export function Digits({ text, height, weight = 0.42, ...rest }) {
  const k = height / (3 + weight);
  const groups = text.split(':');
  let x = weight / 2;
  const parts = [];
  groups.forEach((group, g) => {
    const unit = 60 ** (groups.length - 1 - g);
    for (const ch of group) {
      parts.push(
        <g key={parts.length} transform={`translate(${x} 0)`} data-unit={unit}>
          <rect x={-0.35} y={-0.3} width={2.43} height={3.6} className="area" />
          <path d={PATHS[ch]} />
        </g>,
      );
      x += 1.732 + 0.62;
    }
    if (g === groups.length - 1) return;
    parts.push(
      <g key={parts.length} transform={`translate(${x + 0.02} 0)`} className="colon">
        <path d="M0 .74L.26 .89V1.19L0 1.34L-.26 1.19V.89Z M0 1.72L.26 1.87V2.17L0 2.32L-.26 2.17V1.87Z" />
      </g>,
    );
    x += 0.62;
  });
  const width = x - 0.62 + weight / 2;
  return (
    <svg
      className="digits"
      width={width * k}
      height={height}
      viewBox={`0 ${-weight / 2} ${width} ${3 + weight}`}
      style={{ strokeWidth: weight }}
      role="img"
      aria-label={text}
      {...rest}
    >
      {parts}
    </svg>
  );
}
