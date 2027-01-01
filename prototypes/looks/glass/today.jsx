// 今天页两侧的面板：安排（多计划）、阶段（单计划）、学习记录、待办、没学够的和调整。
import { useState } from 'react';
import { Check, Pause, Play, Plus, Trash2, Undo2 } from 'lucide-react';
import { addDays, diffDays, fmt, store } from '../store.js';
import { IconButton, Mark, Ticks, openMenu, useData, useTick } from './ui.jsx';
import { Panel } from './panels.jsx';

const HOWS = { nextDay: '顺延', spread: '均分', split: '拆分' };
export const STATUS = {
  rest: '休息日',
  studied: '休息日学了',
  future: '还没到',
  progress: '还没学完',
  done: '达标',
  overtime: '达标',
  missed: '没学够',
};

// ---------- 多计划：这一天各计划 ----------
export function DayPlans({ date, focus, onFocus, planMenu }) {
  useTick();
  const day = store.day(date);
  const t = store.timer();
  const isToday = date === store.today;
  const running = t.running ? t.planId : t.otherRunning?.id;
  return (
    <Panel
      id="plans"
      title={isToday ? '今天的安排' : `${fmt.dayName(date)}的安排`}
      note={<span className="num">{`${fmt.hm(day.studied / 60)} / ${fmt.hm(day.target)}`}</span>}
    >
      <ul className="rows plans" role="listbox" aria-label="计划">
        {day.entries.map((e) => {
          const on = isToday && running === e.planId;
          return (
            <li
              key={e.planId}
              role="option"
              tabIndex={focus === e.planId ? 0 : -1}
              aria-selected={focus === e.planId}
              data-rest={!e.target || undefined}
              onClick={() => onFocus(e.planId)}
              onDoubleClick={() => isToday && (on ? store.pause() : store.start(e.planId))}
              onContextMenu={(ev) => planMenu(ev, e.planId)}
            >
              <Mark id={e.planId} />
              <b>{e.plan.name}</b>
              <span className="num">
                {!e.target
                  ? e.studied
                    ? fmt.hm(e.studied / 60)
                    : '休息日'
                  : date > store.today
                    ? fmt.hm(e.target)
                    : e.left > 30
                      ? `${isToday ? '剩' : '差'} ${fmt.hm(Math.ceil(e.left / 60))}`
                      : e.extra >= 60
                        ? `+${fmt.hm(e.extra / 60)}`
                        : '达标'}
              </span>
              {isToday && (
                <IconButton
                  tip={on ? '暂停' : '开始'}
                  data-on={on || undefined}
                  onClick={(ev) => {
                    ev.stopPropagation();
                    if (on) store.pause();
                    else store.start(e.planId);
                  }}
                >
                  {on ? <Pause size={13} /> : <Play size={13} />}
                </IconButton>
              )}
              {e.target > 0 && (
                <Ticks studied={e.studied} target={e.target} tone={`var(--plan-${e.planId})`} />
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

// ---------- 单计划：阶段走到哪 ----------
/** 照最近 14 天的速度，part（一个阶段，或整个计划）哪天做完 */
export function forecast(plan, part = plan.current) {
  if (!part || !plan.average) return null;
  const days = Math.ceil((part.left * 60) / plan.average);
  const date = addDays(store.today, Math.max(0, days));
  return { date, late: part.due ? diffDays(part.due, date) : 0 };
}
export function lateText(late) {
  if (!late) return '正好赶上期限';
  return late > 0 ? `比期限晚 ${late} 天` : `比期限早 ${-late} 天`;
}

export function StageActions({ plan }) {
  const [form, setForm] = useState(false);
  const { current } = plan;
  const next = plan.stages.find((s) => s.state === 'upcoming');
  const [hours, setHours] = useState(20);
  const [due, setDue] = useState(current?.due ?? '');
  if (!current) return null;
  if (form)
    return (
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          store.extendStage(plan.id, Number(hours) * 60, due);
          setForm(false);
        }}
        onKeyDown={(e) => e.key === 'Escape' && setForm(false)}
      >
        <label>
          再加
          <input
            type="number"
            min="0"
            max="500"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            autoFocus
          />
          小时
        </label>
        <label>
          期限
          <input
            type="date"
            value={due}
            min={store.today}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        <div className="acts">
          <button type="submit">延长</button>
          <button type="button" className="quiet" onClick={() => setForm(false)}>
            取消
          </button>
        </div>
      </form>
    );
  return (
    <div className="acts">
      <button type="button" onClick={() => store.finishStage(plan.id)}>
        {next ? '完成，开始下一个' : '完成'}
      </button>
      <button type="button" className="quiet" onClick={() => setForm(true)}>
        延长
      </button>
    </div>
  );
}

export function StagesPanel({ plan }) {
  useData();
  const ahead = forecast(plan);
  return (
    <Panel id="stages" title="阶段" brief={<span className="num">{plan.current?.name}</span>}>
      <ol className="stages">
        {plan.stages.map((s) => (
          <li key={s.id} data-state={s.state}>
            <div className="line">
              <b>{s.name}</b>
              <span className="num">
                {s.state === 'upcoming'
                  ? `${fmt.hours(s.estimate)} 小时`
                  : `${fmt.hours(s.studied / 60)} / ${fmt.hours(s.estimate)}`}
              </span>
            </div>
            <div className="meter">
              <i style={{ width: `${Math.min(1, s.progress) * 100}%` }} />
            </div>
            <p>
              {s.state === 'done' && `${fmt.date(s.start)} – ${fmt.date(s.end)}`}
              {s.state === 'upcoming' && (s.start ? `${fmt.dayName(s.start)}开始` : '还没开始')}
              {s.state === 'current' && `${s.goal}`}
            </p>
            {s.state === 'current' && (
              <>
                <dl className="facts">
                  <div>
                    <dt>期限</dt>
                    <dd>{s.due ? `${fmt.date(s.due)}，还有 ${s.daysLeft} 天` : '没有设'}</dd>
                  </div>
                  {ahead && (
                    <div>
                      <dt>照现在的速度</dt>
                      <dd>
                        {fmt.date(ahead.date)}做完{s.due && <small>{lateText(ahead.late)}</small>}
                      </dd>
                    </div>
                  )}
                </dl>
                <StageActions plan={plan} />
              </>
            )}
          </li>
        ))}
      </ol>
    </Panel>
  );
}

// ---------- 学习记录 ----------
const toMinute = (text) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};
export function RecordsPanel({ date, single }) {
  useTick();
  const day = store.day(date);
  const [picked, setPicked] = useState(null);
  const [adding, setAdding] = useState(false);
  const future = date > store.today;
  const plans = store.plans();
  const remove = (s) => s.open || store.removeSession(s.id);
  const verdict = future ? '' : date === store.today ? '' : STATUS[day.status];
  return (
    <Panel
      id="records"
      title={date === store.today ? '学习记录' : `${fmt.dayName(date)}的记录`}
      note={<span className="num">{verdict}</span>}
      tools={
        !future && (
          <IconButton tip="补录" onClick={() => setAdding(!adding)} aria-pressed={adding}>
            <Plus size={14} />
          </IconButton>
        )
      }
    >
      {adding && (
        <form
          className="inline"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const [from, to] = [toMinute(data.get('from')), toMinute(data.get('to'))];
            if (to <= from) return;
            store.addSession(date, Number(data.get('plan') ?? plans[0].id), from, to);
            setAdding(false);
          }}
          onKeyDown={(e) => e.key === 'Escape' && setAdding(false)}
        >
          <label>
            <input type="time" name="from" defaultValue="12:30" required autoFocus /> 到{' '}
            <input type="time" name="to" defaultValue="13:00" required />
          </label>
          {!single && (
            <select name="plan" aria-label="计划">
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <div className="acts">
            <button type="submit">补录</button>
            <button type="button" className="quiet" onClick={() => setAdding(false)}>
              取消
            </button>
          </div>
        </form>
      )}
      <DayBar day={day} now={date === store.today ? store.now().minute : null} />
      {day.sessions.length ? (
        <ul className="rows records" role="listbox" aria-label="学习记录">
          {day.sessions.map((s) => (
            <li
              key={s.id}
              role="option"
              tabIndex={0}
              aria-selected={picked === s.id}
              onClick={() => setPicked(s.id)}
              onKeyDown={(e) => e.key === 'Delete' && remove(s)}
              onContextMenu={(e) => {
                setPicked(s.id);
                openMenu(e, [
                  { label: '删除这条记录', hint: 'Delete', run: () => remove(s), disabled: s.open },
                ]);
              }}
            >
              {!single && <Mark id={s.planId} size={14} />}
              <span className="num span">
                {fmt.time(s.from)} – {s.open ? '现在' : fmt.time(s.to)}
              </span>
              <span className="what">{s.note || (s.source === 'manual' ? '补录' : '')}</span>
              <span className="num" data-now={s.open || undefined}>
                {fmt.hm(Math.floor(s.to - s.from + 0.001))}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="none">
          {!future ? '没有记录' : day.target ? `目标 ${fmt.minutes(day.target)}` : '休息日'}
        </p>
      )}
      {!future && day.sessions.length > 0 && (
        <p className="sum">
          <span>合计</span>
          <span className="num">
            {fmt.seconds(day.studied)}
            {day.target > 0 && <small> / {fmt.hm(day.target)}</small>}
          </span>
        </p>
      )}
    </Panel>
  );
}
/** 这一天的 6 点到 24 点，学过的时段 */
function DayBar({ day, now }) {
  const at = (m) => `${Math.max(0, ((m - 360) / 1080) * 100)}%`;
  return (
    <div className="daybar" aria-hidden="true">
      <div>
        {day.sessions.map((s) => (
          <i
            key={s.id}
            style={{
              left: at(s.from),
              width: `${((s.to - s.from) / 1080) * 100}%`,
              background: `var(--plan-${s.planId})`,
            }}
          />
        ))}
        {now !== null && <b style={{ left: at(now) }} />}
      </div>
      {[6, 12, 18, 24].map((h) => (
        <span key={h} style={{ left: at(h * 60) }}>
          {h}
        </span>
      ))}
    </div>
  );
}

// ---------- 待办 ----------
export function TodosPanel({ date, single }) {
  useData();
  const { todos } = store.day(date);
  const [picked, setPicked] = useState(null);
  const [editing, setEditing] = useState(null);
  const left = todos.filter((t) => !t.done).length;
  return (
    <Panel
      id="todos"
      title="待办"
      note={
        <span className="num">
          {todos.length ? `${todos.length - left} / ${todos.length}` : ''}
        </span>
      }
    >
      <ul className="rows todos" role="listbox" aria-label="待办">
        {todos.map((t) => (
          <li
            key={t.id}
            role="option"
            tabIndex={0}
            aria-selected={picked === t.id}
            data-done={t.done || undefined}
            onClick={() => setPicked(t.id)}
            onDoubleClick={() => setEditing(t.id)}
            onKeyDown={(e) => {
              if (e.target !== e.currentTarget) return;
              if (e.key === 'Delete') store.removeTodo(t.id);
              else if (e.key === 'F2') setEditing(t.id);
              else if (e.key === 'Enter') store.updateTodo(t.id, { done: !t.done });
            }}
            onContextMenu={(e) => {
              setPicked(t.id);
              openMenu(e, [
                {
                  label: t.done ? '标成没做' : '标成做完',
                  hint: 'Enter',
                  run: () => store.updateTodo(t.id, { done: !t.done }),
                },
                { label: '改名', hint: 'F2', run: () => setEditing(t.id) },
                '-',
                { label: '删除', hint: 'Delete', run: () => store.removeTodo(t.id) },
              ]);
            }}
          >
            <button
              type="button"
              className="tick"
              role="checkbox"
              aria-checked={t.done}
              aria-label={t.title}
              onClick={() => store.updateTodo(t.id, { done: !t.done })}
            >
              {t.done && <Check size={11} strokeWidth={3} />}
            </button>
            {editing === t.id ? (
              <input
                defaultValue={t.title}
                autoFocus
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  if (e.target.value.trim())
                    store.updateTodo(t.id, { title: e.target.value.trim() });
                  setEditing(null);
                }}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Escape') e.currentTarget.value = t.title;
                  if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
                }}
              />
            ) : (
              <span className="what">{t.title}</span>
            )}
            {!single && t.plan && <Mark id={t.planId} size={14} />}
            <IconButton tip="删除" onClick={() => store.removeTodo(t.id)}>
              <Trash2 size={13} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          const input = e.currentTarget.elements.title;
          if (input.value.trim())
            store.addTodo(
              date,
              input.value.trim(),
              single ? store.plans()[0].id : store.timer().planId,
            );
          input.value = '';
        }}
      >
        <Plus size={13} />
        <input name="title" placeholder="加一条待办" autoComplete="off" />
      </form>
    </Panel>
  );
}

// ---------- 没学够的、调整记录 ----------
/** 拆分：自己定后面几天各补多少 */
function Split({ item, plan, onDone }) {
  const days = [];
  for (let d = addDays(store.today, 1); days.length < 4 && d <= plan.due; d = addDays(d, 1))
    if (store.day(d).entries.find((e) => e.planId === plan.id)?.target) days.push(d);
  const [minutes, setMinutes] = useState(() => days.map((_, i) => (i ? 0 : item.minutes)));
  const rest = item.minutes - minutes.reduce((a, b) => a + b, 0);
  return (
    <form
      className="inline split"
      onSubmit={(e) => {
        e.preventDefault();
        if (!rest)
          store.arrange(
            item.id,
            days.map((date, i) => ({ date, minutes: minutes[i] })).filter((x) => x.minutes),
          );
      }}
      onKeyDown={(e) => e.key === 'Escape' && onDone()}
    >
      {days.map((d, i) => (
        <label key={d}>
          {fmt.weekdayShort(d)} {fmt.date(d)}
          <input
            type="number"
            min="0"
            max={item.minutes}
            step="5"
            value={minutes[i]}
            onChange={(e) =>
              setMinutes(minutes.map((m, k) => (k === i ? Number(e.target.value) : m)))
            }
          />
          分钟
        </label>
      ))}
      <div className="acts">
        <button type="submit" disabled={rest !== 0}>
          拆分
        </button>
        <button type="button" className="quiet" onClick={onDone}>
          取消
        </button>
        {rest !== 0 && <small>{rest > 0 ? `还差 ${rest} 分钟` : `多了 ${-rest} 分钟`}</small>}
      </div>
    </form>
  );
}

export function AdjustPanel({ date, single, onDay }) {
  useData();
  const pending = store.pending();
  const day = store.day(date);
  const plans = store.plans();
  const [split, setSplit] = useState(null);
  const total = pending.reduce((sum, p) => sum + p.minutes, 0);
  const name = (id) => plans.find((p) => p.id === id)?.name;
  return (
    <Panel
      id="adjust"
      title="没学够和调整"
      brief={
        <span className="num" data-hot={total > 0 || undefined}>
          {total ? `差 ${total} 分钟` : ''}
        </span>
      }
    >
      {pending.map((p) => (
        <div className="owed" key={p.id}>
          <p>
            {!single && <Mark id={p.planId} size={14} />}
            <button type="button" className="link" onClick={() => onDay(p.date, p.planId)}>
              {fmt.dayName(p.date)}
            </button>
            没学够 <b className="num">{p.minutes} 分钟</b>
          </p>
          {split === p.id ? (
            <Split
              item={p}
              plan={plans.find((x) => x.id === p.planId)}
              onDone={() => setSplit(null)}
            />
          ) : (
            <div className="acts">
              <button
                type="button"
                onClick={() => store.arrange(p.id, 'spread')}
                data-tip="分到后面 5 个学习日"
              >
                均分
              </button>
              <button
                type="button"
                onClick={() => store.arrange(p.id, 'nextDay')}
                data-tip="加到下一个学习日"
              >
                顺延
              </button>
              <button type="button" onClick={() => setSplit(p.id)} data-tip="自己定每天补多少">
                拆分
              </button>
            </div>
          )}
        </div>
      ))}
      {day.adjustments.map((a) => (
        <div className="moved" key={a.id}>
          <p>
            {!single && <Mark id={a.planId} size={14} />}
            <span className="sr">{name(a.planId)}</span>
            {a.from === date
              ? `调出 ${a.items.reduce((sum, i) => sum + i.minutes, 0)} 分钟，${HOWS[a.mode]}`
              : `从${fmt.date(a.from)}调入 ${a.items.find((i) => i.date === date).minutes} 分钟`}
          </p>
          <IconButton tip="撤销调整" onClick={() => store.undoAdjustment(a.id)}>
            <Undo2 size={13} />
          </IconButton>
        </div>
      ))}
      {!pending.length && !day.adjustments.length && (
        <p className="none">{fmt.dayName(date)}没有调整</p>
      )}
    </Panel>
  );
}
