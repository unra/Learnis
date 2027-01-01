// 蜂巢：一格是一个学习日，一个计划是一片领地。窗口、切页、键盘和右键菜单在这里，三页各自的内容在别的文件。
import { Minus, Plus, Scan, Settings2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addDays, fmt, store } from '../store.js';
import {
  AddRecord,
  Adjustments,
  DayHead,
  Pending,
  Records,
  Roster,
  Section,
  Todos,
} from './day.jsx';
import { MapView } from './map.jsx';
import { MonthDock, MonthView } from './month.jsx';
import { EditPlan, ExtendStage, FinishStage, PlanDock, PlansDock } from './plans.jsx';
import { stageLines } from './stages.jsx';
import { MiniTimer } from './timer.jsx';
import { Btn, Desk, IconBtn, Menu, Tips, useData } from './ui.jsx';
import { shortDate, survey } from './world.js';

const many = store.mode === 'multi';
const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plans', '计划'],
];

/** 单计划的今天页：这个计划现在走到哪 */
function Standing({ world }) {
  const { plan, finish, pace } = world.islands[0];
  const now = plan.current;
  return (
    <Section title={now && plan.staged ? now.name : plan.name}>
      {now && plan.staged && (
        <div className="standing">
          <p className="figure">
            <b>{fmt.hours(now.studied / 60)}</b> / {fmt.hours(now.estimate)} 小时
          </p>
          {stageLines(plan, now).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
      <p className="whole">
        整个计划 {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时
        {finish && `，${shortDate(finish)}做完，${pace.text}`}
      </p>
    </Section>
  );
}

function TodayDock({ date, world }) {
  return (
    <>
      <DayHead date={date} />
      <div className="scroll">
        {many && <Roster date={date} />}
        <Pending date={date} />
        <Todos date={date} />
        <Records date={date} />
        <Adjustments date={date} />
        {!many && <Standing world={world} />}
      </div>
    </>
  );
}

const HOURS = ['0', '½', '1', '1½', '2', '2½', '3'];
function Legend({ page }) {
  if (page === 'month')
    return (
      <div className="legend">
        {many ? '一圈是一天，每个计划占固定的一段' : '一圈是一天的目标'}，最深的是额外学习
      </div>
    );
  return (
    <div className="legend">
      一格一天
      {HOURS.map((h, i) => (
        <span key={h}>
          <i className={`l${i}`} />
          {h}
        </span>
      ))}
      小时
    </div>
  );
}

function Zoom({ desk }) {
  return (
    <div className="zoom">
      <IconBtn label="缩小" onClick={() => desk.zoom.current(1 / 1.25)}>
        <Minus size={13} />
      </IconBtn>
      <IconBtn label="放大" onClick={() => desk.zoom.current(1.25)}>
        <Plus size={13} />
      </IconBtn>
      <IconBtn label="复原" onClick={() => desk.home.current()}>
        <Scan size={13} />
      </IconBtn>
    </div>
  );
}

function App() {
  const version = useData();
  const [page, setPage] = useState('today');
  const [date, setDay] = useState(store.today);
  const [month, setMonth] = useState(store.today.slice(0, 7));
  const [focus, setFocus] = useState(null);
  const [zone, setZone] = useState(null); // 计划页点亮的阶段或月份
  const [show, setShow] = useState('left');
  const [layer, setLayer] = useState(null); // 开着的菜单或浮层
  const [note, setNote] = useState('');
  const [said, setSaid] = useState(null); // 做完一件事说一句，能撤销的带按钮
  const [dock, setDock] = useState(300);
  const [blurred, setBlurred] = useState(false);
  const refs = {
    chart: useRef(null),
    weeks: useRef(null),
    origin: useRef(null),
    home: useRef(() => {}),
    zoom: useRef(() => {}),
    clearPick: useRef(() => false),
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const world = useMemo(survey, [version]);
  const close = () => setLayer(null);

  const desk = {
    ...refs,
    page,
    date,
    month,
    focus,
    show,
    setShow,
    setFocus,
    zone,
    setZone,
    note(text, urgent) {
      setNote(text);
      if (urgent) setSaid(null);
    },
    setMonth, // 翻月不动选中的那天
    setDate(next, planId) {
      setDay(next);
      setMonth(next.slice(0, 7));
      if (planId && planId !== store.timer().planId) store.select(planId);
    },
    go(next, day, planId) {
      close();
      // 去月历时记下每一格现在在哪，让它们从地图上飞过去
      const chart = refs.chart.current;
      if (next === 'month' && page !== 'month' && chart)
        refs.origin.current = world.cells
          .filter((c) => c.date <= store.today)
          .map((c) => ({ ...c, x: chart.px(c.x), y: chart.py(c.y), size: chart.view.s }));
      setNote('');
      setPage(next);
      if (day) desk.setDate(day, planId);
    },
    say(text, undo) {
      const id = Symbol('said');
      setSaid({ id, text, undo });
      setTimeout(() => setSaid((s) => (s?.id === id ? null : s)), 6000);
    },
    toggle(planId) {
      const t = store.timer();
      if (t.running && t.planId === planId) store.pause();
      else store.start(planId);
    },
    openMenu(e, items) {
      e.preventDefault();
      e.stopPropagation();
      setLayer(<Menu at={{ x: e.clientX, y: e.clientY }} items={items} close={close} />);
    },
    record(day, at) {
      setLayer(<AddRecord date={day} at={at} close={close} />);
    },
    edit: (plan, e) => setLayer(<EditPlan plan={plan} at={under(e)} close={close} />),
    finish: (plan, e) => setLayer(<FinishStage plan={plan} at={under(e)} close={close} />),
    extend: (plan, e) => setLayer(<ExtendStage plan={plan} at={under(e)} close={close} />),
    planMenu(e, planId) {
      const plan = store.plan(planId);
      const t = store.timer();
      const on = t.running && t.planId === planId;
      const at = { x: e.clientX, y: e.clientY };
      desk.openMenu(e, [
        { label: on ? '暂停' : '开始', run: () => desk.toggle(planId) },
        null,
        { label: '查看计划', run: () => (store.select(planId), desk.go('plans')) },
        {
          label: '编辑计划',
          run: () => setLayer(<EditPlan plan={plan} at={at} close={close} />),
        },
      ]);
    },
    cellMenu(e, cell) {
      const at = { x: e.clientX, y: e.clientY };
      const today = cell.date === store.today;
      const pending = store
        .pending()
        .filter((p) => p.date === cell.date && (!cell.planId || p.planId === cell.planId));
      const t = store.timer();
      const id = cell.planId ?? t.planId;
      const on = t.running && t.planId === id;
      desk.setDate(cell.date, cell.planId);
      desk.openMenu(e, [
        ...(today
          ? [{ label: on ? '暂停' : '开始', hint: '空格', run: () => desk.toggle(id) }]
          : []),
        {
          label: '打开这天',
          off: page === 'today',
          run: () => desk.go('today', cell.date, cell.planId),
        },
        { label: '补录', off: cell.date > store.today, run: () => desk.record(cell.date, at) },
        ...pending.flatMap((p) => [
          null,
          {
            label: many ? `均分 ${p.planName}` : '均分',
            hint: `差 ${p.minutes} 分钟`,
            run: () => store.arrange(p.id, 'spread'),
          },
          {
            label: many ? `顺延 ${p.planName}` : '顺延',
            hint: '到下一个学习日',
            run: () => store.arrange(p.id, 'nextDay'),
          },
        ]),
        ...(many && cell.planId
          ? [null, { label: '查看计划', run: () => (store.select(cell.planId), desk.go('plans')) }]
          : []),
      ]);
    },
  };

  // ---------- 键盘 ----------
  const keys = (e) => {
    if (e.key === 'Escape') {
      if (layer) return close();
      if (refs.clearPick.current()) return;
      return focus && setFocus(null);
    }
    const el = e.target instanceof Element ? e.target : document.body;
    if (e.ctrlKey && '123'.includes(e.key)) {
      e.preventDefault();
      return desk.go(PAGES[e.key - 1][0]);
    }
    if (layer || el.closest('input, select, textarea') || e.ctrlKey || e.altKey) return;
    if (e.key === ' ' && !el.closest('button')) {
      e.preventDefault();
      return store.toggle();
    }
    if (e.key === '+' || e.key === '=') return refs.zoom.current(1.25);
    if (e.key === '-') return refs.zoom.current(1 / 1.25);
    if (e.key === 'Home') return desk.setDate(store.today);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!step || el.closest('.menu')) return;
    e.preventDefault();
    if (page === 'month' || Math.abs(step) === 1) {
      if (page === 'month') return desk.setDate(addDays(date, step));
      // 地图上左右是这块地的前一天、后一天
      const list = world.islands.find((i) => i.plan.id === store.timer().planId).cells;
      const next = step < 0 ? list.findLast((c) => c.date < date) : list.find((c) => c.date > date);
      return next && desk.setDate(next.date);
    }
    // 上下是紧挨着的上一行、下一行
    const here = world.cells.find((c) => c.date === date && c.planId === store.timer().planId);
    const near =
      here &&
      world.cells
        .filter((c) => c.planId === here.planId && c.r === here.r + Math.sign(step))
        .sort((a, b) => Math.abs(a.x - here.x - 0.1) - Math.abs(b.x - here.x - 0.1))[0];
    if (near && Math.abs(near.x - here.x) < 2) desk.setDate(near.date);
  };
  const keysRef = useRef(keys);
  useEffect(() => {
    keysRef.current = keys;
  });
  useEffect(() => {
    const down = (e) => keysRef.current(e);
    const blur = () => setBlurred(true);
    const back = () => setBlurred(false);
    addEventListener('keydown', down);
    addEventListener('blur', blur);
    addEventListener('focus', back);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('blur', blur);
      removeEventListener('focus', back);
    };
  }, []);

  const drag = (e) => {
    const [x, from] = [e.clientX, dock];
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const move = (m) => setDock(Math.max(260, Math.min(420, from + x - m.clientX)));
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', () => el.removeEventListener('pointermove', move), {
      once: true,
    });
  };

  return (
    <Desk.Provider value={desk}>
      <div className={`window ${blurred ? 'blurred' : ''}`} style={{ '--dock': `${dock}px` }}>
        <header className="title" data-tauri-drag-region="">
          <b>Learnis</b>
          <nav aria-label="页面">
            {PAGES.map(([id, name], i) => (
              <button
                key={id}
                type="button"
                aria-current={page === id ? 'page' : undefined}
                data-tip={`Ctrl+${i + 1}`}
                onClick={() => desk.go(id)}
              >
                {name}
              </button>
            ))}
          </nav>
          {page !== 'today' && <MiniTimer />}
          <div className="system">
            <IconBtn label="设置" onClick={() => desk.say('原型里没做设置')}>
              <Settings2 size={15} />
            </IconBtn>
            <button type="button" aria-label="最小化">
              <svg viewBox="0 0 10 10">
                <path d="M0 5.5H10" />
              </svg>
            </button>
            <button type="button" aria-label="最大化">
              <svg viewBox="0 0 10 10">
                <path d="M.5 .5H9.5V9.5H.5Z" />
              </svg>
            </button>
            <button type="button" aria-label="关闭" className="shut">
              <svg viewBox="0 0 10 10">
                <path d="M0 0L10 10M10 0L0 10" />
              </svg>
            </button>
          </div>
        </header>
        <main>
          {page === 'month' ? (
            <MonthView version={version} />
          ) : (
            <MapView page={page} world={world} />
          )}
        </main>
        <div
          className="splitter"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整右栏宽度"
          onPointerDown={drag}
          onDoubleClick={() => setDock(300)}
        />
        <aside key={page}>
          {page === 'today' && <TodayDock date={date} world={world} />}
          {page === 'month' && <MonthDock />}
          {page === 'plans' && (many ? <PlansDock world={world} /> : <PlanDock world={world} />)}
        </aside>
        <footer className="status">
          <Legend page={page} />
          <output>
            {said ? (
              <>
                {said.text}
                {said.undo && (
                  <Btn
                    small
                    onClick={() => {
                      said.undo();
                      setSaid(null);
                    }}
                  >
                    撤销
                  </Btn>
                )}
              </>
            ) : (
              note
            )}
          </output>
          {page !== 'month' && <Zoom desk={desk} />}
        </footer>
        {layer}
        <Tips />
      </div>
    </Desk.Provider>
  );
}

/** 浮层挂在按钮下面 */
const under = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom + 4, top: box.top, right: box.right };
};

createRoot(document.getElementById('root')).render(<App />);
