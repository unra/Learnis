// 共用的小东西：跟着数据刷新、提示、菜单和浮层、按钮、垄沟数字
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { addDays, diffDays, fmt, store } from '../store.js';
import { inkOf } from './crops.js';

/** 数据变了重画；live 为真时每秒也重画一次，窗口看不见时不动 */
export function useStore(live = false) {
  const [, redraw] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    const off = store.on((reason) => (reason === 'data' || (live && !document.hidden)) && redraw());
    const back = () => !document.hidden && redraw();
    document.addEventListener('visibilitychange', back);
    return () => {
      off();
      document.removeEventListener('visibilitychange', back);
    };
  }, [live]);
}

/** 拖计时读数或犁的时候，还没松手的那几秒（正数是多学） */
export const preview = {
  seconds: 0,
  planId: 0,
  fns: new Set(),
  set(planId, seconds) {
    Object.assign(this, { planId, seconds });
    for (const fn of this.fns) fn();
  },
  of: (planId) => (preview.planId === planId ? preview.seconds : 0),
};

// ---------- 算一算 ----------
/** 照最近 14 天的平均，剩下的哪天做完；没在学就算不出 */
export const finishOn = (minutes, average) =>
  average > 0 ? addDays(store.today, Math.ceil(minutes / (average / 60))) : null;
export function paceText(date, due) {
  if (!date) return '最近 14 天没学过';
  if (!due) return `${fmt.date(date)}做完`;
  const n = diffDays(date, due);
  return `${fmt.date(date)}做完，${n ? `比期限${n > 0 ? '早' : '晚'} ${Math.abs(n)} 天` : '正好赶上'}`;
}
export const hours = (studied, estimate) =>
  `${fmt.hours(studied / 60)} / ${fmt.hours(estimate)} 小时`;
export const pick = (day, planId) => day.entries.find((e) => e.planId === planId);

// ---------- 菜单、浮层：同一时间只有一个 ----------
let show = () => {};
export const openLayer = (x, y, body) => show({ x, y, body });
export const closeLayer = () => show(null);
export const openMenu = (e, items) => {
  e.preventDefault();
  e.stopPropagation();
  const list = items.filter(Boolean);
  openLayer(
    e.clientX,
    e.clientY,
    <ul className="menu" role="menu">
      {list.map((it, i) =>
        it === '-' ? (
          <li key={i} role="separator" />
        ) : (
          <li key={i}>
            <button
              role="menuitem"
              disabled={it.off}
              onClick={() => {
                closeLayer();
                it.run();
              }}
            >
              {it.label}
              {it.key && <kbd>{it.key}</kbd>}
            </button>
          </li>
        ),
      )}
    </ul>,
  );
};
/** 从按钮旁边弹出 */
export const openBeside = (e, body) => {
  const r = e.currentTarget.getBoundingClientRect();
  openLayer(r.left, r.bottom + 4, body);
};

export function LayerHost() {
  const [layer, setLayer] = useState(null);
  const box = useRef(null);
  useEffect(() => {
    show = setLayer;
    const outside = (e) => !box.current?.contains(e.target) && setLayer(null);
    const shut = () => setLayer(null);
    addEventListener('pointerdown', outside, true);
    addEventListener('resize', shut);
    return () => {
      removeEventListener('pointerdown', outside, true);
      removeEventListener('resize', shut);
    };
  }, []);
  // 放不下就往上、往左挪
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = (at, size, room, flip) =>
      at + size + 6 <= room ? at : Math.max(6, flip && at - size > 6 ? at - size : room - size - 6);
    el.style.left = `${fit(layer.x, el.offsetWidth, innerWidth)}px`;
    el.style.top = `${fit(layer.y, el.offsetHeight, innerHeight, true)}px`;
    (el.querySelector('input,select') ?? el.querySelector('button:not(:disabled)'))?.focus({
      preventScroll: true,
    });
  }, [layer]);
  if (!layer) return null;
  const move = (e) => {
    if (!/^Arrow(Up|Down)$/.test(e.key) || e.target.tagName !== 'BUTTON') return;
    const list = [...box.current.querySelectorAll('button:not(:disabled)')];
    list[
      (list.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length
    ].focus();
    e.preventDefault();
  };
  return (
    <div ref={box} className="layer" onKeyDown={move}>
      {layer.body}
    </div>
  );
}

