// 某一天的几栏：今天的安排或阶段、学习记录、待办、没学够和调整
import { useEffect, useRef, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { addDays, diffDays, fmt, range, store } from '../store.js';
import { inkOf } from './crops.js';
import {
  Crop,
  Icon,
  Strip,
  closeLayer,
  finishOn,
  hours,
  openBeside,
  openMenu,
  paceText,
  pick,
  useStore,
} from './ui.jsx';

const single = store.mode === 'single';
/** 行可以点中（拿到焦点），按 Delete 删掉 */
const removable = (remove) => ({
  tabIndex: 0,
  onKeyDown: (e) => {
    if (e.key === 'Delete' && e.target === e.currentTarget) remove();
  },
});

// ---------- 多计划：今天的安排 ----------
export function Arrangement({ date, on }) {
  useStore(true);
  const day = store.day(date);
  const t = store.timer();
  return (
    <section>
      <header>
        <h3>{date === store.today ? '今天的安排' : `${fmt.dayName(date)}的安排`}</h3>
        <span>
          {date > store.today ? '' : `${fmt.hm(day.studied / 60)} / `}
          {fmt.hm(day.target)}
        </span>
      </header>
      <ul className="rows">
        {store.plans().map((p) => {
          const e = pick(day, p.id);
          const active = date === store.today && t.planId === p.id;
          return (
            <li
              key={p.id}
              tabIndex={0}
              className="plan"
              data-on={active || undefined}
              onClick={() => store.select(p.id)}
              onDoubleClick={() => on.run(p.id, false)}
              onKeyDown={(ev) => ev.key === 'Enter' && on.run(p.id, active && t.running)}
              onContextMenu={(ev) => on.planMenu(ev, p.id)}
            >
              <Crop id={p.id} />
              <b>{p.name}</b>
              <span>
                {!e?.target && !e?.studied
                  ? '休息日'
                  : date > store.today
                    ? fmt.hm(e.target)
                    : e.target
                      ? `${fmt.hm(e.studied / 60)} / ${fmt.hm(e.target)}`
                      : fmt.hm(e.studied / 60)}
              </span>
              {e?.target > 0 && (
                <Strip
                  value={e.studied / 60 / e.target}
                  ink={inkOf(p.id)}
                  short={date < store.today && e.pending > 0}
                />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ---------- 单计划：阶段走到哪 ----------
export function Stages({ picked, on, full }) {
  useStore();
  const plan = store.plan(store.plans()[0].id);
  const current = plan.stages.find((s) => s.id === picked) ?? plan.current ?? plan.stages.at(-1);
  if (!plan.staged) return <Facts />;
  return (
    <section>
      <header>
        <h3>阶段</h3>
        {full ? (
          current.state === 'current' && <StageActions plan={plan} stage={current} />
        ) : (
          <span>{hours(plan.studied, plan.estimate)}</span>
        )}
      </header>
      <ul className="rows">
        {plan.stages.map((s) => (
          <li
            key={s.id}
            tabIndex={0}
            className="stage"
            data-on={s.id === current.id || undefined}
            onClick={() => on.stage(s.id)}
            onKeyDown={(e) => e.key === 'Enter' && on.stage(s.id)}
          >
            <b>{s.name}</b>
            <span>
              {s.state === 'upcoming'
                ? `${fmt.hours(s.estimate)} 小时`
                : hours(s.studied, s.estimate)}
            </span>
            <Strip value={s.progress} ink={s.state === 'done' ? '#e8b04a' : '#98b850'} />
          </li>
        ))}
      </ul>
      <StageNote plan={plan} stage={current} />
    </section>
  );
}
/** 选中的阶段：做成什么、什么时候做完、能做的事 */
function StageNote({ plan, stage }) {
  const pace = finishOn(stage.left, plan.average);
  return (
    <div className="note">
      <p>{stage.goal}</p>
      {stage.state === 'done' && (
        <p>
          {fmt.date(stage.start)}到{fmt.date(stage.end)}
          {stage.due && diffDays(stage.due, stage.end)
            ? `，比期限${stage.end > stage.due ? '晚' : '早'} ${Math.abs(diffDays(stage.due, stage.end))} 天`
            : ''}
        </p>
      )}
      {stage.state === 'current' && (
        <p>
          还剩 {fmt.hours(stage.left)} 小时，
          {stage.start > store.today ? '明天开始' : `照现在的速度 ${paceText(pace, stage.due)}`}
        </p>
      )}
      {stage.state === 'upcoming' && <p>前一个做完就开始</p>}
    </div>
  );
}
export const StageActions = ({ plan, stage }) => {
  const i = plan.stages.findIndex((s) => s.id === stage.id);
  return (
    <div className="acts">
      <button disabled={stage.start > store.today} onClick={() => store.finishStage(plan.id)}>
        {plan.stages[i + 1] ? '完成，开始下一个' : '完成'}
      </button>
      <button onClick={(e) => openBeside(e, <ExtendForm plan={plan} stage={stage} />)}>延长</button>
    </div>
  );
};
function ExtendForm({ plan, stage }) {
  const [more, setMore] = useState(10);
  const [due, setDue] = useState(stage.due ?? '');
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        store.extendStage(plan.id, Number(more) * 60, due || undefined);
        closeLayer();
      }}
    >
      <h3>延长{plan.staged ? `「${stage.name}」` : ''}</h3>
      <label>
        多学几小时{' '}
        <input
          type="number"
          min="0"
          max="500"
          value={more}
          onChange={(e) => setMore(e.target.value)}
        />
      </label>
      <label>
        期限{' '}
        <input type="date" min={store.today} value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <div className="acts">
        <button className="main">延长</button>
        <button type="button" onClick={closeLayer}>
          取消
        </button>
      </div>
    </form>
  );
}
export function Facts() {
  useStore();
  const plan = store.plan(store.plans()[0].id);
  const pace = finishOn(plan.left, plan.average);
  return (
    <section>
      <header>
        <h3>计划</h3>
        <span>{fmt.percent(plan.progress)}</span>
      </header>
      <p className="lead">{plan.goal}</p>
      <dl>
        <dt>累计</dt>
        <dd>{hours(plan.studied, plan.estimate)}</dd>
        <dt>期限</dt>
        <dd>
          {fmt.date(plan.due)}，还有 {diffDays(store.today, plan.due)} 天
        </dd>
        <dt>每天</dt>
        <dd>
          {fmt.minutes(plan.daily)}，{fmt.weekdays(plan.weekdays)}
        </dd>
      </dl>
      <p className="lead dim">照现在的速度 {paceText(pace, plan.due)}</p>
    </section>
  );
}

// ---------- 学习记录 ----------
export function Records({ date }) {
  useStore(date === store.today);
  const day = store.day(date);
  return (
    <section>
      <header>
        <h3>学习记录</h3>
        <span>{day.studied ? fmt.hm(day.studied / 60) : ''}</span>
        {date <= store.today && (
          <Icon as={Plus} tip="补录" onClick={(e) => openBeside(e, <RecordForm date={date} />)} />
        )}
      </header>
      <ul className="rows">
        {day.sessions.map((s) => {
          const remove = () => store.removeSession(s.id);
          return (
            <li
              key={s.id}
              {...removable(remove)}
              className="record"
              data-open={s.open || undefined}
              data-tip={single ? undefined : s.plan.name}
              onContextMenu={(e) =>
                openMenu(e, [{ label: '删除这段记录', key: 'Delete', off: s.open, run: remove }])
              }
            >
              <time>
                {fmt.time(s.from)}–{s.open && store.timer().running ? '现在' : fmt.time(s.to)}
              </time>
              {!single && <Crop id={s.planId} />}
              <span data-name={!s.note || undefined}>
                {[s.source === 'manual' && '补录', s.note].filter(Boolean).join('，') ||
                  (single ? '' : s.plan.name)}
              </span>
              <b>{fmt.hm(s.to - s.from)}</b>
            </li>
          );
        })}
        {day.corrections.map((c) => (
          <li key={c.id} {...removable(() => store.removeCorrection(c.id))} className="record">
            <time>手动修正</time>
            {!single && <Crop id={c.planId} />}
            <span />
            <b>
              {c.seconds < 0 ? '−' : '+'}
              {fmt.clock(c.seconds)}
            </b>
            <Icon
              as={X}
              tip="撤掉"
              className="quiet"
              onClick={() => store.removeCorrection(c.id)}
            />
          </li>
        ))}
        {!day.sessions.length && !day.corrections.length && (
          <li className="none">{date > store.today ? '还没到这一天' : '没有记录'}</li>
        )}
      </ul>
    </section>
  );
}
function RecordForm({ date }) {
  const plans = store.plans().filter((p) => date >= p.start);
  const [planId, setPlan] = useState(date === store.today ? store.timer().planId : plans[0]?.id);
  const [from, setFrom] = useState('20:00');
  const [to, setTo] = useState('20:30');
  const at = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const late = date === store.today && at(to) > store.now().minute;
  const wrong =
    !from || !to
      ? '填上起止时间'
      : at(to) <= at(from)
        ? '结束要晚于开始'
        : late
          ? '还没到这个时间'
          : '';
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (wrong) return;
        store.addSession(date, planId, at(from), at(to));
        closeLayer();
      }}
    >
      <h3>补录到{fmt.dayName(date)}</h3>
      {!single && (
        <label>
          计划
          <select value={planId} onChange={(e) => setPlan(Number(e.target.value))}>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        从 <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label>
        到 <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
      </label>
      <div className="acts">
        <button className="main" disabled={!!wrong}>
          补录
        </button>
        <small>{wrong || fmt.minutes(at(to) - at(from))}</small>
      </div>
    </form>
  );
}

// ---------- 待办 ----------
export function Todos({ date }) {
  useStore();
  const { todos } = store.day(date);
  const [editing, setEditing] = useState(null);
  const [text, setText] = useState('');
  return (
    <section>
      <header>
        <h3>待办</h3>
        <span>{todos.length ? `${todos.filter((t) => t.done).length} / ${todos.length}` : ''}</span>
      </header>
      <ul className="rows">
        {todos.map((t) => {
          const remove = () => store.removeTodo(t.id);
          const edit = () => setEditing(t.id);
          return (
            <li
              key={t.id}
              {...removable(remove)}
              className="todo"
              data-done={t.done || undefined}
              onDoubleClick={edit}
              onContextMenu={(e) =>
                openMenu(e, [
                  {
                    label: t.done ? '改成没做' : '勾掉',
                    run: () => store.updateTodo(t.id, { done: !t.done }),
                  },
                  { label: '改名', run: edit },
                  '-',
                  { label: '删除', key: 'Delete', run: remove },
                ])
              }
            >
              <button
                className="check"
                role="checkbox"
                aria-checked={t.done}
                aria-label={t.title}
                onDoubleClick={(e) => e.stopPropagation()}
                onClick={() => store.updateTodo(t.id, { done: !t.done })}
              >
                {t.done && <Check size={12} strokeWidth={3} />}
              </button>
              {editing === t.id ? (
                <Rename
                  value={t.title}
                  done={(v) => {
                    if (v) store.updateTodo(t.id, { title: v });
                    setEditing(null);
                  }}
                />
              ) : (
                <span>{t.title}</span>
              )}
              {!single && t.plan && <Crop id={t.plan.id} />}
              <Icon as={X} tip="删除" className="quiet" onClick={remove} />
            </li>
          );
        })}
      </ul>
      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          store.addTodo(date, text.trim(), single ? store.plans()[0].id : null);
          setText('');
        }}
      >
        <input
          value={text}
          placeholder="加一条待办"
          aria-label="加一条待办"
          onChange={(e) => setText(e.target.value)}
        />
      </form>
    </section>
  );
}
function Rename({ value, done }) {
  const box = useRef(null);
  useEffect(() => box.current.select(), []);
  return (
    <input
      ref={box}
      defaultValue={value}
      aria-label="改名"
      onBlur={(e) => done(e.target.value.trim())}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Enter') e.target.blur();
        if (e.key === 'Escape') done('');
      }}
    />
  );
}

// ---------- 没学够和调整 ----------
/** 和这天有关的调整；看今天时，把最近做的、还影响后面日子的也列出来，方便撤销 */
const adjustmentsOf = (date) => {
  const list =
    date === store.today
      ? range(addDays(date, -7), date).flatMap((d) =>
          store.day(d).adjustments.filter((a) => d === date || a.items.some((i) => i.date >= date)),
        )
      : store.day(date).adjustments;
  return [...new Set(list)];
};
export const hasArrange = (date) => store.pending().length > 0 || adjustmentsOf(date).length > 0;
export function Arrange({ date }) {
  useStore();
  const pending = store.pending();
  const adjustments = adjustmentsOf(date);
  return (
    <section>
      <header>
        <h3>{pending.length ? '没学够' : '调整'}</h3>
      </header>
      <ul className="rows loose">
        {pending.map((p) => (
          <li key={p.id}>
            <p>
              {fmt.dayName(p.date)}少学 <b>{fmt.minutes(p.minutes)}</b>
              {!single && (
                <small>
                  <Crop id={p.planId} />
                  {p.planName}
                </small>
              )}
            </p>
            <ArrangeActs item={p} />
          </li>
        ))}
        {adjustments.map((a) => (
          <li key={a.id}>
            <p>
              {single ? '' : `${store.plan(a.planId).name}，`}
              {moveText(a)}
            </p>
            <div className="acts">
              <button onClick={() => store.undoAdjustment(a.id)}>撤销</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
const moveText = ({ from, mode, items }) => {
  const sum = items.reduce((s, i) => s + i.minutes, 0);
  const to = {
    nextDay: `顺延到${fmt.dayName(items[0].date)}`,
    spread: `均分到后面 ${items.length} 天`,
    split: `拆到 ${items.length} 天`,
  }[mode];
  return `${fmt.dayName(from)}少学的 ${fmt.minutes(sum)}${to}`;
};
export const ArrangeActs = ({ item }) => (
  <div className="acts">
    <button
      data-tip="分到后面 5 个学习日"
      onClick={() => (closeLayer(), store.arrange(item.id, 'spread'))}
    >
      均分
    </button>
    <button
      data-tip="加到下一个学习日"
      onClick={() => (closeLayer(), store.arrange(item.id, 'nextDay'))}
    >
      顺延
    </button>
    <button onClick={(e) => openBeside(e, <SplitForm item={item} />)}>拆分</button>
  </div>
);
function SplitForm({ item }) {
  const plan = store.plan(item.planId);
  const days = range(addDays(store.today, 1), addDays(store.today, 30))
    .filter((d) => pick(store.day(d), plan.id)?.target)
    .slice(0, 5);
  const [parts, setParts] = useState(() => days.map((_, i) => (i ? 0 : item.minutes)));
  const rest = item.minutes - parts.reduce((a, b) => a + b, 0);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (rest) return;
        store.arrange(
          item.id,
          days.map((date, i) => ({ date, minutes: parts[i] })).filter((v) => v.minutes),
        );
        closeLayer();
      }}
    >
      <h3>{fmt.minutes(item.minutes)}拆到哪几天</h3>
      {days.map((d, i) => (
        <label key={d}>
          {fmt.dayName(d)} {fmt.weekdayShort(d)}
          <input
            type="number"
            min="0"
            max={item.minutes}
            step="5"
            value={parts[i]}
            onChange={(e) =>
              setParts(parts.map((v, k) => (k === i ? Math.max(0, Number(e.target.value)) : v)))
            }
          />
        </label>
      ))}
      <div className="acts">
        <button className="main" disabled={rest !== 0}>
          拆分
        </button>
        <small>
          {rest > 0 ? `还有 ${rest} 分钟没分` : rest < 0 ? `多分了 ${-rest} 分钟` : '正好分完'}
        </small>
      </div>
    </form>
  );
}
