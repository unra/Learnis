// 玻璃：工作区中间是一株从数据长出来的植物，四周是照看它的工具面板。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minus,
  PanelsTopLeft,
  Plus,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { addDays, diffDays, fmt, store } from '../store.js';
import { AdjustPanel, DayPlans, RecordsPanel, StagesPanel, TodosPanel } from './today.jsx';
import { CalendarSheet, MonthPanel } from './calendar.jsx';
import { Dock, EDGE, PanelProvider, dockInset, useKeepInside, usePanels } from './panels.jsx';
import { IconButton, Mark, MenuHost, TipHost, openMenu, useData, useTick } from './ui.jsx';
import { NowLine, TimerPanel } from './timer.jsx';
import { OverviewPanel, PlanForm, PlansTable, StageTable } from './plans.jsx';
import { Ruler } from './ruler.jsx';
import { createScene } from './scene.js';
import { growPlant } from './grow.js';
import { hazeAt, isDark, paintSky } from './sky.js';

const PAGES = [
  ['today', '今天'],
  ['calendar', '月历'],
  ['plans', '计划'],
];
const BAR = 36; // 标题栏高
const FOOT = 24; // 状态栏高
const PANEL_NAMES = {
  timer: '计时',
  plans: '安排',
  stages: '阶段',
  month: '这个月',
  overview: '计划',
  records: '学习记录',
  todos: '待办',
  adjust: '没学够和调整',
};
/** 正在计时的是哪个计划 */
const runningId = (t) => (t.running ? t.planId : t.otherRunning?.id);
const targetOn = (id, date) => store.day(date).entries.find((e) => e.planId === id)?.target ?? 0;
const grow = () => store.plans().map((p) => growPlant(p, targetOn));

/** 画布：建一次，数据变了换植物，每秒只更新今天那片叶 */
function useScene(events) {
  const canvas = useRef(null);
  const [scene, setScene] = useState(null);
  const latest = useRef(events);
  latest.current = events;
  useLayoutEffect(() => {
    const call =
      (name) =>
      (...args) =>
        latest.current[name](...args);
    const made = createScene(canvas.current, {
      pick: call('pick'),
      hover: call('hover'),
      menu: call('menu'),
      zoom: call('zoom'),
      frame: call('frame'),
    });
    made.canvas = canvas.current;
    made.setPlants(grow());
    setScene(made);
    return store.on((reason) => {
      if (reason === 'data') return made.setPlants(grow());
      const { entries } = store.day(store.today);
      for (const plant of made.state.plants)
        for (const leaf of plant.leaves)
          if (leaf.kind === 'today')
            leaf.minutes = entries.find((e) => e.planId === leaf.planId).studied / 60;
      return made.invalidate();
    });
  }, []);
  return [canvas, scene];
}

/** 天色跟着时刻走；字用浅色还是深色由它定 */
function Sky() {
  useTick();
  const ref = useRef(null);
  const minute = Math.floor(store.now().minute);
  useLayoutEffect(() => paintSky(ref.current, minute), [minute]);
  return <canvas ref={ref} className="sky" aria-hidden="true" />;
}

