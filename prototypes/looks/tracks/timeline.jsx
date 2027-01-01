// 时间轴：把轨道画到画布上，接住鼠标——拖片段、拉边、补录、排先后、平移、缩放、右键
import { useEffect, useLayoutEffect, useRef } from 'react';
import { TODAY, addDays, fmt, store } from '../store.js';
import { Lanes } from './lanes.js';
import { C, fill, lengthText, text } from './paint.js';
import { Stack } from './stack.js';
import * as U from './ui.js';
import { set, single, ui, useUI } from './ui.js';
import { hideTip, showTip } from './parts.jsx';

/** 正在进行的拖动；Esc 会取消 */
let drag = null;
export function cancelDrag() {
  if (!drag) return false;
  drag = null;
  if (ui.engine.drag) ui.engine.drag = null;
  set({ draft: null });
  return true;
}

export function Timeline() {
  const version = useUI();
  const ref = useRef(null);
  const paint = useRef(() => {});

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let waiting = 0;
    const draw = () => {
      waiting = 0;
      const { clientWidth: w, clientHeight: h } = canvas;
      const dpr = devicePixelRatio;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      engine.draw(ctx);
      overlay(ctx, engine);
    };
    const redraw = () => (waiting ||= requestAnimationFrame(draw));
    const engine = new (single ? Stack : Lanes)(redraw);
    ui.engine = engine;
    paint.current = redraw;
    const watch = new ResizeObserver(() => {
      engine.resize(canvas.clientWidth, canvas.clientHeight);
      cancelAnimationFrame(waiting);
      draw();
    });
    watch.observe(canvas);
    const off = store.on((why) => {
      if (why === 'data' && ui.level === 'day' && ui.date === TODAY) engine.follow();
      redraw();
    });
    const wheel = (e) => {
      e.preventDefault();
      hideTip();
      const box = canvas.getBoundingClientRect();
      const [x, y] = [e.clientX - box.x, e.clientY - box.y];
      if (e.ctrlKey || e.altKey) engine.zoomAt(Math.exp(-e.deltaY * 0.0022), x, y);
      else engine.pan(e.shiftKey ? e.deltaY : e.deltaX, e.shiftKey ? 0 : e.deltaY);
      hover(e);
    };
    canvas.addEventListener('wheel', wheel, { passive: false });
    return () => {
      off();
      watch.disconnect();
      cancelAnimationFrame(waiting);
      canvas.removeEventListener('wheel', wheel);
    };
  }, []);
  useLayoutEffect(() => void paint.current(), [version]);

  const at = (e) => {
    const box = ref.current.getBoundingClientRect();
    return [e.clientX - box.x, e.clientY - box.y];
  };

  function hover(e) {
    const { engine } = ui;
    if (drag || !engine) return;
    const box = ref.current?.getBoundingClientRect() ?? { x: 0, y: 0 };
    const [x, y] = [e.clientX - box.x, e.clientY - box.y];
    const hit = engine.hit(x, y);
    engine.hover = hit;
    engine.mouse = { x, y };
    ref.current.style.cursor = cursorOf(hit);
    showTip(
      tipOf(hit),
      e.clientX,
      e.clientY,
      `${hit.kind}${hit.date ?? ''}${hit.id ?? hit.planId ?? ''}`,
    );
    paint.current();
  }

  const down = (e) => {
    hideTip();
    const { engine } = ui;
    const [x, y] = at(e);
    const hit = engine.hit(x, y);
    if (e.button === 2) return;
    ref.current.setPointerCapture(e.pointerId);
    engine.hover = null;
    if (e.button === 1 || hit.kind === 'ruler') drag = { mode: 'pan', x, y };
    else if (hit.kind === 'nav' || hit.kind === 'strip') {
      drag = { mode: hit.kind, part: hit.part, x, y };
      engine[`${hit.kind}Drag`](hit.part, x, 0);
      if (hit.part === 'out') drag.part = 'body';
    } else press(hit, x, y);
    ref.current.style.cursor =
      drag?.mode === 'pan' || drag?.mode === 'left' ? 'grabbing' : cursorOf(hit);
  };

  /** 按下某样东西：先选中，再看要不要拖 */
  function press(hit, x, y) {
    if (hit.kind === 'clip') {
      const s = hit.session;
      set({
        sel: { type: 'session', id: s.id, date: hit.date },
        ...(single ? {} : { date: hit.date }),
      });
      if (!s.open) drag = { mode: hit.edge ?? 'move', x, y, s, hold: true };
    } else if (hit.kind === 'left') {
      const now = U.dayNo(TODAY) * U.DAY + store.now().minute;
      const queue = U.queue();
      const i = queue.findIndex((q) => q.planId === hit.planId);
      const t = now + queue.slice(0, i).reduce((sum, q) => sum + q.left / 60, 0);
      if (queue.length > 1) drag = { mode: 'left', planId: hit.planId, x, y, t, hold: true };
    } else if (hit.kind === 'blank') drag = { mode: 'new', hit, x, y, hold: true };
    else if (hit.kind === 'play') U.toggle(hit.planId);
    else if (hit.kind === 'head') {
      if (hit.date) U.goDate(hit.date);
      else {
        store.select(hit.planId);
        if (ui.level === 'plan') set({ sel: { type: 'plan', id: hit.planId } });
      }
    } else if (hit.kind === 'day') {
      set({ date: hit.date, sel: { type: 'day' } });
    } else if (hit.kind === 'pending') U.goDate(hit.date);
    else if (hit.kind === 'stage') set({ sel: { type: 'stage', id: hit.id } });
  }

  const move = (e) => {
    if (!drag) return hover(e);
    const { engine } = ui;
    const [x, y] = at(e);
    const [dx, dy] = [x - drag.x, y - drag.y];
    if (drag.hold && Math.hypot(dx, dy) < 4) return;
    drag.hold = false;
    if (drag.mode === 'pan') {
      engine.dragBy(dx, dy);
      Object.assign(drag, { x, y });
    } else if (drag.mode === 'nav' || drag.mode === 'strip') {
      engine[`${drag.mode}Drag`](drag.part, x, dx);
      drag.x = x;
    } else if (drag.mode === 'left') {
      engine.reorder(drag.planId, drag.t + dx / engine.pxPerMinute);
    } else set({ draft: { ...draftFor(x, y, dx), alt: e.altKey } });
  };

  /** 拖到这里时片段该是什么样 */
  function draftFor(x, y, dx) {
    const { engine } = ui;
    const px = engine.pxPerMinute;
    const { s, hit, mode } = drag;
    if (mode === 'new') {
      const { date, planId, minute } = hit;
      const spot = U.gaps(date).find(([a, b]) => minute >= a && minute < b);
      if (!spot) return null;
      const keep = (m) => Math.min(spot[1], Math.max(spot[0], U.snap(m, spot, px)));
      const ends = [keep(minute), keep(minute + dx / px)].sort((a, b) => a - b);
      return { date, planId, from: ends[0], to: ends[1] };
    }
    const same = { id: s.id, date: s.date, planId: s.planId };
    const others = U.gaps(s.date, s.id).flat();
    if (mode === 'l')
      return { ...same, ...U.trim(s, 'from', U.snap(s.from + dx / px, others, px)) };
    if (mode === 'r') return { ...same, ...U.trim(s, 'to', U.snap(s.to + dx / px, others, px)) };
    // 整段挪动：左右换时间，上下换到别的日子（单计划）或别的计划（多计划）
    let date = s.date;
    let planId = s.planId;
    let from = s.from + dx / px;
    if (single) date = engine.dateAt(x, y) ?? date;
    else {
      planId = engine.rowAt(y)?.plan.id ?? planId;
      date = addDays(s.date, Math.floor((from + (s.to - s.from) / 2) / U.DAY));
      from -= U.dayNo(date) * U.DAY - U.dayNo(s.date) * U.DAY;
    }
    const edges = U.gaps(date, s.id).flat();
    const snapped = U.snap(from, [...edges, ...edges.map((m) => m - (s.to - s.from))], px);
    const spot = U.fit(s, date, snapped);
    return spot ? { ...same, date, planId, ...spot } : ui.draft;
  }

  const up = () => {
    const done = drag;
    drag = null;
    if (!done) return;
    const { draft, engine } = ui;
    if (done.mode === 'left') engine.drop?.();
    else if (done.mode === 'new' && done.hold) {
      if (single) U.goDate(done.hit.date);
      else set({ sel: { type: 'day' }, date: done.hit.date });
    } else if (draft) {
      ui.draft = null;
      if (done.mode === 'new') {
        if (draft.to - draft.from >= 1) U.addManual(draft.date, draft.planId, draft.from, draft.to);
        else set({});
      } else {
        const { s } = done;
        const changed = ['date', 'planId', 'from', 'to'].some((k) => draft[k] !== s[k]);
        const { date, planId, from, to } = draft;
        if (changed) U.editSession(s, { date, planId, from, to });
        else set({});
        if (single && date !== ui.date) {
          set({ date });
          engine.show(date);
        }
      }
    }
    if (ref.current) ref.current.style.cursor = '';
  };

  const doubleClick = (e) => {
    const hit = ui.engine.hit(...at(e));
    if (hit.kind === 'day') U.go('day', { date: hit.date });
    if (hit.kind === 'head' && hit.planId) U.start(hit.planId);
    if (hit.kind === 'left') U.start(hit.planId);
    if (hit.kind === 'none' && hit.date) U.go('month', { date: hit.date });
  };

  const menu = (e) => {
    e.preventDefault();
    hideTip();
    const hit = ui.engine.hit(...at(e));
    if (hit.kind === 'clip') {
      press(hit, 0, 0);
      drag = null;
    }
    if (hit.kind === 'day' || (hit.kind === 'blank' && single))
      set({ date: hit.date, sel: { type: 'day' } });
    const items = menuOf(hit);
    if (items.length) U.openMenu(e.clientX, e.clientY, items);
  };

  return (
    <canvas
      ref={ref}
      className="tracks"
      tabIndex={-1}
      aria-label="时间轴"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancelDrag}
      onPointerLeave={() => {
        hideTip();
        if (!drag && ui.engine) {
          ui.engine.hover = null;
          ui.engine.mouse = null;
          paint.current();
        }
      }}
      onDoubleClick={doubleClick}
      onContextMenu={menu}
      onAuxClick={(e) => e.preventDefault()}
    />
  );
}

