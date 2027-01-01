// 窗口外壳：标题栏（里面是缩放尺）、上面三块（监看、待办、属性）、下面的时间轴，之间能拖动
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TODAY, addDays, fmt, store } from '../store.js';
import { Inspector } from './inspector.jsx';
import { Monitor } from './monitor.jsx';
import { Icon, Menu, Splitter, hideTip, tip } from './parts.jsx';
import { Timeline, cancelDrag } from './timeline.jsx';
import { Todos } from './todos.jsx';
import * as U from './ui.js';
import { set, single, ui, useUI } from './ui.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

const COLS = { todos: 0.235, inspector: 0.285 };
const TOP = 0.385;
function App() {
  const [size, setSize] = useState({ w: innerWidth, h: innerHeight });
  // 上半部分多高；待办和属性各占多宽（按窗口宽度的比例，窗口变了跟着变）
  const [top, setTop] = useState(TOP);
  const [cols, setCols] = useState(COLS);
  const [focused, setFocused] = useState(true);
  useEffect(() => {
    const on = () => setFocused(true);
    const off = () => setFocused(false);
    const resize = () => setSize({ w: innerWidth, h: innerHeight });
    addEventListener('focus', on);
    addEventListener('blur', off);
    addEventListener('resize', resize);
    addEventListener('keydown', keys);
    return () => {
      removeEventListener('focus', on);
      removeEventListener('blur', off);
      removeEventListener('resize', resize);
      removeEventListener('keydown', keys);
    };
  }, []);

  const body = size.h - 36;
  const height = clamp(Math.round(body * top), 212, body - 250);
  const [todos, inspector] = [
    Math.max(190, size.w * cols.todos),
    Math.max(240, size.w * cols.inspector),
  ];
  const room = size.w - 360;
  return (
    <div className={focused ? 'window' : 'window away'} onContextMenu={(e) => e.preventDefault()}>
      <TitleBar />
      <div
        className="top"
        style={{
          height,
          gridTemplateColumns: `minmax(0,1fr) 5px ${Math.round(todos)}px 5px ${Math.round(inspector)}px`,
        }}
      >
        <Monitor />
        <Splitter
          vertical
          invert
          value={todos}
          min={190}
          max={room - inspector}
          onReset={() => setCols(COLS)}
          onChange={(v) => setCols({ ...cols, todos: v / size.w })}
        />
        <Todos />
        <Splitter
          vertical
          invert
          value={inspector}
          min={240}
          max={todos + inspector - 190}
          onReset={() => setCols(COLS)}
          onChange={(v) =>
            setCols({ inspector: v / size.w, todos: (todos + inspector - v) / size.w })
          }
        />
        <Inspector />
      </div>
      <Splitter
        value={height}
        min={212}
        max={body - 250}
        onReset={() => setTop(TOP)}
        onChange={(v) => setTop(v / body)}
      />
      <TimelineBar />
      <Timeline />
      <Menu />
      <div id="tip" role="tooltip" />
    </div>
  );
}

// ---------- 标题栏 ----------
function TitleBar() {
  return (
    <header className="titlebar">
      <span className="brand">Learnis</span>
      <ZoomScale />
      <span className="drag" />
      <button className="tool" onClick={U.later} {...tip('设置')}>
        <Icon d="M2 4.5h7M12 4.5h2M2 11.5h2M7 11.5h7M9 2.5v4h3v-4zM4 9.5v4h3v-4z" />
      </button>
      <div className="sys">
        <button aria-label="最小化">
          <Icon d="M3 8.5h10" />
        </button>
        <button aria-label="最大化">
          <Icon d="M3.5 3.5h9v9h-9z" />
        </button>
        <button aria-label="关闭" className="close">
          <Icon d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
        </button>
      </div>
    </header>
  );
}

/** 缩放尺：今天、月历、计划是同一把尺上的三个停靠点，点名字过去，拖游标是连续缩放 */
const STOPS = [
  ['day', 0.24],
  ['month', 0.58],
  ['plan', 0.92],
];
function ZoomScale() {
  useUI();
  const root = useRef(null);
  const drag = useRef(false);
  useEffect(() => {
    ui.onZoom = () => root.current?.style.setProperty('--at', ui.zoom);
    ui.onZoom();
  }, []);
  const move = (e) => {
    const box = root.current.getBoundingClientRect();
    ui.engine.setZoom(clamp((e.clientX - box.x) / box.width, 0, 1));
  };
  const names = { day: fmt.dayName(ui.date), month: '月历', plan: '计划' };
  return (
    <nav className="scale" ref={root} aria-label="看多远">
      {STOPS.map(([level, at]) => (
        <button
          key={level}
          data-page={level}
          aria-current={ui.level === level ? 'page' : undefined}
          style={{ left: `${at * 100}%` }}
          onClick={() => U.go(level)}
        >
          {names[level]}
        </button>
      ))}
      <div
        className="ticks"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = true;
          move(e);
        }}
        onPointerMove={(e) => drag.current && move(e)}
        onPointerUp={() => {
          drag.current = false;
          ui.engine.zoomEnd();
        }}
      >
        <i />
      </div>
    </nav>
  );
}

