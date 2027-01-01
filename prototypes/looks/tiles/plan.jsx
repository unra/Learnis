// 计划页的窗格。单计划：每个阶段一块，宽窄是它的预估时长；多计划：一张表，选中的在右边看细节。
import { useState } from 'react';
import { addDays, diffDays, fmt, range, store, weekdayOf } from '../store.js';
import { against, forecast, nearDate } from './journey.jsx';
import { Button, colorOf, useTick, useUi } from './ui.jsx';

const single = store.mode === 'single';

/** 一格 5 小时，和计时器一格 5 分钟是同一种画法 */
function HourMeter({ studied, estimate }) {
  const count = Math.max(1, Math.round(estimate / 300));
  const done = studied / 60 / 300;
  return (
    <div className="meter hours" data-tip={`已学 ${fmt.hours(studied / 60)} 小时\n一格 5 小时`}>
      {Array.from({ length: count }, (_, i) => (
        <i key={i} style={{ '--full': Math.min(1, Math.max(0, done - i)) }} />
      ))}
    </div>
  );
}

function StageActions({ plan, stage }) {
  const ui = useUi();
  const next = plan.stages[plan.stages.findIndex((s) => s.id === stage.id) + 1];
  return (
    <span className="arrange">
      <Button
        kind={single ? 'main' : ''}
        onClick={(e) =>
          ui.pop(e, `完成「${stage.name}」`, (close) => (
            <div className="form">
              <p>{next ? `明天开始「${next.name}」。` : '这是最后一个阶段。'}</p>
              <div className="form-end">
                <span />
                <button
                  type="button"
                  className="btn main"
                  onClick={() => {
                    store.finishStage(plan.id);
                    close();
                  }}
                >
                  完成
                </button>
              </div>
            </div>
          ))
        }
      >
        {next ? '完成，开始下一个' : '完成'}
      </Button>
      <Button
        onClick={(e) =>
          ui.pop(e, `延长「${stage.name}」`, (close) => (
            <Extend plan={plan} stage={stage} close={close} />
          ))
        }
      >
        延长
      </Button>
    </span>
  );
}

function Extend({ plan, stage, close }) {
  const [hours, setHours] = useState(10);
  const [due, setDue] = useState(stage.due ?? plan.due);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        store.extendStage(plan.id, hours * 60, due);
        close();
      }}
    >
      <label>
        再加
        <span className="pair">
          <input
            type="number"
            min="0"
            max="500"
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          />{' '}
          小时
        </span>
      </label>
      <label>
        期限
        <input
          type="date"
          value={due}
          min={store.today}
          max={plan.due}
          onChange={(e) => setDue(e.target.value)}
        />
      </label>
      <div className="form-end">
        <span>一共 {fmt.hours(stage.estimate + hours * 60)} 小时</span>
        <button type="submit" className="btn main">
          延长
        </button>
      </div>
    </form>
  );
}

function stageDates(plan, s) {
  if (s.state === 'done')
    return `${fmt.date(s.start)}到${fmt.date(s.end)}，${against(s.due, s.end)}`;
  if (s.state === 'upcoming') return '还没开始';
  const from = s.start > store.today ? `${fmt.dayName(s.start)}开始` : `${fmt.date(s.start)}开始`;
  return s.due ? `${from}，期限 ${nearDate(s.due)}，还有 ${s.daysLeft} 天` : from;
}

/** 单计划：一个阶段一块 */
function Stage({ id }) {
  useTick();
  const plan = store.plan(1);
  const s = plan.stages.find((x) => x.id === id);
  const eta = s.state === 'current' && forecast(plan, s.left);
  return (
    <div className={`stage-pane is-${s.state}`}>
      <p className="about">{s.goal}</p>
      <p className="hours-line">
        <b>{fmt.hours(s.studied / 60)}</b>
        <span>/{fmt.hours(s.estimate)} 小时</span>
      </p>
      <HourMeter studied={s.studied} estimate={s.estimate} />
      <p className="line">{stageDates(plan, s)}</p>
      {eta && (
        <p className="line">
          照最近的速度，{nearDate(eta)}做完{s.due && `，${against(s.due, eta)}`}
        </p>
      )}
      {s.state === 'current' && <StageActions plan={plan} stage={s} />}
    </div>
  );
}

