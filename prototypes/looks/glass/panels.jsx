// 面板：停靠在两侧，能拖下来浮着、贴边吸附、折叠成一条、关掉再打开。
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';
import { clamp } from './geometry.js';
import { IconButton, openMenu } from './ui.jsx';

export const EDGE = 8; // 面板离窗口边多远，也是吸附的距离
const Context = createContext(null);
export const usePanels = () => useContext(Context);

const start = () => ({
  left: ['timer', 'plans', 'stages', 'month', 'overview'],
  right: ['records', 'todos', 'adjust'],
  float: {}, // id → { x, y, w }
  folded: {},
  closed: {},
  width: { left: 244, right: 252 },
});

export function PanelProvider({ children }) {
  const [layout, setLayout] = useState(start);
  const [drag, setDrag] = useState(null); // { id, side, index } 正在拖的面板会落在哪
  const value = useMemo(() => {
    const without = (l, id) => ({
      ...l,
      left: l.left.filter((p) => p !== id),
      right: l.right.filter((p) => p !== id),
    });
    const patch = (key, id, v) => setLayout((l) => ({ ...l, [key]: { ...l[key], [id]: v } }));
    return {
      fold: (id) => setLayout((l) => ({ ...l, folded: { ...l.folded, [id]: !l.folded[id] } })),
      show: (id, open = true) => patch('closed', id, !open),
      resize: (side, w) => patch('width', side, w),
      float: (id, box) =>
        setLayout((l) => ({
          ...without(l, id),
          float: { ...l.float, [id]: { ...l.float[id], ...box } },
        })),
      dock: (id, side, index = 99) =>
        setLayout((l) => {
          const next = without(l, id);
          const { [id]: _gone, ...float } = l.float;
          next[side].splice(index, 0, id);
          return { ...next, float };
        }),
      reset: () => setLayout(start()),
      setDrag,
    };
  }, []);
  return <Context.Provider value={{ layout, drag, ...value }}>{children}</Context.Provider>;
}

const outer = (value, lines) => {
  const near = lines.find((line) => Math.abs(line - value) < EDGE);
  return near ?? value;
};

