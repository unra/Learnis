// 桌面：底下是画，上面一块块窗格。位置由 layout.js 算，这里负责动画、拖窄缝、拖标题换位置。
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { createSolver, moveBeside, swap } from './layout.js';
import { createScene } from './scene.js';

const EDGE = 6;
const TIME = 200;
const ease = (t) => 1 - (1 - t) ** 3;
const still = matchMedia('(prefers-reduced-motion: reduce)');
const same = (a, b) => a && b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

/** 指针落在一块窗格的哪儿：中间是对调，靠边是挪到那一边 */
function zoneOf(rect, x, y) {
  const [u, v] = [(x - rect.x) / rect.w, (y - rect.y) / rect.h];
  if (u > 0.28 && u < 0.72 && v > 0.28 && v < 0.72) return 'swap';
  const near = { left: u, right: 1 - u, top: v, bottom: 1 - v };
  return Object.keys(near).reduce((a, b) => (near[b] < near[a] ? b : a));
}
const zoneRect = (r, zone) =>
  ({
    swap: r,
    left: { ...r, w: r.w / 2 },
    right: { ...r, x: r.x + r.w / 2, w: r.w / 2 },
    top: { ...r, h: r.h / 2 },
    bottom: { ...r, y: r.y + r.h / 2, h: r.h / 2 },
  })[zone];

/**
 * panes：{ id: { title, note, foot, body, spec } }；max：放到最大的那块；focus：焦点窗格。
 * onLayout 每次算完布局把各块的位置交出去，键盘在窗格间移动时用。
 */