// ---------- 画布上的标签 ----------
/** 多计划：每株脚下插一块牌子。单计划：每根大枝的末端写着阶段 */
function Pins({ scene, single, date, focus, onFocus, onZoom, planMenu }) {
  useTick();
  const box = useRef(null);
  const day = store.day(date);
  const isToday = date === store.today;
  const t = store.timer();
  useLayoutEffect(() => {
    const place = (toScreen, cam) => {
      const els = [...box.current.children];
      if (single) {
        for (const el of els) {
          const limb = scene.state.plants[0].limbs[Number(el.dataset.limb)];
          if (!limb) continue;
          const [x, y] = toScreen(...tipOf(limb));
          const half = el.firstElementChild.offsetWidth / 2;
          el.style.transform = `translate(${Math.round(scene.within(x, half))}px, ${Math.round(y)}px)`;
        }
        return;
      }
      // 牌子大小不随缩放变，挤在一起时往两边让
      const list = els
        .map((el) => {
          const plant = scene.state.plants.find((p) => p.plan.id === Number(el.dataset.plan));
          const [x, y] = toScreen(plant.gx, 0);
          return { el, x, home: x, y, w: el.offsetWidth + 6 };
        })
        .sort((a, b) => a.x - b.x);
      for (let round = 0; round < 24; round++)
        for (let i = 1; i < list.length; i++) {
          const [a, b] = [list[i - 1], list[i]];
          const over = (a.w + b.w) / 2 - (b.x - a.x);
          if (over > 0) [a.x, b.x] = [a.x - over / 2, b.x + over / 2];
        }
      // 让出去的那一截碰到面板时，整排往回收；植物自己被拖到面板下面的不管
      const out = (p, side) => (p.x - scene.within(p.x, p.w / 2)) * side;
      const back = (p, side) => Math.max(0, Math.min((p.x - p.home) * side, out(p, side))) * side;
      const shift = back(list.at(-1), 1) + back(list[0], -1);
      for (const { el, x, y } of list)
        el.style.transform = `translate(${Math.round(x - shift)}px, ${Math.round(y + 30 * Math.min(1, cam.z))}px)`;
    };
    scene.state.pins.add(place);
    place(scene.toScreen, scene.state.cam);
    return () => scene.state.pins.delete(place);
  });
  if (single) {
    const [plan] = store.plans();
    return (
      <div className="pins" ref={box}>
        {plan.stages.map((s, i) => {
          // 看过去的日子时，写到那天为止的累计
          const begun = isToday
            ? s.state !== 'upcoming'
            : s.start && s.start <= date && s.start <= store.today;
          const studied = begun
            ? plan.days.reduce(
                (sum, d) =>
                  d.date >= s.start && d.date <= (s.end ?? date) && d.date <= date
                    ? sum + d.studied
                    : sum,
                0,
              )
            : 0;
          return (
            <div
              key={s.id}
              className="stagepin"
              data-limb={i}
              data-state={begun ? s.state : 'upcoming'}
            >
              <div>
                <b>{s.name}</b>
                <span className="num">
                  {begun
                    ? `${fmt.hours(studied / 60)} / ${fmt.hours(s.estimate)} 小时`
                    : `${fmt.hours(s.estimate)} 小时，还没开始`}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  const running = runningId(t);
  return (
    <div className="pins" ref={box}>
      {day.entries.map((e) => {
        const wait = isToday && e.target > 0 && e.left > 30;
        return (
          <button
            type="button"
            key={e.planId}
            className="plate"
            data-plan={e.planId}
            data-wait={wait || undefined}
            aria-pressed={focus === e.planId}
            onClick={() => onFocus(e.planId)}
            onDoubleClick={() => onZoom(e.planId)}
            onContextMenu={(ev) => planMenu(ev, e.planId)}
          >
            <b>{e.plan.name}</b>
            <span className="num" data-running={(isToday && running === e.planId) || undefined}>
              {!e.target
                ? e.studied
                  ? fmt.hm(e.studied / 60)
                  : '休息日'
                : date > store.today
                  ? fmt.hm(e.target)
                  : e.left > 30
                    ? `${isToday ? '剩' : '差'} ${fmt.hm(Math.ceil(e.left / 60))}`
                    : '达标'}
            </span>
            {isToday && e.target > 0 && (
              <i className="meter">
                <i style={{ width: `${Math.min(1, e.studied / 60 / e.target) * 100}%` }} />
              </i>
            )}
          </button>
        );
      })}
    </div>
  );
}
/** 一根大枝的末端：有虚线的在虚线尽头，没有的在最下面那片叶底下 */
function tipOf(limb) {
  if (limb.rest) return limb.rest.at(-1);
  const leaves = limb.weeks.slice(-3).flatMap((w) => w.leaves);
  return [
    leaves.reduce((s, l) => s + l.x, 0) / leaves.length,
    Math.max(...leaves.map((l) => l.y)) + 14,
  ];
}

/** 鼠标停在一片叶上：哪天、学了多久 */
function LeafTag({ hit, scene, single }) {
  if (!hit) return null;
  const { leaf, plant } = hit;
  const [x, y] = scene.toScreen(plant.gx + leaf.x, plant.gy + leaf.y);
  const top = y - Math.max(18, 34 * scene.state.cam.z) - 8;
  const text =
    leaf.minutes >= 1
      ? fmt.minutes(leaf.minutes)
      : leaf.kind === 'bud' || leaf.kind === 'today'
        ? ''
        : '没学';
  const place = (el) => {
    if (el) el.style.left = `${scene.within(x, el.offsetWidth / 2)}px`;
  };
  return (
    <div ref={place} className="leaftag glass" style={{ top }}>
      {!single && <Mark id={plant.plan.id} size={14} />}
      <span>
        {fmt.date(leaf.date)} {fmt.weekdayShort(leaf.date)}
      </span>
      <b className="num">{text}</b>
      {leaf.target > 0 && <small className="num">目标 {fmt.hm(leaf.target)}</small>}
    </div>
  );
}

// ---------- 整扇窗口 ----------
function App() {
  useData();
  useKeepInside();
  const single = store.mode === 'single';
  const [page, setPage] = useState('today');
  const [date, setDate] = useState(store.today);
  const [month, setMonth] = useState({ year: 2026, month: 12 });
  const [only, setOnly] = useState(null); // 月历里只看哪个计划
  const [show, setShow] = useState('left'); // 剩余 / 已学
  const [hover, setHover] = useState(null);
  const [hint, setHint] = useState('');
  const [said, setSaid] = useState('');
  const [form, setForm] = useState(null); // { plan } 新建或编辑
  const [ruler, setRuler] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [blurred, setBlurred] = useState(false);
  const [small, setSmall] = useState(innerWidth < 1100);
  const [, setWide] = useState(innerWidth); // 窗口宽窄变了，两侧的宽度要重算
  const panels = usePanels();
  const plans = store.plans();
  const focus = store.timer().planId;
  const [minute, setMinute] = useState(Math.floor(store.now().minute));
  const ink = isDark(minute) ? 'light' : 'dark';

  const say = useCallback((text) => {
    setSaid(text);
    clearTimeout(say.timer);
    say.timer = setTimeout(() => setSaid(''), 3000);
  }, []);
  const goDay = (d, planId) => {
    setDate(d);
    setMonth({ year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) });
    if (planId && planId !== focus) store.select(planId);
  };
  const onFocus = (id) => id !== focus && store.select(id);

  const planMenu = (e, id) => {
    const plan = plans.find((p) => p.id === id);
    const t = store.timer();
    const on = runningId(t) === id;
    onFocus(id);
    openMenu(e, [
      {
        label: on ? '暂停' : '开始',
        hint: '空格',
        run: () => (on ? store.pause() : store.start(id)),
      },
      page === 'today' && { label: '放大这一株', hint: '双击', run: () => scene.fit(id) },
      '-',
      { label: '编辑计划…', run: () => setForm({ plan }) },
    ]);
  };

  const [canvas, scene] = useScene({
    pick(leaf, plant) {
      if (leaf) goDay(leaf.date, plant.plan.id);
      else if (plant && !single) onFocus(plant.plan.id);
    },
    hover: setHover,
    zoom(plant) {
      const { fitted } = scene.state;
      if (!plant || fitted === plant.plan.id) scene.fit('all');
      else scene.fit(plant.plan.id);
    },
    menu(e, leaf, plant) {
      if (leaf)
        openMenu(e, [
          {
            label: `看 ${fmt.date(leaf.date)}`,
            hint: '单击',
            run: () => goDay(leaf.date, plant.plan.id),
          },
          {
            label: '在月历里看',
            run: () => {
              goDay(leaf.date, plant.plan.id);
              setPage('calendar');
            },
          },
          '-',
          { label: '适合窗口', hint: 'Ctrl+0', run: () => scene.fit('all') },
        ]);
      else if (plant && !single) planMenu(e, plant.plan.id);
      else
        openMenu(
          e,
          [
            { label: '适合窗口', hint: 'Ctrl+0', run: () => scene.fit('all') },
            {
              label: '原大',
              hint: 'Ctrl+1:1',
              run: () => scene.zoomAt(1 / scene.state.cam.z, ...scene.center(), 220),
            },
            '-',
            ...panelItems(),
          ].map((item) => (item.hint === 'Ctrl+1:1' ? { ...item, hint: undefined } : item)),
        );
    },
    frame: (cam) => setZoom(Math.round(cam.z * 100)),
  });

  // ---------- 这一页有哪些面板 ----------
  const items = {
    timer: (
      <TimerPanel
        single={single}
        show={show}
        setShow={setShow}
        onPreview={(preview) => scene?.set({ preview })}
      />
    ),
  };
  if (page === 'today') {
    if (single) items.stages = <StagesPanel plan={plans[0]} />;
    else items.plans = <DayPlans date={date} focus={focus} onFocus={onFocus} planMenu={planMenu} />;
  }
  if (page === 'calendar')
    items.month = <MonthPanel month={month} single={single} only={only} onOnly={setOnly} />;
  if (page === 'plans') {
    if (!single)
      items.plans = (
        <DayPlans date={store.today} focus={focus} onFocus={onFocus} planMenu={planMenu} />
      );
    else items.overview = <OverviewPanel plan={plans[0]} onEdit={(plan) => setForm({ plan })} />;
  } else {
    items.records = <RecordsPanel date={date} single={single} key={date} />;
    items.todos = <TodosPanel date={date} single={single} />;
    items.adjust = <AdjustPanel date={date} single={single} onDay={goDay} />;
  }
  const panelItems = () =>
    [
      ...Object.keys(items).map((id) => ({
        label: PANEL_NAMES[id],
        checked: !panels.layout.closed[id],
        run: () => panels.show(id, panels.layout.closed[id]),
      })),
      page === 'today' && { label: '时间尺', checked: ruler, run: () => setRuler(!ruler) },
      '-',
      {
        label: '恢复默认位置',
        run: () => {
          panels.reset();
          setRuler(true);
        },
      },
    ].filter(Boolean);

  // ---------- 画布跟着界面 ----------
  const left = dockInset(panels.layout, 'left', items);
  const right = dockInset(panels.layout, 'right', items);
  const rulerHeight =
    ruler && page === 'today'
      ? (single ? 66 : 4 + Math.min(13, 52 / plans.length) * plans.length + 16) + 12 + EDGE * 2
      : EDGE;
  useEffect(() => {
    if (!scene || page !== 'today') return; // 别的页不动镜头，叶子从原来的枝头出发
    scene.setInsets({
      left: left + 6,
      right: right + 6,
      top: BAR + 10,
      bottom: FOOT + rulerHeight,
    });
    scene.setMode('tree', null);
  }, [scene, page, left, right, rulerHeight]);
  useLayoutEffect(() => {
    if (!scene) return;
    const style = getComputedStyle(document.querySelector('.window'));
    const color = (name) => style.getPropertyValue(name).trim();
    const { entries } = store.day(store.today);
    scene.set({
      focus,
      running: runningId(store.timer()),
      waiting:
        single || date !== store.today
          ? null
          : entries.filter((e) => e.left > 30).map((e) => e.planId),
      until: page === 'today' && date < store.today ? date : store.today,
      look: {
        ink: color('--line'),
        accent: color('--accent'),
        body: ink === 'light' ? 0.1 : 0.14,
        tints: Object.fromEntries(
          plans.map((p) => [p.id, color(`--plan-${((p.id - 1) % 4) + 1}`)]),
        ),
      },
    });
  });
  useEffect(() => store.on(() => setMinute(Math.floor(store.now().minute))), []);

  useEffect(() => {
    const [on, off] = [() => setBlurred(false), () => setBlurred(true)];
    const size = () => {
      setSmall(innerWidth < 1100);
      setWide(innerWidth);
    };
    addEventListener('focus', on);
    addEventListener('blur', off);
    addEventListener('resize', size);
    return () => {
      removeEventListener('focus', on);
      removeEventListener('blur', off);
      removeEventListener('resize', size);
    };
  }, []);

  // ---------- 键盘 ----------
  const turn = (n) => {
    if (page === 'calendar') {
      const m = month.month - 1 + n;
      setMonth({ year: month.year + Math.floor(m / 12), month: (((m % 12) + 12) % 12) + 1 });
    } else goDay(addDays(date, n));
  };
  const keys = useRef(null);
  keys.current = (e) => {
    if (e.target.closest('input, select, textarea, .menu')) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const row = e.target.closest('.rows li');
    if (row && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const next = e.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
      next?.focus();
      next?.click();
      e.preventDefault();
      return;
    }
    const steps = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: page === 'calendar' ? -7 : 0,
      ArrowDown: page === 'calendar' ? 7 : 0,
    }[e.key];
    if (ctrl && '123'.includes(e.key)) setPage(PAGES[Number(e.key) - 1][0]);
    else if (ctrl && e.key === '0') scene.fit('all');
    else if (ctrl && (e.key === '=' || e.key === '+')) scene.zoomAt(1.25, ...scene.center(), 180);
    else if (ctrl && e.key === '-') scene.zoomAt(0.8, ...scene.center(), 180);
    else if (e.key === ' ' && !e.target.closest('button, [role=checkbox]')) store.toggle();
    else if (e.key === 'Escape') {
      if (form) setForm(null);
      else if (page !== 'today') setPage('today');
      else if (scene.state.fitted !== 'all') scene.fit('all');
      else goDay(store.today);
    } else if (!single && page !== 'calendar' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      const i = plans.findIndex((p) => p.id === focus);
      onFocus(plans[(i + (e.key === 'ArrowDown' ? 1 : -1) + plans.length) % plans.length].id);
    } else if (steps && page !== 'plans') goDay(addDays(date, steps));
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const down = (e) => keys.current(e);
    // 鼠标点按钮不抢焦点：点过导航再按空格，仍然是开始 / 暂停
    const press = (e) => {
      if (!e.target.closest('button')) return;
      const input = document.activeElement?.closest('input');
      if (input && !input.form?.contains(e.target)) input.blur();
      e.preventDefault();
    };
    addEventListener('keydown', down);
    addEventListener('mousedown', press);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('mousedown', press);
    };
  }, []);

  const floating = Object.entries(panels.layout.float).filter(
    ([id]) => items[id] && !panels.layout.closed[id],
  );
  const away =
    page === 'calendar' ? month.year !== 2026 || month.month !== 12 : date !== store.today;
  const far = diffDays(store.today, date);
  const hoverText =
    hover && page === 'today'
      ? `${hover.plant.plan.name} · ${hover.leaf.limb.stage.name && plans.find((p) => p.id === hover.plant.plan.id)?.staged ? `${hover.leaf.limb.stage.name} · ` : ''}${fmt.date(hover.leaf.date)}那周 ${fmt.minutes(hover.leaf.week.days.reduce((s, d) => s + d.studied / 60, 0))}`
      : '';

  return (
    <div
      className="window"
      data-ink={ink}
      style={{ '--haze': hazeAt(minute) }}
      data-blur={blurred || undefined}
      data-page={page}
      data-single={single || undefined}
      data-small={small || undefined}
    >
      <Sky />
      {scene && page === 'calendar' && (
        <Sheet left={left} right={right}>
          <CalendarSheet
            month={month}
            date={date}
            single={single}
            only={only}
            scene={scene}
            onDay={goDay}
            onOpen={(d) => {
              goDay(d);
              setPage('today');
            }}
          />
        </Sheet>
      )}
      {scene && page === 'plans' && (
        <Sheet left={left} right={EDGE}>
          {single ? (
            <StageTable
              scene={scene}
              plan={plans[0]}
              version={`${left}|${plans[0].stages.map((s) => s.state + s.estimate)}`}
            />
          ) : (
            <PlansTable
              scene={scene}
              focus={focus}
              version={left}
              onFocus={onFocus}
              onEdit={(plan) => setForm({ plan })}
              planMenu={planMenu}
            />
          )}
        </Sheet>
      )}
      <canvas ref={canvas} className="stage" tabIndex={-1} aria-label="植物" />
      {scene && page === 'today' && (
        <>
          <Pins
            scene={scene}
            single={single}
            date={date}
            focus={focus}
            onFocus={onFocus}
            onZoom={(id) => scene.fit(scene.state.fitted === id ? 'all' : id)}
            planMenu={planMenu}
          />
          <LeafTag hit={hover} scene={scene} single={single} />
        </>
      )}

      <div className="panels">
        <Dock side="left" items={items} />
        <Dock side="right" items={items} />
        {page === 'today' && ruler && (
          <div className="bottom" style={{ left, right }}>
            <Ruler date={date} focus={focus} single={single} onDay={goDay} onHint={setHint} />
          </div>
        )}
        {floating.map(([id]) => (
          <div key={id}>{items[id]}</div>
        ))}
        {form && (
          <section
            className="panel glass form"
            data-float=""
            aria-label={form.plan ? '编辑计划' : '新建计划'}
          >
            <header>
              <h2>{form.plan ? `编辑 ${form.plan.name}` : '新建计划'}</h2>
              <span className="note" />
              <IconButton tip="关闭" onClick={() => setForm(null)}>
                <X size={13} />
              </IconButton>
            </header>
            <div className="body">
              <PlanForm
                key={form.plan?.id ?? 'new'}
                plan={form.plan}
                onClose={(saved) => {
                  setForm(null);
                  if (saved) say('原型里没做保存');
                }}
              />
            </div>
          </section>
        )}
      </div>

      <header className="titlebar">
        <strong>Learnis</strong>
        <nav aria-label="页面">
          {PAGES.map(([id, name], i) => (
            <button
              type="button"
              key={id}
              aria-current={page === id ? 'page' : undefined}
              onClick={() => setPage(id)}
              data-tip={`Ctrl+${i + 1}`}
            >
              {name}
            </button>
          ))}
        </nav>
        {page === 'plans' ? (
          <div className="walk">
            <button type="button" className="text" onClick={() => setForm({})}>
              <Plus size={14} />
              新建计划
            </button>
          </div>
        ) : (
          <div className="walk">
            <IconButton tip={page === 'calendar' ? '上个月' : '前一天'} onClick={() => turn(-1)}>
              <ChevronLeft size={15} />
            </IconButton>
            <b className="num">
              {page === 'calendar'
                ? `${month.year}年${month.month}月`
                : `${fmt.date(date)} ${fmt.weekday(date)}`}
            </b>
            <IconButton tip={page === 'calendar' ? '下个月' : '后一天'} onClick={() => turn(1)}>
              <ChevronRight size={15} />
            </IconButton>
            {away && (
              <button type="button" className="text" onClick={() => goDay(store.today)}>
                {page === 'calendar' ? '回到本月' : '回到今天'}
              </button>
            )}
            {away && page === 'today' && !small && Math.abs(far) > 1 && (
              <small>{far > 0 ? `${far} 天后` : `${-far} 天前`}</small>
            )}
          </div>
        )}
        <span className="space" />
        <IconButton tip="面板" onClick={(e) => openMenu(e, panelItems())}>
          <PanelsTopLeft size={15} />
        </IconButton>
        <IconButton tip="设置" onClick={() => say('原型里没做')}>
          <Settings size={15} />
        </IconButton>
        <div className="sys">
          <button type="button" aria-label="最小化">
            <Minus size={15} strokeWidth={1.4} />
          </button>
          <button type="button" aria-label="最大化">
            <Square size={11} strokeWidth={1.4} />
          </button>
          <button type="button" aria-label="关闭" className="close">
            <X size={16} strokeWidth={1.4} />
          </button>
        </div>
      </header>

      <footer className="status">
        <span>{said || <NowLine />}</span>
        <span className="mid">{hint || hoverText}</span>
        {page === 'today' && (
          <div className="zoom">
            <IconButton tip="缩小" onClick={() => scene.zoomAt(0.8, ...scene.center(), 180)}>
              <Minus size={13} />
            </IconButton>
            <button
              type="button"
              className="num"
              data-tip="原大"
              onClick={() => scene.zoomAt(1 / scene.state.cam.z, ...scene.center(), 220)}
            >
              {zoom}%
            </button>
            <IconButton tip="放大" onClick={() => scene.zoomAt(1.25, ...scene.center(), 180)}>
              <Plus size={13} />
            </IconButton>
            <IconButton tip="适合窗口（Ctrl+0）" onClick={() => scene.fit('all')}>
              <Maximize2 size={12} />
            </IconButton>
          </div>
        )}
      </footer>
      <MenuHost />
      <TipHost />
    </div>
  );
}
const Sheet = ({ left, right, children }) => (
  <div className="sheets" style={{ left, right }}>
    {children}
  </div>
);

createRoot(document.querySelector('#root')).render(
  <PanelProvider>
    <App />
  </PanelProvider>,
);