/** 按住标题栏拖：离开原位就浮起来，靠近两侧时显示会插到哪里 */
function dragPanel(e, id, panels, el) {
  if (e.button || e.target.closest('button')) return;
  const box = el.getBoundingClientRect();
  const grip = [e.clientX - box.left, e.clientY - box.top];
  const area = el.closest('.panels').getBoundingClientRect();
  let moving = false;
  let target = null;
  let at = null;
  const move = (ev) => {
    if (!moving && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 4) return;
    moving = true;
    const others = [...document.querySelectorAll('.panel')].filter((p) => p.dataset.id !== id);
    const w = box.width;
    const h = Math.min(el.offsetHeight || box.height, box.height);
    let x = ev.clientX - grip[0] - area.left;
    let y = ev.clientY - grip[1] - area.top;
    // 吸附：窗口边、别的面板的边
    const rects = others.map((p) => p.getBoundingClientRect());
    x = outer(x, [
      EDGE,
      ...rects.map((r) => r.right - area.left),
      ...rects.map((r) => r.left - area.left),
    ]);
    x =
      outer(x + w, [
        area.width - EDGE,
        ...rects.map((r) => r.left - area.left),
        ...rects.map((r) => r.right - area.left),
      ]) - w;
    y = outer(y, [
      EDGE,
      ...rects.map((r) => r.bottom - area.top),
      ...rects.map((r) => r.top - area.top),
    ]);
    y = outer(y + h, [area.height - EDGE, ...rects.map((r) => r.top - area.top)]) - h;
    x = clamp(x, 60 - w, area.width - 60);
    y = clamp(y, 0, area.height - 28);
    at = { x, y, w };
    const px = ev.clientX - area.left;
    const side = px < 72 ? 'left' : px > area.width - 72 ? 'right' : null;
    target = null;
    if (side) {
      const list = [...document.querySelectorAll(`.dock[data-side=${side}] .panel`)].filter(
        (p) => p.dataset.id !== id,
      );
      const shown = list.findIndex(
        (p) => ev.clientY < p.getBoundingClientRect().top + p.offsetHeight / 2,
      );
      const before = shown < 0 ? null : list[shown].dataset.id;
      const order = panels.layout[side].filter((p) => p !== id);
      target = { id, side, before, index: before ? order.indexOf(before) : order.length };
    }
    panels.float(id, at);
    panels.setDrag(target ?? { id });
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    panels.setDrag(null);
    if (target) panels.dock(id, target.side, target.index);
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
}

/**
 * 一块面板。title 标题，note 标题栏上的读数，brief 折叠后才换上去的读数，tools 标题栏上的按钮。
 */
export function Panel({ id, title, note, brief, tools, children, className = '' }) {
  const panels = usePanels();
  const ref = useRef(null);
  const { layout, drag } = panels;
  const float = layout.float[id];
  const folded = layout.folded[id];
  const menu = (e) =>
    openMenu(e, [
      { label: folded ? '展开' : '折叠', run: () => panels.fold(id) },
      '-',
      {
        label: '停靠到左侧',
        run: () => panels.dock(id, 'left'),
        disabled: layout.left.includes(id),
      },
      {
        label: '停靠到右侧',
        run: () => panels.dock(id, 'right'),
        disabled: layout.right.includes(id),
      },
      '-',
      { label: '关闭面板', run: () => panels.show(id, false) },
    ]);
  return (
    <section
      ref={ref}
      className={`panel glass ${className}`}
      data-id={id}
      data-folded={folded || undefined}
      data-float={float ? '' : undefined}
      data-dragging={drag?.id === id || undefined}
      style={float && { left: float.x, top: float.y, width: float.w }}
      aria-label={title}
    >
      <header
        onPointerDown={(e) => dragPanel(e, id, panels, ref.current)}
        onDoubleClick={(e) => !e.target.closest('button') && panels.fold(id)}
        onContextMenu={menu}
      >
        <h2>{title}</h2>
        <span className="note">{folded ? (brief ?? note) : note}</span>
        {!folded && tools}
        <IconButton
          tip={folded ? '展开' : '折叠'}
          aria-expanded={!folded}
          onClick={() => panels.fold(id)}
        >
          <ChevronDown size={14} className="fold" />
        </IconButton>
        <IconButton tip="关闭面板" onClick={() => panels.show(id, false)}>
          <X size={13} />
        </IconButton>
      </header>
      {!folded && <div className="body">{children}</div>}
    </section>
  );
}

/** 一侧的停靠栏；内侧边缘能拖宽窄 */
export function Dock({ side, items }) {
  const panels = usePanels();
  const { layout, drag } = panels;
  const width = widthOf(layout, side);
  const list = layout[side].filter((id) => items[id] && !layout.closed[id]);
  const line = drag?.side === side;
  const resize = (e) => {
    e.preventDefault();
    const from = e.clientX;
    const move = (ev) =>
      panels.resize(
        side,
        clamp(width + (ev.clientX - from) * (side === 'left' ? 1 : -1), 216, 340),
      );
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  return (
    <div className="dock" data-side={side} data-target={line || undefined} style={{ width }}>
      {list.map((id) => (
        <div
          className="slot"
          key={id}
          data-id={id}
          data-before={(line && drag.before === id) || undefined}
        >
          {items[id]}
        </div>
      ))}
      {line && !drag.before && <div className="slot end" data-before />}
      {list.length > 0 && (
        <div className="grip" onPointerDown={resize} role="separator" aria-orientation="vertical" />
      )}
    </div>
  );
}

/** 窗口窄时两侧跟着收一点，中间留得多些 */
const widthOf = (layout, side) => Math.min(layout.width[side], Math.max(216, innerWidth * 0.23));
/** 停靠栏占掉多宽；只剩折叠条时不算，画布可以伸到下面 */
export const dockInset = (layout, side, items) =>
  layout[side].some((id) => items[id] && !layout.closed[id] && !layout.folded[id])
    ? widthOf(layout, side) + EDGE * 2
    : EDGE;

/** 窗口变小时，浮着的面板跟着留在看得见的地方 */
export function useKeepInside() {
  const { layout, float } = usePanels();
  const now = useRef(layout.float);
  now.current = layout.float;
  useEffect(() => {
    const fit = () => {
      for (const [id, box] of Object.entries(now.current))
        if (box.x > innerWidth - 80 || box.y > innerHeight - 90)
          float(id, {
            x: Math.min(box.x, innerWidth - box.w - EDGE),
            y: Math.min(box.y, innerHeight - 160),
          });
    };
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [float]);
}
