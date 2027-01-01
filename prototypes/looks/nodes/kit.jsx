// 小零件：图标、菜单、悬停提示、底部的一句话
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ui, useUI } from './ui.js';

const PATHS = {
  play: 'M5 3.2v9.6L13 8z',
  pause: 'M4.5 3.5h2.6v9H4.5zM8.9 3.5h2.6v9H8.9z',
  left: 'M9.8 3.5 5.3 8l4.5 4.5',
  right: 'M6.2 3.5 10.7 8l-4.5 4.5',
  down: 'M3.8 6.2 8 10.4l4.2-4.2',
  plus: 'M8 3v10M3 8h10',
  close: 'M3.5 3.5l9 9M12.5 3.5l-9 9',
  min: 'M3 8.5h10',
  max: 'M3.5 3.5h9v9h-9z',
  check: 'M3.2 8.4 6.5 11.6 12.8 4.8',
  fit: 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10',
  set: 'M2 5h6M12 5h2M2 11h2M8 11h6M10 3v4M6 9v4',
};
export function Icon({ name }) {
  const solid = name === 'play' || name === 'pause';
  return (
    <svg className={solid ? 'icon solid' : 'icon'} viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** 右键菜单和下拉：items 里 null 是分隔线 */
export function Menu() {
  const { menu } = useUI();
  const ref = useRef(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    el.style.left = `${Math.max(6, Math.min(menu.x, innerWidth - width - 6))}px`;
    el.style.top = `${menu.y + height > innerHeight - 6 ? Math.max(6, (menu.up ?? menu.y) - height) : menu.y}px`;
    el.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
  }, [menu]);
  if (!menu) return null;
  const keys = (e) => {
    const list = [...ref.current.querySelectorAll('button:not(:disabled)')];
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    list[(list.indexOf(document.activeElement) + step + list.length) % list.length].focus();
  };
  return (
    <menu className="menu" ref={ref} onKeyDown={keys} onPointerDown={(e) => e.stopPropagation()}>
      {menu.items.map((item, i) =>
        item ? (
          <button
            key={item.text}
            disabled={item.off}
            className={item.on ? 'on' : ''}
            onClick={() => {
              ui.set({ menu: null });
              item.run();
            }}
          >
            {item.color && <i style={{ background: item.color }} />}
            {item.text}
            {item.hint && <small>{item.hint}</small>}
          </button>
        ) : (
          <hr key={i} />
        ),
      )}
    </menu>
  );
}

/** 悬停 0.75 秒后出现的提示，文字写在 data-tip 上 */
export function Tip() {
  const [tip, set] = useState(null);
  useEffect(() => {
    let timer;
    let now = null;
    const hide = () => {
      clearTimeout(timer);
      now = null;
      set(null);
    };
    const over = (e) => {
      const el = e.target.closest?.('[data-tip]');
      if (el === now) return;
      hide();
      now = el;
      if (el)
        timer = setTimeout(() => {
          const r = el.getBoundingClientRect();
          if (r.width)
            set({ text: el.dataset.tip, x: r.left + r.width / 2, y: r.bottom + 6, up: r.top - 6 });
        }, 750);
    };
    addEventListener('pointerover', over);
    addEventListener('pointerdown', hide);
    addEventListener('wheel', hide, { passive: true });
    return () => {
      removeEventListener('pointerover', over);
      removeEventListener('pointerdown', hide);
      removeEventListener('wheel', hide);
    };
  }, []);
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!tip) return;
    const { width, height } = ref.current.getBoundingClientRect();
    ref.current.style.left = `${Math.max(6, Math.min(tip.x - width / 2, innerWidth - width - 6))}px`;
    ref.current.style.top = `${tip.y + height > innerHeight - 6 ? tip.up - height : tip.y}px`;
  }, [tip]);
  return (
    tip && (
      <div className="tip" role="tooltip" ref={ref}>
        {tip.text}
      </div>
    )
  );
}

export function Toast() {
  const { toast } = useUI();
  return (
    toast && (
      <div className="toast" role="status">
        {toast.text}
        {toast.undo && (
          <button
            onClick={() => {
              toast.undo();
              ui.set({ toast: null });
            }}
          >
            撤销
          </button>
        )}
      </div>
    )
  );
}
