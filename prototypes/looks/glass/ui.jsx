// 到处都用的小东西：跟着数据刷新、菜单、悬停提示、叶子记号。
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Check } from 'lucide-react';
import { store } from '../store.js';

// ---------- 跟着数据刷新 ----------
let dataVersion = 0;
let tickVersion = 0;
store.on((reason) => {
  tickVersion += 1;
  if (reason === 'data') dataVersion += 1;
});
/** 数据变了才重画 */
export const useData = () => useSyncExternalStore(store.on, () => dataVersion);
/** 每秒重画：只给有读数的小块用 */
export const useTick = () => useSyncExternalStore(store.on, () => tickVersion);

// ---------- 叶子记号：代替色点，认得出是哪个计划 ----------
const needles = Array.from({ length: 7 }, (_, i) => {
  const a = (i - 3) * 0.38;
  return `M${8 + Math.sin(a) * 2} ${14 - Math.cos(a) * 2}L${(8 + Math.sin(a) * 9).toFixed(1)} ${(14 - Math.cos(a) * 9).toFixed(1)}`;
}).join('');
const MARKS = [
  <path key="1" d={needles} />,
  <path key="2" d="M4 14C3 8 7 3 13 2c0 6-3 11-9 12zM4 14c2-4 4-6 6-8" />,
  <path
    key="3"
    d="M8 14C6 11 1.5 9 2.6 5.4 3.6 2.6 7 2.8 8 5.6 9 2.8 12.4 2.6 13.4 5.4 14.5 9 10 11 8 14zM8 14V8"
  />,
  <path key="4" d="M8 14.5C2.6 13 1.8 4 8 2c6.2 2 5.4 11 0 12.5zM8 14.5V6" />,
];
export const Mark = ({ id, size = 16 }) => (
  <svg
    className="mark"
    width={size}
    height={size}
    viewBox="0 0 16 16"
    style={{ color: `var(--plan-${((id - 1) % 4) + 1})` }}
    aria-hidden="true"
  >
    {MARKS[(id - 1) % MARKS.length]}
  </svg>
);

/** 一根刻度 10 分钟，和松针一样；超出目标的接着往后排 */
export function Ticks({ studied, target, tone }) {
  const done = studied / 600;
  const count = Math.max(1, Math.ceil(Math.max(target / 10, done)));
  return (
    <div className="ticks" style={tone && { '--fill': tone }} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i key={i} data-extra={i >= Math.ceil(target / 10) || undefined}>
          <b style={{ height: `${Math.min(1, Math.max(0, done - i)) * 100}%` }} />
        </i>
      ))}
    </div>
  );
}

// ---------- 菜单 ----------
let showMenu = () => {};
/** 在鼠标处（或某个元素下面）打开菜单。items：{ label, hint, run, checked, disabled } 或 '-' */
export function openMenu(e, items) {
  e.preventDefault();
  e.stopPropagation();
  const box = e.type === 'contextmenu' ? null : e.currentTarget.getBoundingClientRect();
  showMenu({
    x: box ? box.left : e.clientX,
    y: box ? box.bottom + 4 : e.clientY,
    items: items.filter(Boolean),
  });
}
export function MenuHost() {
  const [menu, setMenu] = useState(null);
  const [active, setActive] = useState(-1);
  const ref = useRef(null);
  useEffect(() => {
    showMenu = (next) => {
      setActive(-1);
      setMenu(next);
    };
  }, []);
  useLayoutEffect(() => {
    if (!menu) return undefined;
    const el = ref.current;
    el.style.left = `${Math.min(menu.x, innerWidth - el.offsetWidth - 6)}px`;
    el.style.top = `${menu.y + el.offsetHeight > innerHeight - 6 ? Math.max(6, menu.y - el.offsetHeight) : menu.y}px`;
    const last = document.activeElement;
    el.focus();
    const outside = (e) => !el.contains(e.target) && setMenu(null);
    const close = () => setMenu(null);
    addEventListener('pointerdown', outside, true);
    addEventListener('blur', close);
    return () => {
      removeEventListener('pointerdown', outside, true);
      removeEventListener('blur', close);
      last?.focus?.({ preventScroll: true });
    };
  }, [menu]);
  if (!menu) return null;
  const run = (item) => {
    if (item.disabled) return;
    setMenu(null);
    item.run();
  };
  const move = (step) => {
    let i = active;
    do i = (i + step + menu.items.length) % menu.items.length;
    while (menu.items[i] === '-' || menu.items[i].disabled);
    setActive(i);
  };
  return (
    <div
      ref={ref}
      className="menu glass"
      role="menu"
      tabIndex={-1}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') setMenu(null);
        else if (e.key === 'ArrowDown') move(1);
        else if (e.key === 'ArrowUp') move(-1);
        else if (e.key === 'Enter' && active >= 0) run(menu.items[active]);
        else return;
        e.preventDefault();
      }}
    >
      {menu.items.map((item, i) =>
        item === '-' ? (
          <hr key={i} />
        ) : (
          <div
            key={i}
            role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
            aria-checked={item.checked}
            aria-disabled={item.disabled}
            data-active={i === active || undefined}
            onPointerEnter={() => setActive(i)}
            onClick={() => run(item)}
          >
            {item.checked && <Check size={13} />}
            <span>{item.label}</span>
            {item.hint && <kbd>{item.hint}</kbd>}
          </div>
        ),
      )}
    </div>
  );
}

// ---------- 悬停提示：停 0.75 秒才出现，点过就不再出来 ----------
export function TipHost() {
  const [tip, setTip] = useState(null);
  useEffect(() => {
    let timer;
    let over = null;
    const hide = () => {
      clearTimeout(timer);
      setTip(null);
    };
    const enter = (e) => {
      const el = e.target.closest?.('[data-tip]');
      if (el === over) return;
      over = el;
      hide();
      if (!el) return;
      timer = setTimeout(() => {
        if (!el.isConnected) return;
        const box = el.getBoundingClientRect();
        const below = box.bottom + 34 < innerHeight;
        setTip({
          text: el.dataset.tip,
          x: box.left + box.width / 2,
          y: below ? box.bottom + 6 : box.top - 6,
          below,
        });
      }, 750);
    };
    addEventListener('pointerover', enter);
    addEventListener('pointerdown', hide, true);
    addEventListener('keydown', hide, true);
    return () => {
      hide();
      removeEventListener('pointerover', enter);
      removeEventListener('pointerdown', hide, true);
      removeEventListener('keydown', hide, true);
    };
  }, []);
  const place = (el) => {
    if (!el) return;
    const half = el.offsetWidth / 2;
    el.style.left = `${Math.min(innerWidth - half - 6, Math.max(half + 6, tip.x))}px`;
  };
  return (
    tip && (
      <div ref={place} className="tip" data-below={tip.below} style={{ top: tip.y }}>
        {tip.text}
      </div>
    )
  );
}

/** 图标按钮 */
export const IconButton = ({ tip, children, ...rest }) => (
  <button type="button" className="icon" data-tip={tip} aria-label={tip} {...rest}>
    {children}
  </button>
);
