// 画布：平移、缩放、框选、选中、拖线头。节点和线都由排版算好，这里只负责画和接鼠标。
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmt, store, TODAY } from '../store.js';
import { strand } from './cable.js';
import { monthGraph } from './layout-month.js';
import { planGraph } from './layout-plan.js';
import { todayGraph } from './layout-today.js';
import { canvasMenu, nodeMenu } from './menus.js';
import { NODES } from './nodes.jsx';
import { arrange, ui, useData, useTick, useUI } from './ui.js';

/** 现在这张图和取景，键盘和标题栏也要用 */
export const stage = { graph: null, view: { x: 0, y: 0, k: 1 }, moved: false, apply() {} };

export function fit() {
  stage.view = { x: 0, y: 0, k: 1 };
  stage.moved = false;
  stage.apply();
}
/** 以 (cx, cy) 为中心缩放 */
export function zoom(factor, cx = stage.size.w / 2, cy = stage.size.h / 2) {
  const { x, y, k } = stage.view;
  const next = Math.min(2.5, Math.max(0.5, k * factor));
  stage.view = { k: next, x: cx - ((cx - x) / k) * next, y: cy - ((cy - y) / k) * next };
  stage.moved = true;
  stage.apply();
}
function pan(dx, dy) {
  const { view: v, size } = stage;
  v.x = Math.min(size.w * 0.8, Math.max(-size.w * (v.k - 0.2), v.x + dx));
  v.y = Math.min(size.h * 0.8, Math.max(-size.h * (v.k - 0.2), v.y + dy));
  stage.moved = true;
  stage.apply();
}

const build = { today: todayGraph, month: monthGraph, plans: planGraph };