export function Desk({
  tree,
  panes,
  max,
  focus,
  sceneRef,
  onTree,
  onFocus,
  onMax,
  onHide,
  onMenu,
  onLayout,
}) {
  const root = useRef(null);
  const art = useRef(null);
  const nodes = useRef(new Map());
  const shown = useRef(new Map()); // 现在画在哪儿（动画中的）
  const target = useRef(new Map());
  const frame = useRef(0);
  const jump = useRef(true); // 这一次不要动画：刚打开、改窗口大小、拖窄缝
  const [area, setArea] = useState(null);
  const [drag, setDrag] = useState(null);
  const [, redraw] = useReducer((n) => n + 1, 0);

  const solve = useMemo(() => createSolver((id) => panes[id].spec), [panes]);
  const layout = useMemo(() => {
    if (!area) return { panes: new Map(), bars: [] };
    if (!max) return solve(tree, area);
    return { panes: new Map([[max, area]]), bars: [] };
  });

  // ---------- 画 ----------
  useLayoutEffect(() => {
    const scene = createScene(art.current);
    sceneRef.current = scene;
    const measure = () => {
      const { clientWidth: w, clientHeight: h } = root.current;
      jump.current = true;
      scene.resize(w, h);
      setArea({ x: EDGE, y: EDGE, w: w - EDGE * 2, h: h - EDGE * 2 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(root.current);
    return () => watch.disconnect();
  }, []);

  // ---------- 摆窗格：从现在的位置滑到新位置，画跟着一起动 ----------
  const paint = (id, r) => {
    shown.current.set(id, r);
    const el = nodes.current.get(id);
    if (el)
      Object.assign(el.style, {
        left: `${r.x}px`,
        top: `${r.y}px`,
        width: `${r.w}px`,
        height: `${r.h}px`,
      });
    if (id === 'sky') sceneRef.current.place(r);
  };
  useLayoutEffect(() => {
    if (!area) return;
    const goal = layout.panes;
    onLayout(goal);
    // 换页后不在了的窗格，忘掉它们的位置
    for (const id of shown.current.keys())
      if (id !== 'sky' && !nodes.current.has(id)) shown.current.delete(id);
    const changed = [...goal].some(([id, r]) => !same(r, target.current.get(id)));
    // 画被挡住时停在原处
    target.current = new Map([...goal]);
    const skip = jump.current || still.matches;
    jump.current = false;
    if (!changed) return;
    const settled = () =>
      sceneRef.current.makeRoom([...goal].filter(([id]) => id !== 'sky').map(([, r]) => r));
    cancelAnimationFrame(frame.current);
    const from = new Map(
      [...goal].map(([id, r]) => {
        const old = shown.current.get(id);
        const visible = id === 'sky' || nodes.current.get(id)?.dataset.open === 'true';
        return [id, old && visible ? old : r];
      }),
    );
    for (const id of goal.keys())
      if (nodes.current.get(id)) nodes.current.get(id).dataset.open = 'true';
    for (const [id, el] of nodes.current) if (!goal.has(id)) el.dataset.open = 'false';
    if (skip) {
      for (const [id, r] of goal) paint(id, r);
      settled();
      return;
    }
    const start = performance.now();
    const step = (now) => {
      // 第一帧的时间戳可能早于 start
      const k = ease(Math.min(1, Math.max(0, (now - start) / TIME)));
      for (const [id, to] of goal) {
        const at = from.get(id);
        const mix = (key) => at[key] + (to[key] - at[key]) * k;
        paint(id, k === 1 ? to : { x: mix('x'), y: mix('y'), w: mix('w'), h: mix('h') });
      }
      if (k < 1) frame.current = requestAnimationFrame(step);
      else settled();
    };
    step(start);
  });
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  // ---------- 拖窄缝 ----------
  const dragBar = (e, bar) => {
    if (e.button) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-active');
    const start = bar.row ? e.clientX : e.clientY;
    // 直接改树里节点的 size：一秒几十次，不值得每次复制一棵树
    const sky = panesInside(bar.a).includes('sky') || (bar.b && panesInside(bar.b).includes('sky'));
    const move = (ev) => {
      const delta = (bar.row ? ev.clientX : ev.clientY) - start;
      const [a, b] = bar.sizes;
      const d = Math.max(bar.mins[0] - a, Math.min(delta, b - bar.mins[1]));
      bar.a.size = a + d;
      if (bar.b) bar.b.size = b - d;
      jump.current = true;
      redraw();
    };
    if (bar.b && !sky) [bar.a.size, bar.b.size] = bar.sizes;
    const end = () => {
      el.classList.remove('is-active');
      el.removeEventListener('pointermove', move);
      onTree(structuredClone(tree));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', end, { once: true });
  };

  // ---------- 拖标题：放到别的窗格中间是对调，靠边是挪过去 ----------
  const dragPane = (e, id) => {
    onFocus(id);
    if (e.button || max || e.target.closest('button')) return;
    const box = root.current.getBoundingClientRect();
    const el = e.currentTarget;
    const start = { x: e.clientX, y: e.clientY };
    let state = null;
    const move = (ev) => {
      const [dx, dy] = [ev.clientX - start.x, ev.clientY - start.y];
      if (!state && Math.hypot(dx, dy) < 5) return;
      if (!state) el.setPointerCapture(ev.pointerId);
      const [x, y] = [ev.clientX - box.left, ev.clientY - box.top];
      const hit = [...layout.panes].find(
        ([other, r]) => other !== id && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h,
      );
      const zone = hit && zoneOf(hit[1], x, y);
      state = { id, dx, dy, over: hit?.[0], zone, rect: hit && zoneRect(hit[1], zone) };
      setDrag(state);
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      setDrag(null);
      if (!state?.over) return;
      onTree(
        state.zone === 'swap'
          ? swap(tree, id, state.over)
          : moveBeside(tree, id, state.over, state.zone),
      );
    };
    // 听整个窗口：拖得快时第一下就离开标题了
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
  };

  return (
    <div className={`desk ${drag ? 'is-dragging' : ''}`} ref={root}>
      <div className="scene" ref={art} onContextMenu={(e) => onMenu(e, 'sky')} />
      {Object.entries(panes)
        .filter(([id]) => id !== 'sky')
        .map(([id, pane]) => (
          <section
            key={id}
            ref={(el) => (el ? nodes.current.set(id, el) : nodes.current.delete(id)) && undefined}
            data-pane={id}
            aria-label={pane.title}
            className={`pane ${focus === id ? 'is-focus' : ''} ${drag?.id === id ? 'is-moving' : ''} ${pane.className ?? ''}`}
            style={{
              '--title': pane.color ?? 'var(--fg)',
              ...(pane.color && { '--plan': pane.color }),
              transform: drag?.id === id ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined,
            }}
            onPointerDown={() => onFocus(id)}
          >
            <header
              onPointerDown={(e) => dragPane(e, id)}
              onDoubleClick={(e) => !e.target.closest('button') && onMax(id)}
              onContextMenu={(e) => onMenu(e, id)}
            >
              <h2>{pane.title}</h2>
              {pane.note && <span className="note">{pane.note}</span>}
              <span className="tools">
                {pane.tools}
                <button
                  type="button"
                  data-tip="收起"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onHide(id)}
                >
                  <svg viewBox="0 0 10 10">
                    <path d="M1 5.5h8" />
                  </svg>
                </button>
                <button
                  type="button"
                  data-tip={max === id ? '还原' : '放到最大'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onMax(id)}
                >
                  <svg viewBox="0 0 10 10">
                    {max === id ? (
                      <path d="M1.5 3.5h5v5h-5zM3.5 3.5v-2h5v5h-2" />
                    ) : (
                      <path d="M1.5 1.5h7v7h-7z" />
                    )}
                  </svg>
                </button>
              </span>
            </header>
            <div className="pane-body">{pane.body}</div>
            {pane.foot && <footer>{pane.foot}</footer>}
          </section>
        ))}
      {layout.bars.map((bar, i) => (
        <div
          key={i}
          className={`bar ${bar.row ? 'is-row' : 'is-col'}`}
          style={{
            left: bar.rect.x - (bar.row ? 2 : 0),
            top: bar.rect.y - (bar.row ? 0 : 2),
            width: bar.rect.w + (bar.row ? 4 : 0),
            height: bar.rect.h + (bar.row ? 0 : 4),
          }}
          onPointerDown={(e) => dragBar(e, bar)}
        />
      ))}
      {drag?.rect && (
        <div
          className="drop"
          style={{ left: drag.rect.x, top: drag.rect.y, width: drag.rect.w, height: drag.rect.h }}
        />
      )}
    </div>
  );
}

const panesInside = (node) => (node.id ? [node.id] : node.kids.flatMap(panesInside));