// ---------- 时间轴上面的一条 ----------
function TimelineBar() {
  useUI();
  const { level, said } = ui;
  const [y, m] = ui.month.split('-').map(Number);
  const title =
    level === 'day'
      ? `${fmt.date(ui.date)} ${fmt.weekday(ui.date)}`
      : level === 'month'
        ? `${y}年${m}月`
        : single
          ? '整个计划'
          : '各个计划';
  const away =
    level === 'day'
      ? ui.date !== TODAY || ui.lost
      : level === 'month' && ui.month !== TODAY.slice(0, 7);
  useEffect(() => {
    if (!said) return;
    const id = setTimeout(() => set({ said: null }), 6000);
    return () => clearTimeout(id);
  }, [said]);
  const month = level === 'month' ? store.month(y, m) : null;
  return (
    <div className="bar">
      <div className="where">
        <h1>{title}</h1>
        {away && (
          <button
            className="button small"
            onClick={() => (level === 'day' ? U.goDate(TODAY) : U.go('month', { date: TODAY }))}
          >
            {level === 'day' ? '回到今天' : '回到本月'}
          </button>
        )}
        {level !== 'plan' && (
          <>
            <button
              className="tool"
              onClick={() => U.goStep(-1)}
              {...tip(level === 'day' ? '前一天' : '上个月')}
            >
              <Icon d="M10 3L5 8l5 5" />
            </button>
            <button
              className="tool"
              onClick={() => U.goStep(1)}
              {...tip(level === 'day' ? '后一天' : '下个月')}
            >
              <Icon d="M6 3l5 5-5 5" />
            </button>
          </>
        )}
      </div>
      <p className="said" role="status">
        {said && (
          <>
            {said.text}
            {said.undo && (
              <button className="link" onClick={U.undo}>
                撤销
              </button>
            )}
          </>
        )}
      </p>
      {month && (
        <p>
          {single && (
            <>
              已学 <b>{fmt.hours(month.studied / 60)}</b> / {fmt.hours(month.target)} 小时，
            </>
          )}
          达标 {month.days.filter((d) => ['done', 'overtime'].includes(d.status)).length} 天
        </p>
      )}
      {level === 'day' && ui.date <= TODAY && (
        <button
          className="button small"
          onClick={() =>
            U.addNear(ui.date, store.timer().planId, ui.date === TODAY ? store.now().minute : 1200)
          }
        >
          补录
        </button>
      )}
      {level === 'plan' && (
        <button className="button small" onClick={() => set({ sel: { type: 'form', id: null } })}>
          新建计划
        </button>
      )}
    </div>
  );
}

// ---------- 键盘 ----------
function keys(e) {
  const el = document.activeElement;
  const typing = el?.matches('input:not([type=checkbox]), select, textarea');
  if (e.ctrlKey && '123'.includes(e.key)) {
    e.preventDefault();
    return U.go(['day', 'month', 'plan'][e.key - 1]);
  }
  if (e.key === 'Escape') {
    hideTip();
    if (ui.menu) return set({ menu: null });
    if (cancelDrag()) return;
    if (typing) return el.blur();
    return set({ sel: { type: 'day' } });
  }
  if (typing || ui.menu) return;
  if (e.ctrlKey && e.key.toLowerCase() === 'z') return U.undo();
  if (e.ctrlKey || e.altKey) return;

  const { sel, level } = ui;
  const act = {
    ' ': () => U.toggle(),
    Delete() {
      const s = sel.type === 'session' && U.findSession(sel);
      if (s && !s.open) U.removeSession(s);
      if (sel.type === 'todo') store.removeTodo(sel.id);
    },
    F2: () => sel.type === 'todo' && set({ sel: { ...sel, edit: true } }),
    Enter: () => level === 'month' && U.go('day'),
    ArrowLeft: () => (level === 'month' ? U.goDate(addDays(ui.date, -1)) : walk(-1)),
    ArrowRight: () => (level === 'month' ? U.goDate(addDays(ui.date, 1)) : walk(1)),
    ArrowUp: () => climb(-1),
    ArrowDown: () => climb(1),
    PageUp: () => level !== 'plan' && U.goStep(-1),
    PageDown: () => level !== 'plan' && U.goStep(1),
    '=': () => zoomBy(1.4),
    '+': () => zoomBy(1.4),
    '-': () => zoomBy(1 / 1.4),
  }[e.key];
  if (!act) return;
  // 用 Tab 走到的按钮，空格和回车还是按那个按钮
  if (
    (e.key === ' ' || e.key === 'Enter') &&
    el?.matches('button:focus-visible, input:focus-visible')
  )
    return;
  e.preventDefault();
  act();
}
/** 左右：选这一天的上一段、下一段记录 */
function walk(step) {
  if (ui.level !== 'day') return;
  const list = store.day(ui.date).sessions;
  if (!list.length) return;
  const i = list.findIndex((s) => s.id === ui.sel.id);
  const next = i < 0 ? (step > 0 ? 0 : list.length - 1) : clamp(i + step, 0, list.length - 1);
  set({ sel: { type: 'session', id: list[next].id, date: ui.date } });
}
/** 上下：单计划换一天（月历里换一周、计划里换阶段），多计划换一个计划 */
function climb(step) {
  if (single && ui.level === 'day') return U.goDate(addDays(ui.date, step));
  if (single && ui.level === 'month') return U.goDate(addDays(ui.date, step * 7));
  const plans = store.plans();
  if (single) {
    const { stages } = plans[0];
    const i = stages.findIndex((s) => s.id === ui.sel.id);
    return set({ sel: { type: 'stage', id: stages[clamp(i + step, 0, stages.length - 1)].id } });
  }
  const i = plans.findIndex((p) => p.id === store.timer().planId);
  const { id } = plans[clamp(i + step, 0, plans.length - 1)];
  store.select(id);
  if (ui.level === 'plan') set({ sel: { type: 'plan', id } });
}
function zoomBy(factor) {
  const { engine } = ui;
  engine.zoomAt(factor, engine.head + engine.laneW / 2, engine.h * 0.6);
}

createRoot(document.getElementById('root')).render(<App />);