export function Graph() {
  const state = useUI();
  const { page, date, month, folded, split, selected } = state;
  useData();
  const box = useRef(null);
  const world = useRef(null);
  const marquee = useRef(null);
  const [size, setSize] = useState(null);

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      stage.size = { w, h };
      if (!stage.moved) stage.view = { x: 0, y: 0, k: 1 };
      setSize({ w, h });
    });
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // 换一页、换一天，取景回到全图
  useLayoutEffect(fit, [page, date, month]);

  const graph = size && build[page](page === 'month' ? month : date, size.w, size.h, folded, split);
  stage.graph = graph;
  stage.apply = () => {
    const { x, y, k } = stage.view;
    if (!world.current) return;
    world.current.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    box.current.style.backgroundPosition = `${x}px ${y}px`;
    box.current.style.backgroundSize = `${24 * k}px ${24 * k}px`;
    const label = document.getElementById('zoom');
    if (label) label.textContent = `${Math.round(k * 100)}%`;
    const unit = document.getElementById('unit');
    if (unit) unit.textContent = stage.graph?.unit ?? '';
  };
  useLayoutEffect(() => stage.apply());

  useEffect(() => {
    const el = box.current;
    const wheel = (e) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.shiftKey) pan(-e.deltaY || -e.deltaX, 0);
      else zoom(Math.exp(-e.deltaY * 0.0012), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  /** 鼠标在画布里的坐标 */
  const point = (e) => {
    const r = box.current.getBoundingClientRect();
    const { x, y, k } = stage.view;
    return [(e.clientX - r.left - x) / k, (e.clientY - r.top - y) / k];
  };

  const down = (e) => {
    const node = e.target.closest?.('[data-node]');
    ui.set({ menu: null });
    if (e.button === 1) {
      e.preventDefault();
      return drag(e, (dx, dy) => pan(dx, dy), null, 'panning');
    }
    if (e.button || e.target.closest?.('button, input')) return;
    if (node) {
      const id = node.dataset.node;
      const many = e.ctrlKey || e.shiftKey;
      const now = ui.get().selected;
      ui.set({
        selected: !many ? [id] : now.includes(id) ? now.filter((i) => i !== id) : [...now, id],
      });
      return;
    }
    const [x0, y0] = point(e);
    const kept = e.ctrlKey || e.shiftKey ? ui.get().selected : [];
    ui.set({ selected: kept });
    drag(
      e,
      (_, __, ev) => {
        const [x, y] = point(ev);
        const r = {
          x: Math.min(x, x0),
          y: Math.min(y, y0),
          w: Math.abs(x - x0),
          h: Math.abs(y - y0),
        };
        Object.assign(marquee.current.style, {
          display: 'block',
          left: `${r.x}px`,
          top: `${r.y}px`,
          width: `${r.w}px`,
          height: `${r.h}px`,
        });
        const hit = graph.nodes
          .filter((n) => n.x < r.x + r.w && n.x + n.w > r.x && n.y < r.y + r.h && n.y + n.h > r.y)
          .map((n) => n.id);
        const next = [...new Set([...kept, ...hit])];
        if (next.join() !== ui.get().selected.join()) ui.set({ selected: next });
      },
      () => (marquee.current.style.display = 'none'),
    );
  };

  const menu = (e) => {
    e.preventDefault();
    const id = e.target.closest?.('[data-node]')?.dataset.node;
    const node = graph.nodes.find((n) => n.id === id);
    if (node && !selected.includes(id)) ui.set({ selected: [id] });
    ui.set({ menu: { x: e.clientX, y: e.clientY, items: node ? nodeMenu(node) : canvasMenu() } });
  };

  return (
    <main className={`graph on-${page}`} ref={box} onPointerDown={down} onContextMenu={menu}>
      <div className="world" ref={world}>
        {graph && (
          <>
            <Wires graph={graph} size={size} />
            {graph.head?.map((h) => (
              <span key={h.text} className="head" style={{ left: h.x }}>
                {h.text}
              </span>
            ))}
            {graph.nodes.map((n) => {
              const Body = NODES[n.kind];
              return <Body key={n.id} n={n} on={selected.includes(n.id)} split={split} />;
            })}
            {graph.wires.map(
              (w) =>
                w.end && (
                  <i
                    key={`end${w.key}`}
                    className="plug end"
                    style={{ left: w.end.x, top: w.end.y, height: w.end.h }}
                  />
                ),
            )}
            {graph.wires.map(
              (w) => w.plug && <Plug key={`plug${w.key}`} plug={w.plug} point={point} />,
            )}
          </>
        )}
        <div className="marquee" ref={marquee} />
      </div>
    </main>
  );
}

/** 按住拖：move(dx, dy, e) 每次移动，end(e) 松手 */
export function drag(e, move, end, cls) {
  let [x, y] = [e.clientX, e.clientY];
  const root = document.documentElement;
  if (cls) root.classList.add(cls);
  const onMove = (ev) => {
    move(ev.clientX - x, ev.clientY - y, ev);
    [x, y] = [ev.clientX, ev.clientY];
  };
  const stop = (ev) => {
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', stop);
    removeEventListener('pointercancel', stop);
    if (cls) root.classList.remove(cls);
    end?.(ev);
  };
  addEventListener('pointermove', onMove);
  addEventListener('pointerup', stop);
  addEventListener('pointercancel', stop);
}

function Wires({ graph, size }) {
  const svg = useRef(null);
  const { running } = store.timer();
  // 正在计时的那根线上，缺口慢慢往接口那头走。每秒 7 步，别的线都不动；暂停、窗口看不见时停
  useEffect(() => {
    if (!running || matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    let step = 0;
    const id = setInterval(() => {
      if (document.hidden) return;
      step = (step + 1) % 156;
      for (const el of svg.current?.querySelectorAll('.live') ?? [])
        el.style.strokeDashoffset = -step;
    }, 140);
    return () => clearInterval(id);
  }, [running]);
  return (
    <svg
      className={`wires ${running ? 'is-running' : ''}`}
      ref={svg}
      width={size.w}
      height={size.h}
    >
      {graph.wires.map((w) =>
        w.cls === 'grow' ? (
          <Grow key={w.key} w={w} />
        ) : (
          <path
            key={w.key}
            id={w.plug && `o${w.plug.item.id}`}
            className={w.cls}
            d={w.d}
            stroke={w.color}
            strokeWidth={w.w}
          />
        ),
      )}
      <path id="pull" />
    </svg>
  );
}

/** 正在长的那一股：5 分钟从头长到接口 */
function Grow({ w }) {
  const ref = useRef(null);
  useTick(() => {
    const t = store.timer();
    const entry =
      t.planId === w.plan ? t : store.day(TODAY).entries.find((e) => e.planId === w.plan);
    const part = ((entry.studied / 300) % 1) + 0.001;
    ref.current.style.strokeDasharray = `${part.toFixed(3)} 2`;
  });
  return (
    <path ref={ref} className="grow" d={w.d} stroke={w.color} strokeWidth={w.w} pathLength="1" />
  );
}

/** 悬着的接头：拖到后面的某天接上，就是调入 */
function Plug({ plug, point }) {
  const { item, x, y, w = 15, h, from, down: hanging, count, color } = plug;
  const down = (e) => {
    if (e.button) return;
    e.stopPropagation();
    e.preventDefault();
    const pull = document.getElementById('pull');
    const button = e.currentTarget;
    const wire = document.getElementById(`o${item.id}`);
    pull.setAttribute('stroke', color);
    let over = null;
    drag(
      e,
      (_, __, ev) => {
        const [px, py] = point(ev);
        const r = count * 3 + 6;
        const low = from[1] + r + 2;
        const points = hanging
          ? [from, [from[0], low], [px, low], [px, py]]
          : [from, [Math.max(from[0] + 12, px), from[1]], [Math.max(from[0] + 12, px), py]];
        pull.setAttribute(
          'd',
          Array.from({ length: count }, (_u, i) => strand(points, -i * 3, r)).join(''),
        );
        button.style.transform = `translate(${px - x - w / 2}px, ${py - y - h / 2}px)`;
        if (wire) wire.style.opacity = 0;
        button.style.pointerEvents = 'none';
        const node = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-date]');
        over?.classList.remove('over');
        over = node?.dataset.date > TODAY ? node : null;
        over?.classList.add('over');
      },
      () => {
        pull.setAttribute('d', '');
        button.style.transform = '';
        button.style.pointerEvents = '';
        if (wire) wire.style.opacity = '';
        if (!over) return;
        over.classList.remove('over');
        const to = over.dataset.date;
        const { split } = ui.get();
        if (split?.id !== item.id) return arrange(item, [{ date: to, minutes: item.minutes }]);
        const used = Object.values(split.items).reduce((a, b) => a + b, 0);
        const items = { ...split.items, [to]: (split.items[to] ?? 0) + item.minutes - used };
        ui.set({ split: { ...split, items } });
      },
      'plugging',
    );
  };
  return (
    <button
      className={hanging ? 'plug down' : 'plug'}
      style={{ left: x, top: y, width: w, height: h }}
      onPointerDown={down}
      data-tip={`${item.planName}，${fmt.dayName(item.date)}没学够的 ${item.minutes} 分钟。拖到后面的某一天接上`}
      aria-label={`没学够的 ${item.minutes} 分钟`}
    />
  );
}
