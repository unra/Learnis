// 「今天」页的窗格：计时、别的计划、学习记录、待办、调整。单计划的「进度」在 journey.jsx。
import { useState } from 'react';
import { addDays, diffDays, fmt, range, store, weekdayOf } from '../store.js';
import { reading, Readout } from './dial.jsx';
import { Button, colorOf, useTick, useUi } from './ui.jsx';

/** 一格 5 分钟。所有计划同一把尺子，长短就能直接比 */
const CELL = 5;
export function Meter({ entry, live }) {
  const count = Math.max(1, Math.ceil(entry.target / CELL));
  const done = entry.studied / 60 / CELL;
  // 学过目标后按目标的长度一轮一轮叠上去
  const lap = Math.floor(done / count);
  const at = done - lap * count;
  return (
    <div className="meter" data-tip={`已学 ${fmt.seconds(entry.studied)}\n一格 5 分钟`}>
      {Array.from({ length: count }, (_, i) => {
        const full = lap > 0 ? 1 : Math.min(1, Math.max(0, at - i));
        const extra = lap > 0 && i < at;
        return (
          <i
            key={i}
            className={`${i % 12 === 11 ? 'is-hour' : ''} ${extra ? 'is-extra' : ''} ${live && Math.floor(at) === i ? 'is-live' : ''}`}
            style={{ '--full': full }}
          />
        );
      })}
    </div>
  );
}

