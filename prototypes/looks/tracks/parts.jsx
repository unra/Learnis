// 小部件：右键菜单、悬停提示、能左右拖的数值、分段开关、分隔线
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { set, ui, useUI } from './ui.js';

// ---------- 悬停提示：停 0.75 秒才出现 ----------
let timer = 0;
let shownFor = null;
const tipBox = () => document.getElementById('tip');
export function hideTip() {
  clearTimeout(timer);
  shownFor = null;
  tipBox()?.classList.remove('on');
}
export function showTip(value, x, y, key = value) {
  if (key === shownFor && value) return;
  hideTip();
  if (!value) return;
  shownFor = key;
  timer = setTimeout(() => {
    const box = tipBox();
    box.textContent = value;
    const { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.min(innerWidth - width - 6, x + 10)}px`;
    box.style.top = `${y + 20 + height > innerHeight ? y - height - 8 : y + 20}px`;
    box.classList.add('on');
  }, 750);
}
/** 给普通按钮用：<button {...tip('开始')}> */
export const tip = (value) => ({
  'aria-label': value,
  onPointerEnter: (e) =>
    showTip(value, e.clientX, e.currentTarget.getBoundingClientRect().bottom - 12),
  onPointerLeave: hideTip,
  onPointerDown: hideTip,
});

// ---------- 右键菜单 ----------
export function Menu() {
  useUI();
  const ref = useRef(null);
  const { menu } = ui;
  useLayoutEffect(() => {
    if (!menu) return;
    const { width, height } = ref.current.getBoundingClientRect();
    ref.current.style.left = `${Math.min(menu.x, innerWidth - width - 4)}px`;
    ref.current.style.top = `${menu.y + height > innerHeight - 4 ? menu.y - height : menu.y}px`;
    ref.current.focus();
    const close = (e) => ref.current?.contains(e.target) || set({ menu: null });
    addEventListener('pointerdown', close, true);
    addEventListener('blur', close);
    return () => {
      removeEventListener('pointerdown', close, true);
      removeEventListener('blur', close);
    };
  }, [menu]);
  if (!menu) return null;
  const step = (e) => {
    if (e.key === 'Escape') set({ menu: null });
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const list = [...ref.current.querySelectorAll('button:enabled')];
      const i = list.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      list.at(i % list.length)?.focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <div className="menu" role="menu" ref={ref} tabIndex={-1} onKeyDown={step}>
      {menu.items.map((item, i) =>
        item ? (
          <button
            key={item.label}
            role="menuitem"
            disabled={item.disabled}
            onPointerEnter={(e) => e.currentTarget.focus()}
            onClick={() => {
              set({ menu: null });
              item.run();
            }}
          >
            {item.label}
            {item.key && <kbd>{item.key}</kbd>}
          </button>
        ) : (
          <hr key={i} />
        ),
      )}
    </div>
  );
}

// ---------- 能拖的数值：左右拖改数，单击直接输入 ----------
export function Hot({ value, show, parse, step = 1, onPreview, onCommit, disabled, label }) {
  const [typing, setTyping] = useState(false);
  const drag = useRef(null);
  if (disabled) return <span className="fixed">{show(value)}</span>;
  if (typing) {
    const finish = (e) => {
      setTyping(false);
      const next = parse(e.currentTarget.value);
      if (next !== null && next !== value) onCommit(next);
    };
    return (
      <input
        className="typing"
        aria-label={label}
        defaultValue={show(value)}
        autoFocus
        onFocus={(e) => e.target.select()}
        onBlur={finish}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') setTyping(false);
          e.stopPropagation();
        }}
      />
    );
  }
  return (
    <button
      className="hot"
      aria-label={`${label} ${show(value)}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, value, last: value, moved: false };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        const dx = e.clientX - d.x;
        if (!d.moved && Math.abs(dx) < 3) return;
        d.moved = true;
        d.last = d.value + Math.round(dx / 4) * step * (e.shiftKey ? 10 : 1);
        onPreview?.(d.last);
      }}
      onPointerUp={() => {
        const d = drag.current;
        drag.current = null;
        if (d?.moved) onCommit(d.last);
        else if (d) setTyping(true);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') setTyping(true);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          onCommit(value + (e.key === 'ArrowUp' ? step : -step));
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {show(value)}
    </button>
  );
}

export const Segment = ({ value, options, onChange, label }) => (
  <div className="segment" role="group" aria-label={label}>
    {options.map(([key, name]) => (
      <button key={key} aria-pressed={key === value} onClick={() => onChange(key)}>
        {name}
      </button>
    ))}
  </div>
);

/** 分隔线：拖动改两边的大小，双击还原 */
export function Splitter({ vertical, value, onChange, onReset, min, max, invert }) {
  const drag = useRef(null);
  return (
    <div
      className={vertical ? 'split v' : 'split h'}
      role="separator"
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { at: vertical ? e.clientX : e.clientY, value };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const d = (vertical ? e.clientX : e.clientY) - drag.current.at;
        onChange(Math.min(max, Math.max(min, drag.current.value + (invert ? -d : d))));
      }}
      onPointerUp={() => (drag.current = null)}
    />
  );
}

export function Icon({ d, size = 16 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.25"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

/** 点两下才算数的按钮：第一下变成确认 */
export function Sure({ label, sure, onDo }) {
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    const id = setTimeout(() => setAsked(false), 4000);
    return () => clearTimeout(id);
  }, [asked]);
  return (
    <button
      className={asked ? 'button solid' : 'button'}
      onClick={() => {
        if (asked) onDo();
        setAsked(!asked);
      }}
    >
      {asked ? sure : label}
    </button>
  );
}
