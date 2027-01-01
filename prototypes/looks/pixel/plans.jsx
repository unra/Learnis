// 计划：把星球摊开成一张地图，每一分钟都在上面。
// 单计划是横贯窗口的一张大图，各阶段写在自己那一段下面；多计划几张图同一个比例，直接比大小。
import { useEffect, useRef, useState } from 'react';
import { addDays, diffDays, fmt, store } from '../store.js';
import { globe, sheet, unroll } from './paint.js';
import { DayPatch } from './side.jsx';
import { Side } from './shell.jsx';
import { Strip } from './strip.jsx';
import {
  Button,
  Orb,
  Px,
  openMenu,
  openPop,
  set,
  snap,
  tipAt,
  ui,
  useData,
  useSize,
} from './ui.jsx';
import { COLS, dayAt, dayIn, finishDate, worldOf } from './world.js';

/** 一张摊开的地图；指着哪块说是哪天，点一下描出那天，双击打开 */
function WorldMap({ id, block, onPick }) {
  const canvas = useRef(null);
  const hit = useRef(null);
  const world = worldOf(id);
  const size = snap(block);
  useEffect(() => {
    const out = sheet(canvas.current, world.M, world.N);
    out.hit = hit.current = new Int32Array(world.M * world.N);
    const day = ui.date !== store.today && dayIn(world, ui.date);
    unroll(out, world, day && day.to > day.from ? [day.from, day.to] : null);
    out.show();
  });
  const find = (e) => {
    const box = canvas.current.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top].map((v) => Math.floor(v / size));
    const k = (hit.current[y * world.M + x] ?? 0) - 1;
    return k < 0 ? null : { k, day: dayAt(world, k) };
  };
  return (
    <canvas
      ref={canvas}
      className="map"
      style={{ width: world.M * size, height: world.N * size }}
      onPointerMove={(e) => {
        const at = find(e);
        const text = at?.day
          ? `${fmt.date(at.day.date)}学了 ${fmt.minutes(at.day.to - at.day.from)}`
          : at && '还没学到';
        tipAt(text, e.clientX, e.clientY);
      }}
      onPointerLeave={() => tipAt(null)}
      onClick={(e) => {
        const at = find(e);
        onPick?.();
        if (at?.day) set({ date: at.day.date });
      }}
      onDoubleClick={(e) => {
        const at = find(e);
        if (at?.day) set({ page: 'today', date: at.day.date });
      }}
      onContextMenu={(e) => {
        const day = find(e)?.day;
        openMenu(e, [['打开这天', day ? () => set({ page: 'today', date: day.date }) : null]]);
      }}
    />
  );
}

/** 照现在的速度哪天做完，和期限差几天 */
function Forecast({ plan, left, due }) {
  const date = finishDate(plan, left);
  if (!date) return '最近没学，算不出哪天做完';
  const late = due ? diffDays(due, date) : 0;
  return (
    <>
      照现在的速度 {fmt.date(date)}做完
      {due && late !== 0 && (
        <span className={late > 0 ? 'late' : ''}>
          ，{late > 0 ? '晚' : '早'} {Math.abs(late)} 天
        </span>
      )}
    </>
  );
}

// ---------- 阶段 ----------
function Extend({ id, stage }) {
  const [hours, setHours] = useState(10);
  const [due, setDue] = useState(stage.due ?? '');
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        store.extendStage(id, Number(hours) * 60, due || null);
        set({ pop: null });
      }}
    >
      <h3>延长{stage.name}</h3>
      <label>
        再加
        <span className="row">
          <input
            type="number"
            min="0"
            max="999"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
          小时
        </span>
      </label>
      <label>
        期限
        <input type="date" value={due} min={store.today} onChange={(e) => setDue(e.target.value)} />
      </label>
      <Button type="submit" kind="main">
        延长
      </Button>
    </form>
  );
}
function Finish({ id, stages, stage }) {
  const next = stages[stages.indexOf(stage) + 1];
  return (
    <>
      <p>
        {stage.name}还剩 {fmt.hours(stage.left)} 小时没学，现在就算做完。
        {next && `明天开始${next.name}。`}
      </p>
      <div className="row">
        <Button
          kind="main"
          onClick={() => {
            set({ pop: null });
            store.finishStage(id);
          }}
        >
          完成
        </Button>
        <Button onClick={() => set({ pop: null })}>取消</Button>
      </div>
    </>
  );
}

