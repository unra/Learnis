// 田野：地图是主体，仪表停靠在下面。今天、月历、计划是同一片地的三种看法。
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChevronLeft, ChevronRight, Minus, Plus, Settings, Square, X } from 'lucide-react';
import { addDays, fmt, store } from '../store.js';
import {
  Icon,
  LayerHost,
  TipHost,
  closeLayer,
  openBeside,
  openLayer,
  openMenu,
  useStore,
} from './ui.jsx';
import { MapView, describe } from './map.jsx';
import { Timer } from './timer.jsx';
import {
  Arrange,
  ArrangeActs,
  Arrangement,
  Facts,
  Records,
  Stages,
  Todos,
  hasArrange,
} from './day.jsx';
import { Month, PlanDetail, PlanForm, PlanTable, Recent } from './pages.jsx';

const single = store.mode === 'single';
const PAGES = [
  ['today', '今天'],
  ['calendar', '月历'],
  ['plans', '计划'],
];
const DOCK = 216;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const monthOf = (date) => [Number(date.slice(0, 4)), Number(date.slice(5, 7))];

function App() {
  useStore();
  const version = useRef(0);
  useMemo(() => store.on((reason) => reason === 'data' && version.current++), []);
  const [page, setPage] = useState('today');
  const [date, setDate] = useState(store.today);
  const [month, setMonth] = useState(monthOf(store.today));
  const [stage, setStage] = useState(
    single ? (store.plan(store.plans()[0].id).current?.id ?? null) : null,
  );
  const [plan, setPlan] = useState(store.timer().planId);
  const [fly, setFly] = useState(null);
  const [hint, setHint] = useState('');
  const [dock, setDock] = useState(DOCK);
  const [blur, setBlur] = useState(false);

  const plans = store.plans();
  // 完成一个阶段后跟到下一个
  const at = single ? plans[0].current?.id : null;
  useEffect(() => void (at && setStage(at)), [at]);
  const [first, last] = [
    plans.reduce((d, p) => (p.start < d ? p.start : d), store.today),
    plans.reduce((d, p) => (p.due > d ? p.due : d), store.today),
  ];
  const toDate = (d) => {
    const next = d < first ? first : d > last ? last : d;
    setDate(next);
    setMonth(monthOf(next));
  };
  const turn = (id) => {
    closeLayer();
    setHint('');
    setPage(id);
    if (id === 'calendar') setMonth(monthOf(date));
  };
  const step = (n) => {
    if (page !== 'calendar') return toDate(addDays(date, n));
    const [y, m] = month;
    setMonth(
      monthOf(
        `${m + n < 1 ? y - 1 : m + n > 12 ? y + 1 : y}-${String(((m + n + 11) % 12) + 1).padStart(2, '0')}-01`,
      ),
    );
  };
  const say = (text) => {
    setHint(text);
    setTimeout(() => setHint((v) => (v === text ? '' : v)), 3000);
  };

  // ---------- 地图和各栏共用的操作 ----------
  const on = {
    hover: (row) => setHint(describe(row)),
    pick(row) {
      if (!row) return;
      if (page === 'plans')
        return single ? row.stage && setStage(row.stage.id) : row.planId && setPlan(row.planId);
      toDate(row.date);
      if (!single && row.planId && row.date === store.today) store.select(row.planId);
    },
    open(row) {
      if (!row?.date) return;
      toDate(row.date);
      if (page !== 'today') turn('today');
      else setFly({ to: 'home' });
    },
    stage(id) {
      setStage(id);
      setFly({ to: id });
    },
    plan: setPlan,
    run(id, running) {
      if (!running) return store.start(id);
      store.select(null);
      store.pause();
    },
    arrange: (e, item) =>
      openBeside(
        e,
        <div className="form">
          <h3>
            {fmt.dayName(item.date)}少学 {fmt.minutes(item.minutes)}
          </h3>
          <ArrangeActs item={item} />
        </div>,
      ),
    planMenu(e, id) {
      const t = store.timer();
      const running = t.running ? t.planId === id : t.otherRunning?.id === id;
      const p = store.plan(id);
      const at = [e.clientX, e.clientY];
      openMenu(e, [
        { label: running ? '暂停' : '开始', run: () => on.run(id, running) },
        { label: '编辑计划', run: () => openLayer(...at, <PlanForm plan={p} />) },
        page !== 'plans' && { label: '在计划页看', run: () => (setPlan(id), turn('plans')) },
      ]);
    },
    menu(e, row) {
      if (!row?.date) return e.preventDefault();
      const pending = store
        .pending()
        .find((p) => p.date === row.date && (!row.planId || p.planId === row.planId));
      const live = row.date === store.today && row.planId;
      const t = store.timer();
      const running = live && (t.running ? t.planId === live : t.otherRunning?.id === live);
      openMenu(e, [
        live && { label: running ? '暂停' : '开始', key: '空格', run: () => on.run(live, running) },
        pending && { label: '均分没学够的', run: () => store.arrange(pending.id, 'spread') },
        pending && { label: '顺延没学够的', run: () => store.arrange(pending.id, 'nextDay') },
        (live || pending) && '-',
        page === 'today'
          ? { label: '看这一天', off: row.date === date, run: () => toDate(row.date) }
          : { label: `打开${fmt.dayName(row.date)}`, run: () => on.open(row) },
        {
          label: '在月历上看',
          off: page === 'calendar',
          run: () => (toDate(row.date), setMonth(monthOf(row.date)), turn('calendar')),
        },
      ]);
    },
  };

  // ---------- 键盘 ----------
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.ctrlKey && '123'.includes(e.key)) {
      e.preventDefault();
      return turn(PAGES[e.key - 1][0]);
    }
    if (e.key === 'Escape') return closeLayer();
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.target.closest?.('input,select,.layer')) return;
    if (e.key === ' ' && !e.target.closest?.('button')) {
      e.preventDefault();
      if (!e.repeat) store.toggle();
    }
    const arrows = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 };
    const n = arrows[e.key];
    if (!n) return;
    e.preventDefault();
    const row = e.target.closest?.('li[tabindex],tr[tabindex]');
    if (row && /Up|Down/.test(e.key)) {
      const list = [...row.parentElement.querySelectorAll(':scope > [tabindex]')];
      return list[clamp(list.indexOf(row) + n, 0, list.length - 1)].focus();
    }
    if (page !== 'plans')
      return toDate(addDays(date, page === 'calendar' && /Up|Down/.test(e.key) ? n * 7 : n));
    const list = single ? plans[0].stages : plans;
    const i = list.findIndex((v) => v.id === (single ? stage : plan));
    const next = list[clamp(i + n, 0, list.length - 1)].id;
    if (single) on.stage(next);
    else setPlan(next);
  };
  useEffect(() => {
    const key = (e) => keys.current(e);
    const off = () => setBlur(true);
    const back = () => setBlur(false);
    // 鼠标点过的按钮不留焦点，空格还是开始暂停
    const click = (e) =>
      e.detail &&
      document.activeElement?.tagName === 'BUTTON' &&
      !e.target.closest?.('.layer') &&
      document.activeElement.blur();
    const menu = (e) => !e.target.closest?.('input') && e.preventDefault();
    addEventListener('keydown', key);
    addEventListener('blur', off);
    addEventListener('focus', back);
    addEventListener('click', click);
    addEventListener('contextmenu', menu);
    return () => {
      removeEventListener('keydown', key);
      removeEventListener('blur', off);
      removeEventListener('focus', back);
      removeEventListener('click', click);
      removeEventListener('contextmenu', menu);
    };
  }, []);

  // ---------- 下面停靠哪几栏 ----------
  const side = page !== 'plans' &&
    hasArrange(date) && ['arrange', <Arrange key="a" date={date} />, 0.92];
  const middle = {
    today: single
      ? ['stages', <Stages key="s" picked={stage} on={on} />, 1.2]
      : ['plans', <Arrangement key="p" date={date} on={on} />, 1.2],
    calendar: ['month', <Month key="m" month={month} />, 1.2],
  }[page];
  const sections = [
    ['timer', <Timer key="t" />, 0],
    ...(page !== 'plans'
      ? [
          middle,
          ['records', <Records key="r" date={date} />, 1.05],
          ['todos', <Todos key="d" date={date} />, 1.05],
          side,
        ]
      : single
        ? [
            ['facts', <Facts key="f" />, 1.2],
            plans[0].staged && ['stages', <Stages key="s" picked={stage} on={on} full />, 1.55],
            ['recent', <Recent key="r" planId={plans[0].id} />, 1.3],
          ]
        : [
            ['table', <PlanTable key="t" picked={plan} on={on} />, 3.1],
            ['detail', <PlanDetail key={plan} picked={plan} />, 1.3],
          ]),
  ].filter(Boolean);
  const current =
    single &&
    page === 'today' &&
    plans[0].staged &&
    plans[0].stages.find((s) => s.start && date >= s.start && (!s.end || date <= s.end));

  return (
    <div
      className="app"
      data-blur={blur || undefined}
      data-page={page}
      style={{ '--dock': `${dock}px` }}
    >
      <div className="bar">
        <nav aria-label="页面">
          {PAGES.map(([id, name], i) => (
            <button
              key={id}
              data-page={id}
              aria-current={page === id ? 'page' : undefined}
              data-tip={`Ctrl+${i + 1}`}
              onClick={() => turn(id)}
            >
              {name}
            </button>
          ))}
        </nav>
        {page !== 'plans' ? (
          <div className="when">
            <Icon
              as={ChevronLeft}
              tip={page === 'today' ? '前一天' : '上个月'}
              onClick={() => step(-1)}
            />
            <Icon
              as={ChevronRight}
              tip={page === 'today' ? '后一天' : '下个月'}
              onClick={() => step(1)}
            />
            <h1>
              {page === 'calendar' ? (
                `${month[0]}年${month[1]}月`
              ) : (
                <>
                  {fmt.date(date)} <small>{fmt.weekday(date)}</small>
                </>
              )}
            </h1>
            {(page === 'today'
              ? date !== store.today
              : month.join() !== monthOf(store.today).join()) && (
              <button onClick={() => (toDate(store.today), setFly({ to: 'home' }))}>
                {page === 'today' ? '回到今天' : '回到这个月'}
              </button>
            )}
          </div>
        ) : (
          <div className="when">
            <button onClick={(e) => openBeside(e, <PlanForm />)}>
              <Plus size={14} /> 新建计划
            </button>
            {single && (
              <button onClick={(e) => openBeside(e, <PlanForm plan={plans[0]} />)}>编辑</button>
            )}
          </div>
        )}
        {single && page !== 'calendar' && (
          <div className="path">
            <button data-tip="看整片" onClick={() => setFly({ to: 'all' })}>
              {plans[0].name}
            </button>
            {current && (
              <>
                <ChevronRight size={12} />
                <button data-tip="看这个阶段" onClick={() => setFly({ to: current.id })}>
                  {current.name}
                </button>
              </>
            )}
          </div>
        )}
        <div className="window">
          <Icon as={Settings} tip="设置" onClick={() => say('设置：原型里没做')} />
          <button aria-label="最小化">
            <Minus size={15} strokeWidth={1.5} />
          </button>
          <button aria-label="最大化">
            <Square size={12} strokeWidth={1.5} />
          </button>
          <button aria-label="关闭" className="close">
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>
      </div>
      <main>
        {page === 'calendar' && (
          <div className="weekdays">
            {[...'一二三四五六日'].map((d) => (
              <span key={d}>周{d}</span>
            ))}
          </div>
        )}
        <MapView
          page={page}
          month={month}
          date={date}
          picked={page === 'plans' ? (single ? stage : plan) : null}
          version={version.current}
          fly={fly}
          on={on}
        />
      </main>
      <Dock sections={sections} height={dock} setHeight={setDock} />
      <footer className="status">
        <span role="status">{hint}</span>
        <Legend />
      </footer>
      <LayerHost />
      <TipHost />
    </div>
  );
}