/** 悬停提示：元素上写 data-tip 就行，停 0.75 秒出来 */
export function TipHost() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer;
    const over = (e) => {
      clearTimeout(timer);
      setTip(null);
      const el = e.target.closest?.('[data-tip]');
      if (el)
        timer = setTimeout(() => {
          const r = el.getBoundingClientRect();
          if (r.width)
            setTip({
              text: el.dataset.tip,
              x: r.left + r.width / 2,
              y: r.bottom + 6,
              up: r.bottom > innerHeight - 40,
              top: r.top - 28,
            });
        }, 750);
    };
    const off = () => {
      clearTimeout(timer);
      setTip(null);
    };
    addEventListener('mouseover', over);
    addEventListener('pointerdown', off);
    return () => {
      removeEventListener('mouseover', over);
      removeEventListener('pointerdown', off);
    };
  }, []);
  return (
    tip && (
      <div
        className="tip"
        role="tooltip"
        style={{
          left: Math.min(innerWidth - 60, Math.max(60, tip.x)),
          top: tip.up ? tip.top : tip.y,
        }}
      >
        {tip.text}
      </div>
    )
  );
}

export const Icon = ({ as: As, tip, on, className = '', ...rest }) => (
  <button
    className={`icon ${className}`}
    aria-label={tip}
    data-tip={tip}
    aria-pressed={on}
    {...rest}
  >
    <As size={15} strokeWidth={1.75} />
  </button>
);

/** 庄稼的颜色块，多计划时和名字一起出现 */
export const Crop = ({ id }) => <i className="crop" style={{ '--ink': inkOf(id) }} />;

/** 一垄的样子的进度条：耕过的和没耕的 */
export const Strip = ({ value, ink, short }) => (
  <span
    className="strip"
    style={{ '--v': `${Math.min(100, value * 100)}%`, '--ink': ink }}
    data-short={short || undefined}
  />
);

// ---------- 垄沟数字：一笔画出来，中间留两道沟 ----------
const GLYPHS = {
  0: 'M28 9C14 9 9 20 9 32V68C9 80 14 91 28 91S47 80 47 68V32C47 20 42 9 28 9Z',
  1: 'M12 26L31 9V91',
  2: 'M9 31C9 16 17 9 28 9S47 17 47 30C47 42 41 49 33 57L9 83V91H48',
  3: 'M9 26C11 14 18 9 28 9C40 9 46 16 46 27S39 47 24 47C40 47 47 55 47 68S40 91 28 91C17 91 10 85 8 73',
  4: 'M37 91V9L8 66H50',
  5: 'M45 9H14L11 46C15 41 21 38 28 38C41 38 47 48 47 63S41 91 27 91C17 91 11 86 8 75',
  6: 'M45 24C43 13 37 9 29 9C14 9 9 24 9 50V64C9 82 16 91 28 91S47 81 47 66S40 42 28 42S9 50 9 64',
  7: 'M8 9H47L21 91',
  8: 'M28 47C17 47 11 39 11 28S17 9 28 9S45 17 45 28S39 47 28 47C15 47 9 56 9 69S16 91 28 91S47 82 47 69S41 47 28 47',
  9: 'M11 76C13 87 19 91 27 91C42 91 47 76 47 50V36C47 18 40 9 28 9S9 19 9 34S16 58 28 58S47 50 47 36',
  '+': 'M28 30V70M8 50H48',
  ':': 'M12 25V41M12 59V75',
};
const widthOf = (c) => (c === ':' ? 24 : 56);
export function Digits({ text, height }) {
  let x = 0;
  const all = [...text].map((c) => {
    const at = x;
    x += widthOf(c) + 4;
    return [c, at];
  });
  return (
    <svg
      className="digits"
      viewBox={`0 0 ${x - 4} 100`}
      height={height}
      width={((x - 4) * height) / 100}
      aria-hidden="true"
    >
      {all.map(([c, at], i) => (
        <g key={all.length - i} transform={`translate(${at})`}>
          <path d={GLYPHS[c]} />
          <path d={GLYPHS[c]} />
          <path d={GLYPHS[c]} />
        </g>
      ))}
    </svg>
  );
}