/** 正在学的那个计划：读数、开始暂停 */
export function Timer({ date }) {
  useTick();
  const ui = useUi();
  const timer = store.timer();
  if (date !== store.today) return <DayResult date={date} planId={timer.planId} big />;
  const mode = timer.target ? ui.readMode : 'done';
  const shown = reading(timer, mode);
  const stage = store.plan(timer.planId);
  const about = stage.staged ? stage.current : null;
  const say = timer.running
    ? `${fmt.time(timer.since)} 开始`
    : timer.otherRunning
      ? `${timer.otherRunning.name} 正在计时`
      : timer.studied
        ? '已暂停'
        : '还没开始';
  return (
    <div className={`timer ${timer.running ? 'is-running' : ''}`}>
      <p className="about">
        {about ? (
          <>
            <b>{about.name}</b> {about.goal}
          </>
        ) : (
          timer.plan.goal
        )}
      </p>
      <Readout entry={timer} mode={mode} key={timer.planId} />
      <Meter entry={timer} live={timer.running} />
      <p className="facts">
        <span>
          {timer.target ? `今天目标 ${fmt.minutes(timer.target)}` : '休息日'}
          {timer.incoming ? `，调入 ${timer.incoming} 分钟` : ''}
        </span>
        <span>{say}</span>
      </p>
      <div className="controls">
        <div className="switch" role="radiogroup" aria-label="读数">
          {[
            ['left', timer.extra ? '额外' : '剩余'],
            ['done', '已学'],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={mode === key}
              disabled={key === 'left' && !timer.target}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => ui.setReadMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <Button kind="main" onClick={ui.toggle}>
          {timer.running ? '暂停' : '开始'}
          <kbd>空格</kbd>
        </Button>
      </div>
      {shown.over && <span className="over">额外学习</span>}
    </div>
  );
}

/** 别的计划：还剩多少，一按就换过去 */
export function PlanSlot({ planId, date }) {
  useTick();
  const ui = useUi();
  if (date !== store.today) return <DayResult date={date} planId={planId} />;
  const entry = store.day(date).entries.find((e) => e.planId === planId);
  const running = store.timer().otherRunning?.id === planId;
  if (!entry.target && !entry.studied)
    return (
      <div className="slot is-rest">
        <span>休息日</span>
        <Button onClick={() => ui.start(planId)}>开始</Button>
      </div>
    );
  return (
    <div className="slot">
      <div className="slot-row">
        <span className={entry.left > 30 ? 'left' : 'left is-met'}>
          {entry.left > 30
            ? `剩 ${fmt.seconds(entry.left)}`
            : entry.extra >= 60
              ? `额外 ${fmt.seconds(entry.extra)}`
              : '今天学完了'}
        </span>
        <Button onClick={() => (running ? ui.pause() : ui.start(planId))}>
          {running ? '暂停' : '开始'}
        </Button>
      </div>
      <div className="slot-row">
        <Meter entry={entry} live={running} />
        <span className="ratio">
          {fmt.hm(entry.studied / 60)}
          <i>/{fmt.hm(entry.target)}</i>
        </span>
      </div>
    </div>
  );
}

/** 不是今天的日子：这个计划那天学得怎么样 */
function DayResult({ date, planId, big }) {
  const entry = store.day(date).entries.find((e) => e.planId === planId);
  const future = date > store.today;
  if (!entry || (!entry.target && !entry.studied))
    return (
      <div className="slot is-rest">
        <span>{entry ? '休息日' : '这天还没有这个计划'}</span>
      </div>
    );
  const say = future
    ? `目标 ${fmt.minutes(entry.target)}`
    : entry.left > 30
      ? `差 ${fmt.seconds(entry.left)}`
      : entry.extra >= 360
        ? `多学 ${fmt.seconds(entry.extra)}`
        : entry.target
          ? '达标'
          : '额外学习';
  const moved = entry.incoming
    ? `，调入 ${entry.incoming} 分钟`
    : entry.outgoing
      ? `，调出 ${entry.outgoing} 分钟`
      : '';
  const plan = store.plan(planId);
  const stage =
    plan.staged && plan.stages.find((s) => s.start && date >= s.start && (!s.end || date <= s.end));
  if (!big)
    return (
      <div className="slot">
        <div className="slot-row">
          <span className={entry.left > 30 && !future ? 'left' : 'left is-met'}>
            {say}
            {moved}
          </span>
        </div>
        <div className="slot-row">
          <Meter entry={entry} />
          {!future && (
            <span className="ratio">
              {fmt.hm(entry.studied / 60)}
              <i>/{fmt.hm(entry.target)}</i>
            </span>
          )}
        </div>
      </div>
    );
  return (
    <div className="timer is-past">
      <p className="about">
        {stage && <b>{stage.name}</b>} {(stage ?? entry.plan).goal}
      </p>
      <div className="readout">
        <div className="digits">
          {(future ? `${fmt.hm(entry.target)}:00` : clockOf(entry.studied))
            .split(':')
            .map((part, i) => (
              <span key={i} className="unit">
                {i > 0 && <i>:</i>}
                <span className="seg">{part}</span>
              </span>
            ))}
        </div>
      </div>
      <Meter entry={entry} />
      <p className="facts">
        <span>
          {future ? '还没到' : `目标 ${fmt.minutes(entry.target)}`}
          {moved}
        </span>
        <span>{say}</span>
      </p>
    </div>
  );
}
const clockOf = (seconds) => `${Math.floor(seconds / 3600)}:${fmt.clockFull(seconds).slice(3)}`;

// ---------- 学习记录 ----------
export function Records({ date }) {
  useTick();
  const ui = useUi();
  const day = store.day(date);
  const many = store.mode === 'multi';
  if (!day.sessions.length && !day.corrections.length)
    return <p className="empty">{date > store.today ? '还没到这天' : '还没有记录'}</p>;
  return (
    <ul className="rows">
      {day.sessions.map((s) => {
        const items = [
          { label: '删除', keys: 'Delete', run: () => store.removeSession(s.id), disabled: s.open },
        ];
        return (
          <li
            key={s.id}
            data-row
            tabIndex={-1}
            className={s.open ? 'is-open' : ''}
            style={{ '--plan': colorOf(s.planId) }}
            onContextMenu={(e) => ui.menu(e, items)}
            onKeyDown={(e) => e.key === 'Delete' && !s.open && store.removeSession(s.id)}
          >
            <span className="when">
              {fmt.time(s.from)}
              <span className="until">–{s.open ? <em>现在</em> : fmt.time(s.to)}</span>
            </span>
            <span className="what">
              {many && <i className="swatch" />}
              {many ? s.plan.name : ''}
              {s.note ? <small>{s.note}</small> : null}
              {s.source === 'manual' ? <small>补录</small> : null}
              {!many && s.open ? <small>正在计时</small> : null}
            </span>
            <span className="long">
              {s.to - s.from < 1 ? `${Math.floor((s.to - s.from) * 60)} 秒` : fmt.hm(s.to - s.from)}
            </span>
          </li>
        );
      })}
      {day.corrections.map((c) => (
        <li
          key={c.id}
          data-row
          tabIndex={-1}
          style={{ '--plan': colorOf(c.planId) }}
          onContextMenu={(e) =>
            ui.menu(e, [{ label: '删除', keys: 'Delete', run: () => store.removeCorrection(c.id) }])
          }
          onKeyDown={(e) => e.key === 'Delete' && store.removeCorrection(c.id)}
        >
          <span className="when">手动修正</span>
          <span className="what">
            {many && <i className="swatch" />}
            {many ? store.plan(c.planId).name : ''}
          </span>
          <span className="long">
            {c.seconds > 0 ? '+' : '−'}
            {fmt.clock(c.seconds)}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 补录的小表单 */
export function AddRecord({ date, close }) {
  const plans = store.plans();
  const [planId, setPlan] = useState(store.timer().planId);
  const [from, setFrom] = useState('12:00');
  const [to, setTo] = useState('12:30');
  const [note, setNote] = useState('');
  const minutes = (text) => {
    const [h, m] = text.split(':').map(Number);
    return h * 60 + m;
  };
  const long = minutes(to) - minutes(from);
  const late = date === store.today && minutes(to) > store.now().minute;
  const bad = !(long > 0) || late;
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (bad) return;
        store.addSession(date, planId, minutes(from), minutes(to), note.trim());
        close();
      }}
    >
      {plans.length > 1 && (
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
        时间
        <span className="pair">
          <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} />–
          <input type="time" value={to} onChange={(e) => setTo(e.target.value)} />
        </span>
      </label>
      <label>
        备注
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="form-end">
        <span>{late ? '还没到这个时间' : long > 0 ? fmt.minutes(long) : '结束要晚于开始'}</span>
        <button type="submit" className="btn main" disabled={bad}>
          补录
        </button>
      </div>
    </form>
  );
}

// ---------- 待办 ----------
export function Todos({ date }) {
  const ui = useUi();
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState('');
  const many = store.mode === 'multi';
  const list = store.day(date).todos;
  const menuOf = (t) => [
    {
      label: t.done ? '标为没做' : '标为做完',
      keys: 'Enter',
      run: () => store.updateTodo(t.id, { done: !t.done }),
    },
    { label: '改名', keys: 'F2', run: () => setEditing(t.id) },
    { label: '挪到明天', run: () => store.updateTodo(t.id, { date: addDays(date, 1) }) },
    ...(many
      ? [
          '-',
          ...store.plans().map((p) => ({
            label: p.name,
            checked: t.plan?.id === p.id,
            run: () => store.updateTodo(t.id, { planId: t.plan?.id === p.id ? null : p.id }),
          })),
        ]
      : []),
    '-',
    { label: '删除', keys: 'Delete', run: () => store.removeTodo(t.id) },
  ];
  const keys = (e, t) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Delete') store.removeTodo(t.id);
    if (e.key === 'F2') setEditing(t.id);
    if (e.key === 'Enter') store.updateTodo(t.id, { done: !t.done });
  };
  return (
    <div className="todos">
      <ul className="rows">
        {list.map((t) => (
          <li
            key={t.id}
            data-row
            tabIndex={-1}
            className={t.done ? 'is-done' : ''}
            style={{ '--plan': colorOf(t.plan?.id) }}
            onContextMenu={(e) => ui.menu(e, menuOf(t))}
            onKeyDown={(e) => keys(e, t)}
            onDoubleClick={() => setEditing(t.id)}
          >
            <button
              type="button"
              role="checkbox"
              aria-checked={t.done}
              aria-label={t.title}
              className="tick"
              onMouseDown={(e) => e.preventDefault()}
              onDoubleClick={(e) => e.stopPropagation()}
              onClick={() => store.updateTodo(t.id, { done: !t.done })}
            />
            {editing === t.id ? (
              <input
                autoFocus
                defaultValue={t.title}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  if (e.target.value.trim() && e.target.dataset.cancel !== '1')
                    store.updateTodo(t.id, { title: e.target.value.trim() });
                  setEditing(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') e.target.dataset.cancel = '1';
                  if (e.key === 'Escape' || e.key === 'Enter') e.target.blur();
                  e.stopPropagation();
                }}
              />
            ) : (
              <span className="what">{t.title}</span>
            )}
            {many && t.plan && <i className="swatch" data-tip={t.plan.name} />}
          </li>
        ))}
      </ul>
      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.trim()) store.addTodo(date, draft.trim(), many ? null : 1);
          setDraft('');
        }}
      >
        <span>+</span>
        <input
          value={draft}
          placeholder="加一件待办"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && e.target.blur()}
        />
      </form>
    </div>
  );
}