/** 图例：地的颜色说的是什么 */
const Legend = () => (
  <ul className="legend" data-many={!single || undefined}>
    <li data-k="met">达标</li>
    <li data-k="short">学了，没学够</li>
    <li data-k="wild">没学</li>
  </ul>
);

/** 停靠区：上边和每两栏之间的线都能拖，双击恢复 */
function Dock({ sections, height, setHeight }) {
  const [weight, setWeight] = useState({});
  const [timer, setTimer] = useState(null);
  const box = useRef(null);
  const of = ([id, , w]) => weight[id] ?? w;
  const dragging = (start, move) => (e) => {
    if (e.button) return;
    e.preventDefault();
    const el = e.currentTarget;
    const from = start(e);
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => move(from, ev.clientX - e.clientX, ev.clientY - e.clientY);
    el.onpointerup = el.onpointercancel = () => (el.onpointermove = null);
  };
  return (
    <div className="dock" ref={box}>
      <div
        className="split top"
        role="separator"
        aria-orientation="horizontal"
        onPointerDown={dragging(
          () => height,
          (h, x, y) => setHeight(clamp(h - y, 176, Math.min(420, innerHeight - 36 - 24 - 200))),
        )}
        onDoubleClick={() => setHeight(DOCK)}
      />
      {sections.map((s, i) => (
        <Fragment key={s[0]}>
          {i > 0 && (
            <div
              className="split"
              role="separator"
              aria-orientation="vertical"
              onPointerDown={dragging(
                () => {
                  const el = [...box.current.querySelectorAll('.pane')];
                  return [el[i - 1].offsetWidth, el[i].offsetWidth, of(sections[i - 1]) + of(s)];
                },
                ([a, b, sum], x) => {
                  const left = clamp(a + x, i === 1 ? 262 : 130, a + b - 130);
                  if (i === 1) return setTimer(left);
                  setWeight((w) => ({
                    ...w,
                    [sections[i - 1][0]]: (sum * left) / (a + b),
                    [s[0]]: (sum * (a + b - left)) / (a + b),
                  }));
                },
              )}
              onDoubleClick={() =>
                i === 1
                  ? setTimer(null)
                  : setWeight((w) => ({ ...w, [sections[i - 1][0]]: undefined, [s[0]]: undefined }))
              }
            />
          )}
          <div
            className="pane"
            data-id={s[0]}
            style={i ? { flexGrow: of(s) } : timer ? { flexBasis: timer } : undefined}
          >
            {s[1]}
          </div>
        </Fragment>
      ))}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