/** 一个阶段：名字、时长、日子，进行中的能完成和延长 */
function Stage({ world, stage, ahead }) {
  const { plan, stages } = world;
  const waiting = stage.state === 'current' && stage.start > store.today;
  const last = stages.at(-1).id === stage.id;
  return (
    <div className={`stage-info ${stage.state}`}>
      <div className="line">
        <b className="cut">{stage.name}</b>
        <span className="push">
          {stage.state !== 'upcoming' && <Px t={fmt.hours(stage.studied / 60)} />}
          <em>
            <Px t={`${stage.state === 'upcoming' ? '' : '/'}${fmt.hours(stage.estimate)}`} />
          </em>
        </span>
      </div>
      {stage.goal && <small className="cut">{stage.goal}</small>}
      <small>
        {stage.state === 'done'
          ? `${fmt.date(stage.start)} – ${fmt.date(stage.end)}`
          : stage.state === 'upcoming'
            ? '还没开始'
            : waiting
              ? '明天开始'
              : `${fmt.date(stage.start)}开始`}
        {stage.state !== 'done' && stage.due && `，期限 ${fmt.date(stage.due)}`}
        {stage.state === 'done' && stage.due && stage.end > stage.due && (
          <>
            ，<span className="nowrap">晚 {diffDays(stage.due, stage.end)} 天</span>
          </>
        )}
      </small>
      {stage.state !== 'done' && (
        <small>
          <Forecast plan={plan} left={ahead} due={stage.due ?? (last ? plan.due : null)} />
        </small>
      )}
      {stage.state === 'current' && (
        <div className="acts">
          <Button
            onClick={(e) => openPop(e, 264, <Finish id={plan.id} stages={stages} stage={stage} />)}
          >
            {last ? '完成' : '完成，开始下一个'}
          </Button>
          <Button onClick={(e) => openPop(e, 264, <Extend id={plan.id} stage={stage} />)}>
            延长
          </Button>
        </div>
      )}
    </div>
  );
}
/** 轮到这个阶段做完时，前面一共还要学多少 */
const aheadOf = (stages, i) => stages.slice(0, i + 1).reduce((sum, s) => sum + s.left, 0);

// ---------- 新建、编辑 ----------
function PlanForm({ plan }) {
  const [hours, setHours] = useState(plan ? plan.estimate / 60 : 60);
  const canvas = useRef(null);
  const minutes = Math.max(1, Math.min(999, Number(hours) || 0)) * 60;
  useEffect(() => {
    // 还没学的星球：总时长多大，球就多大
    const M = COLS * Math.max(2, Math.round(Math.sqrt(minutes * Math.PI) / COLS));
    const N = Math.ceil(minutes / M);
    const out = sheet(canvas.current, N + 2, N + 2);
    const empty = { days: [], stages: [], lit: 0, M, N, id: 1, plan: { daily: 90 } };
    globe(out, empty, { cx: N / 2 + 1, cy: N / 2 + 1, view: { lon: 0, tilt: 0.3 } });
    out.show();
    canvas.current.style.width = `${(N + 2) * snap(2)}px`;
  }, [minutes]);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        set({ pop: null });
      }}
    >
      <h3>{plan ? '编辑计划' : '新建计划'}</h3>
      <label>
        名字
        <input defaultValue={plan?.name} />
      </label>
      <label>
        目标
        <input defaultValue={plan?.goal} />
      </label>
      <label>
        总时长
        <span className="row">
          <input
            type="number"
            min="1"
            max="999"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
          小时
        </span>
      </label>
      <label>
        期限
        <input type="date" defaultValue={plan?.due ?? addDays(store.today, 90)} />
      </label>
      <label>
        学习日
        <span className="week-pick">
          {[...'一二三四五六日'].map((d, i) => (
            <input
              key={d}
              type="checkbox"
              aria-label={`周${d}`}
              data-day={d}
              defaultChecked={plan ? plan.weekdays.includes(i) : i < 5}
            />
          ))}
        </span>
      </label>
      <div className="preview">
        <canvas ref={canvas} />
      </div>
      <div className="row">
        <small className="dim">{Math.round(minutes)} 块</small>
        <Button type="submit" kind="main push">
          {plan ? '保存' : '新建'}
        </Button>
      </div>
    </form>
  );
}
const planPop = (e, plan) => openPop(e, 288, <PlanForm plan={plan} />);
function PlanButtons({ plan }) {
  return (
    <div className="acts">
      <Button onClick={(e) => planPop(e, plan)}>编辑计划</Button>
      <Button icon="plus" onClick={(e) => planPop(e)}>
        新建计划
      </Button>
    </div>
  );
}

