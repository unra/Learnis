// 平铺：标题栏、桌面（画和窗格）、任务栏。页面状态、布局和键盘都在这里。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addDays, fmt, store } from '../store.js';
import { Desk } from './desk.jsx';
import { reading } from './dial.jsx';
import { Journey } from './journey.jsx';
import { neighbour, swap } from './layout.js';
import { AddRecord, Adjust, allAdjustments, PlanSlot, Records, Timer, Todos } from './today.jsx';
import { monthPanes } from './month.jsx';
import { planPanes } from './plan.jsx';
import {
  colorOf,
  Floating,
  LOOKS,
  stepMenu,
  Tooltip,
  UiContext,
  useData,
  useFloating,
  useTick,
} from './ui.jsx';

const single = store.mode === 'single';
const planPane = (id) => `plan${id}`;
const { today } = store;

/** 默认布局。单计划：画最大，右下一长条讲这个计划；多计划：左边一列计划，正在学的在最上面 */
function firstTrees() {
  const current = store.timer().planId;
  const order = store
    .day(today)
    .entries.map((e) => ({ id: e.planId, rank: e.planId === current ? 0 : e.target ? 1 : 2 }))
    .sort((a, b) => a.rank - b.rank);
  return {
    today: single
      ? {
          dir: 'row',
          kids: [
            { dir: 'col', size: 348, kids: [{ id: 'timer' }, { id: 'todos' }, { id: 'records' }] },
            { dir: 'col', kids: [{ id: 'sky' }, { id: 'journey' }] },
          ],
        }
      : {
          dir: 'row',
          kids: [
            { dir: 'col', size: 348, kids: order.map(({ id }) => ({ id: planPane(id) })) },
            {
              dir: 'col',
              kids: [
                { id: 'sky' },
                {
                  dir: 'row',
                  size: 232,
                  kids: [
                    { id: 'records', size: 300 },
                    { id: 'todos', size: 240 },
                    { id: 'adjust', size: 290 },
                  ],
                },
              ],
            },
          ],
        },
    month: {
      dir: 'row',
      kids: [
        { id: 'calendar', grow: 1 },
        {
          dir: 'col',
          size: 366,
          grow: 0,
          kids: [{ id: 'sky' }, { id: 'thatday' }, { id: 'total' }],
        },
      ],
    },
    plan: single
      ? {
          dir: 'col',
          kids: [
            {
              dir: 'row',
              kids: [
                { id: 'sky' },
                { dir: 'col', size: 330, kids: [{ id: 'about' }, { id: 'form' }] },
              ],
            },
            {
              dir: 'row',
              size: 236,
              kids: store.plans()[0].stages.map((s) => ({ id: `stage${s.id}` })),
            },
          ],
        }
      : {
          dir: 'col',
          kids: [
            {
              dir: 'row',
              kids: [
                { id: 'sky' },
                { dir: 'col', size: 366, kids: [{ id: 'about' }, { id: 'form' }] },
              ],
            },
            { id: 'plans' },
          ],
        },
  };
}

/** 收拢时只留计时和（单计划的）进度，画露出来；铺开时都打开 */
const QUIET = { records: true, todos: true, adjust: true };