function About({ planId }) {
  useTick();
  const ui = useUi();
  const plan = store.plan(planId);
  const eta = forecast(plan, plan.left);
  const facts = [
    ['目标', plan.goal || '没写'],
    single && ['期限', `${fmt.date(plan.due)}，还有 ${diffDays(store.today, plan.due)} 天`],
    single && ['每天', fmt.minutes(plan.daily)],
    single && ['学习日', fmt.weekdays(plan.weekdays)],
    single && ['累计', `${fmt.hours(plan.studied / 60)} / ${fmt.hours(plan.estimate)} 小时`],
    ['最近 14 天', `平均每天 ${fmt.seconds(plan.average)}`],
    ['照这速度', eta ? `${fmt.date(eta)}做完` : '暂时算不出'],
    ['', against(plan.due, eta)],
  ].filter((row) => row && row[1]);
  return (
    <div className="about-pane">
      <dl>
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {!single && plan.staged && (
        <div className="stage-list">
          {plan.stages.map((s) => (
            <div
              key={s.id}
              className={`is-${s.state}`}
              data-tip={`${s.goal}\n${stageDates(plan, s)}`}
            >
              <span className="name">{s.name}</span>
              <span className="track" style={{ '--goal': 1, '--done': Math.min(1, s.progress) }} />
              <span className="ratio">
                {fmt.hours(s.studied / 60)}
                <i>/{fmt.hours(s.estimate)}</i>
              </span>
            </div>
          ))}
          {plan.current && <StageActions plan={plan} stage={plan.current} />}
        </div>
      )}
      <div className="about-end">
        <Button onClick={() => ui.openForm(planId)}>编辑</Button>
        {single && <Button onClick={() => ui.openForm('new')}>新建计划</Button>}
      </div>
    </div>
  );
}