// ---------- 没学够的、调整记录 ----------
/** 前后三周里的全部调整，新的在前 */
export function allAdjustments() {
  const seen = new Map();
  for (const date of range(addDays(store.today, -14), addDays(store.today, 21)))
    for (const it of store.day(date).adjustments) seen.set(it.id, it);
  return [...seen.values()].reverse();
}

/** 均分 / 顺延 / 拆分 */
export function ArrangeButtons({ item }) {
  const ui = useUi();
  return (
    <span className="arrange">
      <Button tip="分到后面 5 个学习日" onClick={() => store.arrange(item.id, 'spread')}>
        均分
      </Button>
      <Button tip="全部加到下一个学习日" onClick={() => store.arrange(item.id, 'nextDay')}>
        顺延
      </Button>
      <Button
        tip="自己定每天加多少"
        onClick={(e) =>
          ui.pop(e, `拆分 ${item.minutes} 分钟`, (close) => <Split item={item} close={close} />)
        }
      >
        拆分
      </Button>
    </span>
  );
}

function Split({ item, close }) {
  const plan = store.plan(item.planId);
  const dates = range(addDays(store.today, 1), addDays(store.today, 21))
    .filter((d) => plan.weekdays.includes(weekdayOf(d)))
    .slice(0, 5);
  const [parts, setParts] = useState(() => dates.map((_, i) => (i ? 0 : item.minutes)));
  const rest = item.minutes - parts.reduce((a, b) => a + b, 0);
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (rest) return;
        store.arrange(
          item.id,
          dates.map((date, i) => ({ date, minutes: parts[i] })).filter((p) => p.minutes),
        );
        close();
      }}
    >
      {dates.map((date, i) => (
        <label key={date}>
          {shortDate(date)} {fmt.weekdayShort(date)}
          <span className="pair">
            <input
              type="number"
              min="0"
              max={item.minutes}
              step="5"
              value={parts[i]}
              onChange={(e) =>
                setParts(parts.map((v, n) => (n === i ? Math.max(0, Number(e.target.value)) : v)))
              }
            />
            分钟
          </span>
        </label>
      ))}
      <div className="form-end">
        <span>
          {rest > 0 ? `还有 ${rest} 分钟没分` : rest < 0 ? `多分了 ${-rest} 分钟` : '正好分完'}
        </span>
        <button type="submit" className="btn main" disabled={rest !== 0}>
          拆分
        </button>
      </div>
    </form>
  );
}