// ---------- 单计划 ----------
function SinglePlan() {
  const box = useRef(null);
  const size = useSize(box);
  const world = worldOf(store.timer().planId);
  const { plan, stages, M, N, days } = world;
  // 留出上面的标题和下面的阶段说明
  const block = size
    ? ([6, 5, 4, 3, 2].find((b) => M * b <= size[0] && N * b <= size[1] - 232) ?? 2)
    : 2;
  const unit = snap(block);
  const column = (k) => Math.floor(k / (COLS * N)) * COLS * unit;
  const months = days.filter((d, i) => !i || d.date.endsWith('-01'));
  const edges = stages.map((s, i) => (i ? column(s.from) : 0));
  return (
    <div className="plans">
      <div className="atlas night" ref={box}>
        <header
          className="plan-head"
          style={{ width: Math.max(M * unit, Math.min(size?.[0] ?? 0, 900)) }}
        >
          <div>
            <h1>{plan.name}</h1>
            <small>{plan.goal}</small>
          </div>
          <div>
            <Px t={fmt.hours(plan.studied / 60)} m size={2} />
            <em>
              <Px t={`/${fmt.hours(plan.estimate)}`} m />
            </em>{' '}
            小时
          </div>
          <dl>
            <dt>期限</dt>
            <dd>
              {fmt.date(plan.due)}，还有 {diffDays(store.today, plan.due)} 天
            </dd>
            <dt>每天</dt>
            <dd>
              {fmt.minutes(plan.daily)}，{fmt.weekdays(plan.weekdays)}
            </dd>
            <dt>最近 14 天</dt>
            <dd>平均每天 {fmt.seconds(plan.average)}</dd>
          </dl>
          <PlanButtons plan={plan} />
        </header>
        <div className="atlas-in" style={{ width: M * unit }}>
          <div className="map-months">
            {months
              .filter((d) => column(world.lit) - column(d.from) > 40)
              .map((d) => (
                <small key={d.date} style={{ left: column(d.from) }}>
                  {Number(d.date.slice(5, 7))}月
                </small>
              ))}
            <small className="now" style={{ left: column(world.lit) }}>
              今天
            </small>
          </div>
          <WorldMap id={plan.id} block={block} />
          {plan.staged && (
            <div className="map-stages">
              {stages.map((s, i) => (
                <div
                  key={s.id}
                  style={{ width: (edges[i + 1] ?? M * unit) - edges[i] }}
                  className={s.state}
                >
                  <Stage world={world} stage={s} ahead={aheadOf(stages, i)} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      <Strip />
    </div>
  );
}

// ---------- 多计划 ----------
function PlanSide({ world }) {
  const { plan, stages } = world;
  return (
    <>
      <section>
        <div className="line">
          <Orb id={plan.id} />
          <b className="cut">{plan.name}</b>
        </div>
        {plan.goal && <p>{plan.goal}</p>}
        <dl>
          <dt>期限</dt>
          <dd>
            {fmt.date(plan.due)}，还有 {diffDays(store.today, plan.due)} 天
          </dd>
          <dt>每天</dt>
          <dd>{fmt.minutes(plan.daily)}</dd>
          <dt>学习日</dt>
          <dd>{fmt.weekdays(plan.weekdays)}</dd>
        </dl>
        <PlanButtons plan={plan} />
      </section>
      <section>
        <h2>最近 14 天</h2>
        <small className="dim">平均每天 {fmt.seconds(plan.average)}</small>
        <div className="recent">
          {plan.recent.map((d) => (
            <button
              key={d.date}
              type="button"
              className={d.date === ui.date && d.date !== store.today ? 'on' : ''}
              data-tip={`${fmt.date(d.date)}，${d.studied >= 60 ? `学了 ${fmt.seconds(d.studied)}` : d.target ? '没学' : '休息日'}`}
              onClick={() => set({ date: d.date })}
              onDoubleClick={() => set({ page: 'today', date: d.date })}
            >
              <DayPatch date={d.date} planId={plan.id} block={2} />
              <Px t={Number(d.date.slice(8))} />
            </button>
          ))}
        </div>
      </section>
      {plan.staged && (
        <section>
          <h2>阶段</h2>
          {stages.map((s, i) => (
            <Stage key={s.id} world={world} stage={s} ahead={aheadOf(stages, i)} />
          ))}
        </section>
      )}
    </>
  );
}

function MultiPlans() {
  const box = useRef(null);
  const size = useSize(box);
  const worlds = store.plans().map((p) => worldOf(p.id));
  const picked = worlds.find((w) => w.id === ui.plan) ?? worlds[0];
  const rows = worlds.reduce((sum, w) => sum + w.N, 0);
  const widest = Math.max(...worlds.map((w) => w.M));
  const block = size
    ? ([5, 4, 3, 2].find(
        (b) =>
          widest * b <= size[0] - 32 &&
          rows * b + worlds.length * (size[1] < 680 ? 42 : 50) <= size[1],
      ) ?? 2)
    : 2;
  return (
    <div className="columns">
      <div className={`atlas night ${size?.[1] < 680 ? 'tight' : ''}`} ref={box}>
        {worlds.map((world) => {
          const { plan } = world;
          const late = diffDays(plan.due, finishDate(plan, plan.left) ?? plan.due);
          return (
            <div
              key={world.id}
              className={`map-row ${world === picked ? 'on' : ''}`}
              onClick={() => set({ plan: world.id })}
              onContextMenu={(e) => {
                set({ plan: world.id });
                openMenu(e, [
                  ['开始', () => store.start(world.id)],
                  ['编辑计划', () => planPop({ currentTarget: e.target }, plan)],
                ]);
              }}
            >
              <div className="map-line">
                <b className="cut">{plan.name}</b>
                <span>
                  <Px t={fmt.hours(plan.studied / 60)} m />
                  <em>
                    <Px t={`/${fmt.hours(plan.estimate)}`} />
                  </em>
                </span>
                <small className="due">期限 {fmt.date(plan.due)}</small>
                <small className={late > 0 ? 'late' : ''}>
                  {late ? `照现在的速度${late > 0 ? '晚' : '早'} ${Math.abs(late)} 天` : '正好赶上'}
                </small>
              </div>
              <WorldMap id={world.id} block={block} onPick={() => set({ plan: world.id })} />
            </div>
          );
        })}
      </div>
      <Side>
        <PlanSide world={picked} />
      </Side>
    </div>
  );
}

export function PlansPage() {
  useData();
  return store.mode === 'multi' ? <MultiPlans /> : <SinglePlan />;
}