/** 多计划的表：单击选中，画上的 14 天跟着换 */
function Plans() {
  useTick();
  const ui = useUi();
  const timer = store.timer();
  return (
    <div className="plans" role="grid">
      <div className="plans-head">
        <span>计划</span>
        <span>进度</span>
        <span>小时</span>
        <span>期限</span>
        <span>每天</span>
        <span className="wide">学习日</span>
        <span className="wide">照最近的速度</span>
      </div>
      {store.plans().map((p) => {
        const eta = forecast(p, p.left);
        const late = eta && eta > p.due;
        return (
          <div
            key={p.id}
            data-row
            tabIndex={-1}
            role="row"
            aria-selected={ui.plan === p.id}
            className="plans-row"
            style={{ '--plan': colorOf(p.id) }}
            onFocus={() => ui.setPlan(p.id)}
            onPointerDown={() => ui.setPlan(p.id)}
            onDoubleClick={() => ui.openForm(p.id)}
            onContextMenu={(e) =>
              ui.menu(e, [
                {
                  label: timer.running && timer.planId === p.id ? '正在计时' : '开始',
                  disabled: timer.running && timer.planId === p.id,
                  run: () => ui.start(p.id),
                },
                { label: '编辑', keys: '双击', run: () => ui.openForm(p.id) },
              ])
            }
          >
            <span className="name">
              <i className="swatch" />
              {p.name}
            </span>
            <span className="track" style={{ '--goal': 1, '--done': Math.min(1, p.progress) }} />
            <span>
              {fmt.hours(p.studied / 60)}
              <i>/{fmt.hours(p.estimate)}</i>
            </span>
            <span data-tip={fmt.date(p.due)}>
              {nearDate(p.due).replace(/^20/, '')} <i>{diffDays(store.today, p.due)} 天</i>
            </span>
            <span>{fmt.hm(p.daily)}</span>
            <span className="wide">{fmt.weekdays(p.weekdays)}</span>
            <span className={`wide ${late ? 'is-late' : ''}`}>
              {against(p.due, eta) || '暂时算不出'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** 新建、编辑：总时长分到期限内的每个学习日，边填边算。原型里不保存 */
function PlanForm({ planId }) {
  const ui = useUi();
  const old = planId === 'new' ? null : store.plan(planId);
  const [hours, setHours] = useState(old ? Math.round(old.estimate / 60) : 60);
  const [due, setDue] = useState(old?.due ?? addDays(store.today, 90));
  const [days, setDays] = useState(old?.weekdays ?? [0, 1, 2, 3, 4]);
  const rest = hours * 60 - (old ? old.studied / 60 : 0);
  const count =
    due > store.today
      ? range(addDays(store.today, 1), due).filter((d) => days.includes(weekdayOf(d))).length
      : 0;
  return (
    <form
      className="form plan-form"
      onSubmit={(e) => {
        e.preventDefault();
        ui.flash('原型里不保存');
        ui.openForm(null);
      }}
    >
      <label>
        名称
        <input defaultValue={old?.name} autoFocus required />
      </label>
      <label>
        目标
        <input defaultValue={old?.goal} />
      </label>
      <label>
        总时长
        <span className="pair">
          <input
            type="number"
            min="1"
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
          />{' '}
          小时
        </span>
      </label>
      <label>
        期限
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <div className="field">
        学习日
        <span className="days">
          {[...'一二三四五六日'].map((d, i) => (
            <button
              key={d}
              type="button"
              aria-pressed={days.includes(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() =>
                setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i].sort())
              }
            >
              {d}
            </button>
          ))}
        </span>
      </div>
      <p className="line">
        {count && rest > 0
          ? `${count} 个学习日，每天 ${fmt.minutes(Math.ceil(rest / count))}`
          : '期限内没有学习日'}
      </p>
      <div className="form-end">
        <button type="button" className="btn" onClick={() => ui.openForm(null)}>
          取消
        </button>
        <button type="submit" className="btn main">
          保存
        </button>
      </div>
    </form>
  );
}

export function planPanes(ui, spec) {
  const plan = store.plan(ui.plan);
  const color = colorOf(plan.id);
  const editing = ui.form !== null;
  const about = spec('about', [250, 150], [366, single ? 262 : plan.staged ? 300 : 176]);
  const panes = {
    about: {
      title: single ? '计划' : plan.name,
      color: single ? undefined : color,
      body: <About planId={plan.id} />,
      spec: { ...about, hidden: about.hidden || editing },
    },
    form: {
      title: ui.form === 'new' ? '新建计划' : '编辑计划',
      transient: true,
      body: editing && <PlanForm key={ui.form} planId={ui.form} />,
      spec: { ...spec('form', [250, 300], [366, 316]), hidden: !editing },
    },
  };
  if (single)
    for (const s of plan.stages)
      panes[`stage${s.id}`] = {
        title: s.name,
        color: s.state === 'current' ? color : undefined,
        note: { done: '做完了', current: '', upcoming: '' }[s.state],
        body: <Stage id={s.id} />,
        // 宽窄按预估时长分
        spec: spec(`stage${s.id}`, [150, 120], [150, 196], s.estimate),
      };
  else
    panes.plans = {
      title: '计划',
      tools: (
        <button
          type="button"
          data-tip="新建计划"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => ui.openForm('new')}
        >
          <svg viewBox="0 0 10 10">
            <path d="M5 1v8M1 5h8" />
          </svg>
        </button>
      ),
      body: <Plans />,
      spec: spec('plans', [500, 120], [900, 208]),
    };
  return panes;
}
