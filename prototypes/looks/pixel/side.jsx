// 右侧栏：这一天的没学够、待办、学习记录、调整记录。
import { useEffect, useRef, useState } from 'react';
import { addDays, fmt, range, store, weekdayOf } from '../store.js';
import { patch, sheet } from './paint.js';
import { Button, Icon, Orb, Px, openMenu, openPop, set, snap, ui, useData } from './ui.jsx';
import { COLS, dayIn, worldOf } from './world.js';

const multi = store.mode === 'multi';
const STATUS = {
  rest: '休息日',
  studied: '休息日',
  future: '还没到',
  progress: '还没学完',
  done: '达标',
  overtime: '达标',
  missed: '没学够',
};
export const statusOf = (day) => STATUS[day.status];

/** 剪下来的一天：各计划各一片 */
export function DayPatch({ date, planId, block = 8 }) {
  const canvas = useRef(null);
  const world = worldOf(planId);
  const entry = store.day(date).entries.find((e) => e.planId === planId);
  const had = dayIn(world, date) ?? { from: world.lit, to: world.lit };
  const day = { from: had.from, to: had.to, target: entry?.target ?? 0 };
  const rows = Math.ceil(Math.max(day.to - day.from, day.target) / COLS);
  useEffect(() => {
    const out = sheet(canvas.current, COLS, Math.max(1, rows));
    patch(out, world, day, 0, 0, 0x33141414);
    out.show();
  });
  const size = snap(block);
  return <canvas ref={canvas} style={{ width: COLS * size, height: Math.max(1, rows) * size }} />;
}

/** 看的不是今天，或者在月历里：先说这一天怎么样 */
export function DayHead({ date, open }) {
  const day = store.day(date);
  const shown = day.entries.filter((e) => e.target || e.studied);
  return (
    <header className="day-head">
      <div className="day-title">
        <Px t={Number(date.slice(8))} m size={2} />
        <div>
          <b>{fmt.weekday(date)}</b>
          <small className={day.status === 'missed' ? 'warn' : 'dim'}>{statusOf(day)}</small>
        </div>
        {multi && (day.target > 0 || day.studied > 0) && (
          <span className="push">
            <Px
              t={`${date > store.today ? '' : `${fmt.hm(day.studied / 60)}/`}${fmt.hm(day.target)}`}
            />
          </span>
        )}
      </div>
      {shown.map((e) => (
        <div className="day-plan" key={e.planId}>
          <DayPatch date={date} planId={e.planId} block={multi ? 4 : 8} />
          <div>
            {multi && <b>{e.plan.name}</b>}
            {[
              ['已学', date <= store.today && e.studied / 60],
              ['目标', e.target],
              ['额外', e.extra >= 60 && e.extra / 60],
              ['调入', e.incoming],
              ['调出', e.outgoing],
            ].map(
              ([name, minutes]) =>
                (minutes > 0 || (name === '已学' && minutes === 0)) && (
                  <small key={name}>
                    {name} <Px t={fmt.hm(minutes)} />
                  </small>
                ),
            )}
          </div>
        </div>
      ))}
      {open && (
        <Button onClick={() => set({ page: 'today' })}>
          {date === store.today ? '回到今天' : '打开这天'}
        </Button>
      )}
    </header>
  );
}

// ---------- 没学够 ----------
function Split({ item }) {
  const plan = store.plan(item.planId);
  const days = range(addDays(store.today, 1), addDays(store.today, 14))
    .filter((d) => plan.weekdays.includes(weekdayOf(d)) && d <= plan.due)
    .slice(0, 5);
  const [minutes, setMinutes] = useState(() => days.map((_, i) => (i ? 0 : item.minutes)));
  const rest = item.minutes - minutes.reduce((a, b) => a + b, 0);
  const change = (i, n) => {
    const next = Math.max(0, Math.min(minutes[i] + rest, minutes[i] + n));
    setMinutes(minutes.map((m, j) => (j === i ? next : m)));
  };
  return (
    <>
      <h3>拆分 {fmt.minutes(item.minutes)}</h3>
      {days.map((date, i) => (
        <div className="row" key={date}>
          <span>
            {fmt.date(date)} <small className="dim">{fmt.weekdayShort(date)}</small>
          </span>
          <Button
            icon="min"
            kind="push"
            tip="少 5 分钟"
            disabled={!minutes[i]}
            onClick={() => change(i, -5)}
          />
          <span className="num">{minutes[i]}</span>
          <Button icon="plus" tip="多 5 分钟" disabled={!rest} onClick={() => change(i, 5)} />
        </div>
      ))}
      <div className="row">
        <small className="dim">{rest ? `还有 ${rest} 分钟没安排` : '都安排好了'}</small>
        <Button
          kind="main push"
          disabled={rest !== 0}
          onClick={() => {
            const items = days.map((date, i) => ({ date, minutes: minutes[i] }));
            store.arrange(
              item.id,
              items.filter((d) => d.minutes),
            );
            set({ pop: null });
          }}
        >
          安排
        </Button>
      </div>
    </>
  );
}