function App() {
  useData();
  const [page, setPage] = useState('today');
  const [date, setDate] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [picked, setPicked] = useState(today); // 月历上选中的那天
  const [plan, setPlan] = useState(store.timer().planId); // 计划页上选中的计划
  const [trees, setTrees] = useState(firstTrees);
  const [quiet, setQuiet] = useState(() => store.timer().running);
  const [hidden, setHidden] = useState({ open: {}, quiet: QUIET, other: {} });
  const [form, setForm] = useState(null); // 计划页开着的表单：计划编号或 'new'
  const [max, setMax] = useState(null);
  const [focus, setFocus] = useState(null);
  const [readMode, setReadMode] = useState('left');
  const [say, setSay] = useState('');
  const scene = useRef(null);
  const rects = useRef(new Map());
  const floating = useFloating();

  // ---------- 计时：开始时窗格收拢，停下来再铺开 ----------
  const settle = (nowQuiet) => {
    setMax(null);
    setQuiet(nowQuiet);
    scene.current?.gust();
  };
  const start = (planId) => {
    store.start(planId);
    settle(true);
  };
  const pause = () => {
    const other = store.timer().otherRunning;
    if (other) store.select(other.id);
    store.pause();
    settle(false);
  };
  const toggle = () => (store.timer().running ? pause() : start());

  // 换了计划：和主位上的那块对调，大小留在原位。渲染时就换好，窗格才能从老位置一步滑到新位置
  const current = store.timer().planId;
  const [master, setMaster] = useState(current);
  if (!single && master !== current) {
    setMaster(current);
    setTrees({ ...trees, today: swap(trees.today, planPane(master), planPane(current)) });
    const seen = { [planPane(current)]: false };
    setHidden({
      ...hidden,
      open: { ...hidden.open, ...seen },
      quiet: { ...hidden.quiet, ...seen },
    });
  }

  // ---------- 窗格收起、最大、焦点 ----------
  const set = page === 'today' ? (quiet ? 'quiet' : 'open') : 'other';
  const off = hidden[set];
  const show = (id, visible) => {
    setMax(null);
    if (id === 'form') return setForm(null);
    setHidden((h) => ({ ...h, [set]: { ...h[set], [id]: !visible } }));
    if (visible) setFocus(id);
  };
  const zoom = (id) => setMax((m) => (m === id ? null : id));

  const openDay = (d) => {
    setDate(d > addDays(today, 60) ? addDays(today, 60) : d);
    setMax(null);
    setPage('today');
  };
  const go = (name) => {
    floating.close();
    setMax(null);
    setFocus(null);
    if (name === 'today' && page === 'today') setDate(today);
    setPage(name);
  };
  const flash = (text) => {
    setSay(text);
    clearTimeout(flash.timer);
    flash.timer = setTimeout(() => setSay(''), 2600);
  };

  const ui = {
    ...floating,
    readMode,
    setReadMode,
    start,
    pause,
    toggle,
    openDay,
    flash,
    setPlan,
    setPicked,
    plan,
    picked,
    month,
    setMonth,
    form,
    openForm: (id) => (setMax(null), setForm(id), setFocus(id === null ? null : 'form')),
    date,
  };

  // ---------- 这一页有哪些窗格 ----------
  const low = innerHeight < 700; // 窗口矮的时候计时让出一点高度
  const spec = (id, min, natural, grow = 0) => ({ hidden: !!off[id], min, natural, grow });
  const day = store.day(date);
  const left = day.todos.filter((t) => !t.done).length;
  const owed = store.pending().reduce((a, b) => a + b.minutes, 0);
  const panes = {};
  if (page === 'today') {
    const addTool = date <= today && (
      <button
        type="button"
        data-tip="补录"
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => floating.pop(e, '补录', (close) => <AddRecord date={date} close={close} />)}
      >
        <svg viewBox="0 0 10 10">
          <path d="M5 1v8M1 5h8" />
        </svg>
      </button>
    );
    if (single) {
      panes.timer = {
        title: 'After Effects',
        color: colorOf(1),
        body: <Timer date={date} />,
        spec: spec('timer', [280, 240], [348, low ? 256 : 292]),
      };
      panes.journey = {
        title: '进度',
        color: colorOf(1),
        body: <Journey planId={1} date={date} />,
        foot: <JourneyFoot />,
        note: '能独立做完一支产品短片',
        spec: spec('journey', [360, 130], [800, 208]),
      };
    } else
      for (const { planId, plan: p, target, studied } of day.entries) {
        const rest = !target && !studied;
        const big = planId === current && (date === today || !rest);
        panes[planPane(planId)] = {
          title: p.name,
          color: colorOf(planId),
          className: big ? 'is-master' : '',
          body: big ? <Timer date={date} /> : <PlanSlot planId={planId} date={date} />,
          spec: big
            ? spec(planPane(planId), [280, 240], [348, low ? 256 : 292])
            : spec(planPane(planId), [200, rest ? 54 : 78], [348, rest ? 58 : 88]),
        };
      }
    // 计划在这天还没开始：窗格留着，说一声
    if (!single)
      for (const p of store.plans())
        panes[planPane(p.id)] ??= {
          title: p.name,
          color: colorOf(p.id),
          body: <PlanSlot planId={p.id} date={date} />,
          spec: spec(planPane(p.id), [200, 54], [348, 58]),
        };
    panes.records = {
      title: '学习记录',
      brief: `${day.sessions.length} 段`,
      tools: addTool,
      body: <Records date={date} />,
      foot: day.studied >= 60 ? <RecordsFoot date={date} /> : null,
      spec: spec('records', [200, 90], [300, 200], 1),
    };
    panes.todos = {
      title: '待办',
      brief: left ? `剩 ${left}` : '',
      body: <Todos date={date} />,
      spec: spec('todos', [170, 90], [280, 160], 1),
    };
    if (!single)
      panes.adjust = {
        title: owed ? '没学够' : '调整',
        brief: owed ? `差 ${owed} 分钟` : `${allAdjustments().length || ''}`,
        body: <Adjust />,
        spec: spec('adjust', [212, 90], [300, 200], 1),
      };
  } else Object.assign(panes, (page === 'month' ? monthPanes : planPanes)(ui, spec));
  panes.sky = {
    title: '画',
    spec: { hidden: false, min: [240, 150], natural: [600, 400], grow: 1000 },
  };
  const tree = trees[page];

  // ---------- 绳子上挂什么 ----------
  const lineDate = page === 'month' ? picked : date;

  // ---------- 右键 ----------
  const paneMenu = (e, id) => {
    if (id === 'sky') {
      const cloth = e.target.closest('[data-cloth]')?.dataset.cloth;
      const session = cloth && store.day(lineDate).sessions.find((s) => String(s.id) === cloth);
      return floating.menu(e, [
        ...(session && page !== 'plan'
          ? [
              {
                label: '删除这段记录',
                disabled: session.open,
                run: () => store.removeSession(session.id),
              },
              '-',
            ]
          : []),
        { label: '只看画', keys: 'Alt+0', checked: max === 'sky', run: () => zoom('sky') },
        ...(page === 'today'
          ? [
              {
                label: '收拢窗格',
                keys: 'Alt+-',
                checked: quiet,
                run: () => (setMax(null), setQuiet(true)),
              },
              {
                label: '铺开窗格',
                keys: 'Alt+=',
                checked: !quiet,
                run: () => (setMax(null), setQuiet(false)),
              },
            ]
          : []),
        {
          label: '布局恢复原样',
          run: () => setTrees((t) => ({ ...t, [page]: firstTrees()[page] })),
        },
      ]);
    }
    const planId = id.startsWith('plan') && Number(id.slice(4));
    floating.menu(e, [
      ...(planId
        ? [
            planId === current && store.timer().running
              ? { label: '暂停', keys: '空格', run: pause }
              : {
                  label: '开始',
                  keys: `Alt+${store.plans().findIndex((p) => p.id === planId) + 1}`,
                  run: () => start(planId),
                },
            { label: '放到主位', disabled: planId === current, run: () => store.select(planId) },
            { label: '看这个计划', run: () => (setPlan(planId), go('plan')) },
            '-',
          ]
        : []),
      { label: max === id ? '还原' : '放到最大', keys: 'Alt+Enter', run: () => zoom(id) },
      { label: '收起', keys: 'Alt+H', run: () => show(id, false) },
    ]);
  };

  // ---------- 键盘 ----------
  useEffect(() => {
    const onKey = (e) => {
      const typing = e.target.closest?.('input, textarea, select');
      if (e.key === 'Escape') {
        if (floating.open) floating.close();
        else if (max) setMax(null);
        else if (form !== null) setForm(null);
        else document.activeElement?.blur?.();
        return;
      }
      if (e.ctrlKey && '123'.includes(e.key)) {
        e.preventDefault();
        go(['today', 'month', 'plan'][Number(e.key) - 1]);
        return;
      }
      if (e.altKey) {
        const n = '1234'.indexOf(e.key);
        const plans = store.plans();
        if (e.key.startsWith('Arrow')) {
          const from = focus && rects.current.has(focus) ? focus : [...rects.current.keys()][0];
          const to = neighbour(
            new Map([...rects.current].filter(([id]) => id !== 'sky' || e.shiftKey)),
            from,
            e.key,
          );
          if (to && e.shiftKey) setTrees((t) => ({ ...t, [page]: swap(t[page], from, to) }));
          else if (to) setFocus(to);
          else setFocus(from);
        } else if (e.key === 'Enter' && focus) zoom(focus);
        else if (e.key.toLowerCase() === 'h' && focus) show(focus, false);
        else if (e.key === '-') (setMax(null), setQuiet(true));
        else if (e.key === '=') (setMax(null), setQuiet(false));
        else if (e.key === '0') zoom('sky');
        else if (!single && n >= 0 && plans[n]) start(plans[n].id);
        else return;
        e.preventDefault();
        return;
      }
      if (typing) return;
      if (floating.open) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          stepMenu(e.key);
        }
        return;
      }
      if (e.key === ' ') {
        if (e.target.matches?.('button:focus-visible')) return;
        e.preventDefault();
        toggle();
        return;
      }
      if (!e.key.startsWith('Arrow')) return;
      // 焦点窗格里一行行走；没有行的时候，左右键翻日子
      const rows = [...document.querySelectorAll('.pane.is-focus [data-row]')];
      const at = rows.indexOf(document.activeElement);
      const down = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (down && rows.length) {
        e.preventDefault();
        rows[Math.min(rows.length - 1, Math.max(0, at < 0 ? 0 : at + down))].focus();
      } else if (!down && page === 'today') openDay(addDays(date, e.key === 'ArrowLeft' ? -1 : 1));
      else if (page === 'month') {
        e.preventDefault();
        const next = addDays(picked, down ? down * 7 : e.key === 'ArrowLeft' ? -1 : 1);
        setPicked(next);
        setMonth(next.slice(0, 7));
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  // 窗口失去焦点时标题栏、任务栏变淡
  const [away, setAway] = useState(false);
  useEffect(() => {
    const on = () => setAway(false);
    const offFocus = () => setAway(true);
    addEventListener('focus', on);
    addEventListener('blur', offFocus);
    return () => {
      removeEventListener('focus', on);
      removeEventListener('blur', offFocus);
    };
  }, []);

  const onTree = useCallback((t) => setTrees((all) => ({ ...all, [page]: t })), [page]);
  const timerSeen =
    page === 'today' &&
    date === today &&
    (max
      ? max === (single ? 'timer' : planPane(current))
      : !off[single ? 'timer' : planPane(current)]);
  return (
    <UiContext value={ui}>
      <div className={`window ${away ? 'is-away' : ''}`} style={{ '--plan': colorOf(current) }}>
        <TitleBar {...{ page, go, date, openDay, month, setMonth, timerSeen, flash, toggle }} />
        <Desk
          tree={tree}
          panes={panes}
          max={max}
          focus={focus}
          sceneRef={scene}
          onTree={onTree}
          onFocus={setFocus}
          onMax={zoom}
          onHide={(id) => show(id, false)}
          onMenu={paneMenu}
          onLayout={(map) => (rects.current = map)}
        />
        <Line scene={scene} {...(page === 'plan' ? { planId: plan } : { date: lineDate })} />
        <TaskBar
          {...{
            page,
            panes,
            tree,
            quiet,
            setQuiet: (q) => (setMax(null), setQuiet(q)),
            max,
            show,
            say,
          }}
        />
        <Floating floating={floating} />
        <Tooltip />
      </div>
    </UiContext>
  );
}

// ---------- 绳子 ----------
function Line({ scene, date, planId }) {
  useTick();
  const last = useRef('');
  useLayoutEffect(() => {
    const { minute, text } = store.now();
    const it = scene.current;
    if (!it) return;
    const lit = Math.floor(minute);
    if (it.lit !== lit) it.light((it.lit = lit));
    const what = `${date}${planId}`;
    if (planId) {
      const look = LOOKS[planId];
      it.hang({
        kind: 'fortnight',
        items: store.plan(planId).recent.map((d, i) => ({
          id: d.date,
          name:
            i && !d.date.endsWith('-01')
              ? String(Number(d.date.slice(8)))
              : `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8))}`,
          studied: d.studied,
          target: d.target,
          today: d.date === today,
          label: d.studied >= 60 ? fmt.hm(d.studied / 60) : '',
          tip: `${fmt.date(d.date)} ${fmt.weekdayShort(d.date)}\n${d.studied >= 60 ? `已学 ${fmt.seconds(d.studied)}` : d.target ? '没有学' : '休息日'}${d.target ? `，目标 ${fmt.minutes(d.target)}` : ''}`,
          ...look,
        })),
      });
    } else
      it.hang({
        kind: 'day',
        now: date === today ? minute : null,
        nowText: text,
        items: store.day(date).sessions.map((s) => ({
          id: s.id,
          from: s.from,
          to: s.to,
          label: fmt.hm(s.to - s.from),
          tip: `${s.plan.name}\n${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}，${fmt.minutes(s.to - s.from)}${s.note ? `\n${s.note}` : ''}`,
          ...LOOKS[s.planId],
        })),
      });
    // 换了一天、换了计划，新挂上的布晃一下
    if (last.current && last.current !== what) it.gust(0.8);
    last.current = what;
  });
  return null;
}

function RecordsFoot({ date }) {
  useTick();
  return <>合计 {fmt.seconds(store.day(date).studied)}</>;
}
function JourneyFoot() {
  useTick();
  const p = store.plan(1);
  return (
    <>
      累计 {fmt.hours(p.studied / 60)} / {fmt.hours(p.estimate)} 小时，期限 {fmt.date(p.due)}
    </>
  );
}

// ---------- 标题栏 ----------
function TitleBar({ page, go, date, openDay, month, setMonth, timerSeen, flash, toggle }) {
  const [y, m] = month.split('-').map(Number);
  const flip = (n) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };
  const onDay = page === 'today';
  const here = onDay ? date === today : month === today.slice(0, 7);
  const arrow = (n) => (
    <button
      type="button"
      className="arrow"
      data-tip={onDay ? (n < 0 ? '前一天' : '后一天') : n < 0 ? '上个月' : '下个月'}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => (onDay ? openDay(addDays(date, n)) : flip(n))}
    >
      <svg viewBox="0 0 10 10">
        <path d={n < 0 ? 'M6.5 1.5 3 5l3.5 3.5' : 'M3.5 1.5 7 5 3.5 8.5'} />
      </svg>
    </button>
  );
  return (
    <div className="titlebar">
      <nav>
        {[
          ['today', onDay ? fmt.dayName(date) : '今天'],
          ['month', '月历'],
          ['plan', '计划'],
        ].map(([key, label], i) => (
          <button
            key={key}
            type="button"
            data-page={key}
            aria-current={page === key ? 'page' : undefined}
            data-tip={`Ctrl+${i + 1}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => go(key)}
          >
            {label}
          </button>
        ))}
      </nav>
      {!timerSeen && <MiniTimer toggle={toggle} />}
      <span className="gap" />
      {page !== 'plan' && (
        <div className="when-nav">
          {!here && (
            <button
              type="button"
              className="back"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => (onDay ? openDay(today) : setMonth(today.slice(0, 7)))}
            >
              {onDay ? '回到今天' : '回到本月'}
            </button>
          )}
          {arrow(-1)}
          <span className="date">
            {onDay ? `${fmt.date(date)} ${fmt.weekday(date)}` : `${y}年${m}月`}
          </span>
          {arrow(1)}
        </div>
      )}
      <button
        type="button"
        className="gear"
        data-tip="设置"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => flash('设置：原型里没做')}
      >
        <svg viewBox="0 0 14 14">
          <path d="M1 3.5h6M11 3.5h2M1 10.5h2M7 10.5h6" />
          <circle cx="9" cy="3.5" r="1.8" />
          <circle cx="5" cy="10.5" r="1.8" />
        </svg>
      </button>
      <div className="caption">
        {[
          ['最小化', 'M0 5.5h10'],
          ['最大化', 'M.5 .5h9v9h-9z'],
          ['关闭', 'M0 0l10 10M10 0 0 10'],
        ].map(([label, d]) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => flash(`${label}：原型里没做`)}
          >
            <svg viewBox="0 0 10 10">
              <path d={d} />
            </svg>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 看不到计时窗格时，标题栏里留一个小的 */
function MiniTimer({ toggle }) {
  useTick();
  const t = store.timer();
  const live = t.running
    ? t
    : t.otherRunning
      ? store.day(today).entries.find((e) => e.planId === t.otherRunning.id)
      : t;
  const shown = reading(live, live.target ? 'left' : 'done');
  return (
    <button
      type="button"
      className={`mini ${t.running ? 'is-running' : ''}`}
      style={{ '--plan': colorOf(live.planId) }}
      data-tip={t.running ? '暂停' : '开始'}
      onMouseDown={(e) => e.preventDefault()}
      onClick={toggle}
    >
      <svg viewBox="0 0 10 10">
        {t.running ? <path d="M2 1h2v8H2zM6 1h2v8H6z" /> : <path d="M2 1l7 4-7 4z" />}
      </svg>
      {live.plan.name}
      <b>
        {shown.over ? '+' : ''}
        {fmt.clockFull(shown.seconds).slice(1)}
      </b>
    </button>
  );
}

// ---------- 任务栏：这一页的窗格，亮的是开着的 ----------
function TaskBar({ page, panes, tree, quiet, setQuiet, max, show, say }) {
  const order = [];
  const walk = (n) => (n.id ? order.push(n.id) : n.kids.forEach(walk));
  walk(tree);
  return (
    <div className="taskbar">
      {order
        .filter(
          (id) => id !== 'sky' && panes[id] && !(panes[id].transient && panes[id].spec.hidden),
        )
        .map((id) => {
          const open = max ? max === id : !panes[id].spec.hidden;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={open}
              data-tip={open ? '收起' : '打开'}
              style={{ '--plan': panes[id].color }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => show(id, !open)}
            >
              {panes[id].title}
              {panes[id].brief && <span>{panes[id].brief}</span>}
            </button>
          );
        })}
      <span className="gap" role="status">
        {say}
      </span>
      {page === 'today' && (
        <button
          type="button"
          className="fold"
          data-tip={quiet ? '打开全部窗格\nAlt+=' : '只留计时，露出画\nAlt+-'}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setQuiet(!quiet)}
        >
          {quiet ? '铺开' : '收拢'}
        </button>
      )}
    </div>
  );
}

createRoot(document.getElementById('app')).render(<App />);