/** 画在最上面的：鼠标所在的时刻，拖动时片段的起止 */
function overlay(ctx, engine) {
  const top = engine.top ?? 52;
  const { draft } = ui;
  if (draft) {
    const r = engine.boxOf(draft);
    const label = `${fmt.time(draft.from)}–${fmt.time(draft.to)}   ${lengthText(draft.to - draft.from)}`;
    ctx.font = '600 12px Bahnschrift, "HarmonyOS Sans SC"';
    const w = Math.ceil(ctx.measureText(label).width) + 16;
    const x = Math.min(engine.w - w - 4, Math.max(engine.head + 4, r.x + r.w / 2 - w / 2));
    const y = r.y - 26 < top ? top - 23 : r.y - 26; // 第一行的写到时间尺上，不盖住下一行
    for (const edge of [r.x, r.x + r.w])
      fill(ctx, C.ink, Math.round(edge), top, 1, Math.max(0, r.y - top));
    fill(ctx, C.ink, x, y, w, 21);
    text(ctx, label, x + 8, y + 15, { weight: 600, color: '#fff' });
    return;
  }
  const { hover: hit, mouse } = engine;
  if (!mouse || !['blank', 'clip', 'left'].includes(hit?.kind) || mouse.x < engine.head) return;
  const time = engine.timeAt(mouse.x, mouse.y);
  fill(ctx, 'rgb(13 14 14 / 0.4)', Math.round(mouse.x), top, 1, (engine.bottom ?? engine.h) - top);
  fill(ctx, C.ink, Math.round(mouse.x) - 20, top - 18, 40, 16);
  text(ctx, fmt.time(time.minute), mouse.x, top - 6, {
    size: 11.5,
    color: '#fff',
    align: 'center',
  });
}