function Pending() {
  const list = store.pending();
  if (!list.length || ui.date !== store.today) return null;
  return (
    <section>
      <h2>没学够</h2>
      {list.map((item) => (
        <div className="pending" key={item.id}>
          <div className="line">
            {multi && <Orb id={item.planId} />}
            <span>{fmt.dayName(item.date)}</span>
            {multi && <span className="cut">{item.planName}</span>}
            <span className="push warn">少学 {fmt.minutes(item.minutes)}</span>
          </div>
          <div className="acts">
            <Button data-tip="分到后面 5 个学习日" onClick={() => store.arrange(item.id, 'spread')}>
              均分
            </Button>
            <Button data-tip="加到下一个学习日" onClick={() => store.arrange(item.id, 'nextDay')}>
              顺延
            </Button>
            <Button onClick={(e) => openPop(e, 264, <Split item={item} />)}>拆分</Button>
          </div>
        </div>
      ))}
    </section>
  );
}

// ---------- 待办 ----------
function Todo({ todo }) {
  const [editing, setEditing] = useState(false);
  const selected = ui.selected?.kind === 'todo' && ui.selected.id === todo.id;
  const pick = () => set({ selected: { kind: 'todo', id: todo.id } });
  const rename = (title) => {
    setEditing(false);
    if (title.trim() && title !== todo.title) store.updateTodo(todo.id, { title: title.trim() });
  };
  const menu = (e) => {
    pick();
    openMenu(e, [
      [todo.done ? '改成没做' : '做完了', () => store.updateTodo(todo.id, { done: !todo.done })],
      ['改名', () => setEditing(true), '双击'],
      ...(multi
        ? [
            null,
            ...store
              .plans()
              .map((p) => [
                `归到 ${p.name}`,
                todo.planId === p.id ? null : () => store.updateTodo(todo.id, { planId: p.id }),
              ]),
            ['不归计划', todo.planId ? () => store.updateTodo(todo.id, { planId: null }) : null],
          ]
        : []),
      null,
      ['删除', () => store.removeTodo(todo.id), 'Delete'],
    ]);
  };
  return (
    <div
      className={`item ${selected ? 'on' : ''} ${todo.done ? 'done' : ''}`}
      onClick={pick}
      onDoubleClick={() => setEditing(true)}
      onContextMenu={menu}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={todo.done}
        aria-label={todo.title}
        className="check"
        onClick={(e) => {
          e.stopPropagation();
          store.updateTodo(todo.id, { done: !todo.done });
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {todo.done && <Icon name="check" />}
      </button>
      {editing ? (
        <input
          autoFocus
          defaultValue={todo.title}
          onBlur={(e) => rename(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') rename(e.target.value);
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <span className="cut">{todo.title}</span>
      )}
      {multi && todo.plan && !editing && (
        <span className="push" data-tip={todo.plan.name}>
          <Orb id={todo.planId} />
        </span>
      )}
    </div>
  );
}

function Todos({ date }) {
  const { todos } = store.day(date);
  const left = todos.filter((t) => !t.done).length;
  return (
    <section>
      <h2>待办 {left > 0 && <Px t={left} />}</h2>
      {todos.map((t) => (
        <Todo key={t.id} todo={t} />
      ))}
      <input
        className="add"
        placeholder="加一条待办"
        onKeyDown={(e) => {
          e.stopPropagation();
          const title = e.target.value.trim();
          if (e.key === 'Escape') e.target.blur();
          if (e.key !== 'Enter' || !title) return;
          store.addTodo(date, title, multi ? null : 1);
          e.target.value = '';
        }}
      />
    </section>
  );
}

// ---------- 学习记录 ----------
const toMinute = (text) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};
function AddSession({ date }) {
  const [error, setError] = useState('');
  const save = (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const [from, to] = [toMinute(form.get('from')), toMinute(form.get('to'))];
    const now = date === store.today ? store.now().minute : 1440;
    if (!(to > from)) return setError('结束要比开始晚');
    if (to > now) return setError('还没到这个时间');
    store.addSession(date, Number(form.get('plan') ?? 1), from, to, form.get('note'));
    set({ pop: null });
  };
  return (
    <form className="form" onSubmit={save}>
      <h3>补录 {fmt.dayName(date)}</h3>
      {multi && (
        <label>
          计划
          <select name="plan">
            {store.plans().map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        开始
        <input name="from" type="time" defaultValue="12:00" required />
      </label>
      <label>
        结束
        <input name="to" type="time" defaultValue="12:30" required />
      </label>
      <label>
        备注
        <input name="note" />
      </label>
      <div className="row">
        <small className="warn">{error}</small>
        <Button type="submit" kind="main push">
          补录
        </Button>
      </div>
    </form>
  );
}
export const addSessionPop = (e, date) => openPop(e, 264, <AddSession key={date} date={date} />);

function Sessions({ date }) {
  const day = store.day(date);
  if (date > store.today) return null;
  return (
    <section>
      <h2>
        学习记录
        <Button icon="plus" kind="flat push" tip="补录" onClick={(e) => addSessionPop(e, date)} />
      </h2>
      {day.sessions.map((s) => {
        const on = ui.selected?.kind === 'session' && ui.selected.id === s.id;
        const pick = () => set({ selected: { kind: 'session', id: s.id } });
        return (
          <div
            key={s.id}
            className={`item ${on ? 'on' : ''}`}
            onClick={pick}
            onContextMenu={(e) => {
              pick();
              openMenu(e, [
                [`继续学 ${s.plan.name}`, s.open ? null : () => store.start(s.planId)],
                null,
                ['删除', s.open ? null : () => store.removeSession(s.id), 'Delete'],
              ]);
            }}
          >
            {multi && (
              <span data-tip={s.plan.name}>
                <Orb id={s.planId} />
              </span>
            )}
            <span className="nowrap">
              {fmt.time(s.from)}–{s.open ? '现在' : fmt.time(s.to)}
            </span>
            <small className="cut">{s.note || (s.source === 'manual' ? '补录' : '')}</small>
            <span className="push">
              <Px t={fmt.hm(s.to - s.from)} />
            </span>
          </div>
        );
      })}
      {day.corrections.map((c) => (
        <div className="item" key={c.id}>
          {multi && <Orb id={c.planId} />}
          <span>手动修正</span>
          <span className="push">
            <Px t={`${c.seconds > 0 ? '+' : '-'}${fmt.clock(c.seconds)}`} />
          </span>
          <Button
            icon="undo"
            kind="flat"
            tip="撤销手动修正"
            onClick={() => store.removeCorrection(c.id)}
          />
        </div>
      ))}
      {!day.sessions.length && !day.corrections.length && <p className="none">还没有记录</p>}
    </section>
  );
}

// ---------- 调整记录 ----------
const MODE = { spread: '均分', nextDay: '顺延', split: '拆分' };
function Adjustments({ date }) {
  const { adjustments } = store.day(date);
  // 今天这页也列出后面日子的调整，刚安排完能看到、能撤销
  const list =
    date === store.today
      ? range(addDays(date, -7), addDays(date, 1)).flatMap((d) =>
          store.day(d).adjustments.filter((a) => a.from === d),
        )
      : adjustments;
  if (!list.length) return null;
  return (
    <section>
      <h2>调整记录</h2>
      {list.map((a) => {
        const sum = a.items.reduce((n, i) => n + i.minutes, 0);
        const to =
          a.items.length > 1
            ? `${fmt.date(a.items[0].date)}起 ${a.items.length} 天`
            : fmt.dayName(a.items[0].date);
        return (
          <div className="item two" key={a.id}>
            {multi && <Orb id={a.planId} />}
            <span>
              {fmt.dayName(a.from)}少学的 {fmt.minutes(sum)}
              <small className="dim">
                {MODE[a.mode]}到{to}
              </small>
            </span>
            <Button
              icon="undo"
              kind="flat push"
              tip="撤销调整"
              onClick={() => store.undoAdjustment(a.id)}
            />
          </div>
        );
      })}
    </section>
  );
}

export function DaySide({ date, open }) {
  useData();
  return (
    <>
      {(open || date !== store.today) && <DayHead date={date} open={open} />}
      <Pending />
      <Todos date={date} />
      <Sessions date={date} />
      <Adjustments date={date} />
    </>
  );
}