const HOW = { spread: '均分', nextDay: '顺延', split: '拆分' };
export function Adjust() {
  const ui = useUi();
  const many = store.mode === 'multi';
  const pending = store.pending();
  const done = allAdjustments();
  return (
    <div className="adjust">
      {pending.map((item) => (
        <div className="short" key={item.id} style={{ '--plan': colorOf(item.planId) }}>
          <p>
            {many && <i className="swatch" />}
            {shortDate(item.date)} {many && item.planName} <b>差 {fmt.minutes(item.minutes)}</b>
          </p>
          <ArrangeButtons item={item} />
        </div>
      ))}
      <ul className="rows">
        {done.map((it) => (
          <li
            key={it.id}
            data-row
            tabIndex={-1}
            style={{ '--plan': colorOf(it.planId) }}
            onContextMenu={(e) =>
              ui.menu(e, [
                { label: '撤销这次调整', keys: 'Delete', run: () => store.undoAdjustment(it.id) },
              ])
            }
            onKeyDown={(e) => e.key === 'Delete' && store.undoAdjustment(it.id)}
          >
            {many && <i className="swatch" data-tip={store.plan(it.planId).name} />}
            <span className="what">
              {shortDate(it.from)}→{shortDate(it.items[0].date)}
              <small>
                {HOW[it.mode]} {it.items.reduce((a, b) => a + b.minutes, 0)} 分钟
                {it.items.length > 1 ? `，${it.items.length} 天` : ''}
              </small>
            </span>
            <Button tip="撤销这次调整" onClick={() => store.undoAdjustment(it.id)}>
              撤销
            </Button>
          </li>
        ))}
      </ul>
      {!pending.length && !done.length && <p className="empty">没有要安排的</p>}
    </div>
  );
}
/** 12/21 */
export const shortDate = (date) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
export const daysTo = (date) => diffDays(store.today, date);