function cursorOf(hit) {
  if (hit.kind === 'clip') return hit.edge && !hit.session.open ? 'ew-resize' : 'default';
  if (hit.kind === 'nav' && 'lr'.includes(hit.part)) return 'ew-resize';
  if (hit.kind === 'left' && !single) return 'grab';
  if (hit.kind === 'blank' && U.gaps(hit.date).some(([a, b]) => hit.minute >= a && hit.minute < b))
    return 'crosshair';
  return 'default';
}

function tipOf(hit) {
  if (hit.kind === 'play') return hit.running ? '暂停' : '开始';
  if (hit.kind === 'clip') {
    const s = hit.session;
    const kind = s.open ? '正在计时' : U.sourceOf(s) === 'manual' ? '补录' : '计时';
    return [
      `${s.plan.name} · ${kind}`,
      `${fmt.time(s.from)}–${fmt.time(s.to)}，${lengthText(s.to - s.from)}`,
      s.note,
    ]
      .filter(Boolean)
      .join('\n');
  }
  if (hit.kind === 'left')
    return `${store.plan(hit.planId).name}\n今天还差 ${lengthText(hit.minutes)}`;
  if (hit.kind === 'day') {
    const d = store.day(hit.date);
    const rows = d.entries
      .filter((e) => e.target || e.studied)
      .map(
        (e) =>
          `${single ? '' : `${e.plan.name}  `}${hit.date > TODAY ? '目标' : '已学'} ${fmt.hm(hit.date > TODAY ? e.target : e.studied / 60)}${hit.date > TODAY || !e.target ? '' : ` / ${fmt.hm(e.target)}`}`,
      );
    return [
      `${fmt.date(hit.date)} ${fmt.weekday(hit.date)}`,
      ...(rows.length ? rows : ['休息日']),
    ].join('\n');
  }
  return null;
}

function menuOf(hit) {
  const day = (date) => ({ label: `打开${fmt.dayName(date)}`, run: () => U.go('day', { date }) });
  if (hit.kind === 'clip') {
    const s = hit.session;
    return [
      { label: s.open ? '暂停' : `接着学 ${s.plan.name}`, run: () => U.toggle(s.planId) },
      { label: '写备注', run: () => set({ focusNote: s.id }), disabled: s.open },
      null,
      { label: '删除记录', key: 'Delete', run: () => U.removeSession(s), disabled: s.open },
    ];
  }
  if (hit.kind === 'blank') {
    const free = U.gaps(hit.date).some(([a, b]) => hit.minute >= a && hit.minute < b);
    return [
      {
        label: `在 ${fmt.time(U.snap(hit.minute, [], 1))} 补录 30 分钟`,
        disabled: !free,
        run: () => U.addNear(hit.date, hit.planId, hit.minute),
      },
      null,
      { label: '在月历里看', run: () => U.go('month', { date: hit.date }) },
    ];
  }
  if (hit.kind === 'left')
    return [
      { label: '开始', run: () => U.start(hit.planId) },
      {
        label: '排到最前',
        run: () => set({ order: [hit.planId, ...ui.order.filter((id) => id !== hit.planId)] }),
      },
    ];
  if (hit.kind === 'head' && hit.planId)
    return [
      { label: '开始', run: () => U.start(hit.planId) },
      { label: '看整个计划', run: () => U.go('plan', { planId: hit.planId }) },
      null,
      { label: '编辑计划', run: () => set({ sel: { type: 'form', id: hit.planId } }) },
    ];
  if (hit.kind === 'head')
    return [day(hit.date), { label: '在月历里看', run: () => U.go('month', { date: hit.date }) }];
  if (hit.kind === 'day')
    return [
      day(hit.date),
      {
        label: '补录 30 分钟',
        disabled: hit.date > TODAY,
        run: () => U.addNear(hit.date, hit.planId, 1200),
      },
    ];
  if (hit.kind === 'stage')
    return [
      { label: '编辑计划', run: () => set({ sel: { type: 'form', id: store.plans()[0].id } }) },
    ];
  return [];
}
