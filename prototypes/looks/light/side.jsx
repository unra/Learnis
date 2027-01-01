// 右边抬高的那块板：没学够的、待办、学习记录、调整记录。今天和月历共用。
import { useEffect, useRef, useState } from 'react';
import { TODAY, addDays, fmt, range, store, weekdayOf } from '../store.js';
import { Icon, Chip, Key, openMenu, openPop, setText, useTick } from './ui.jsx';
import { hm } from './plan.js';

const single = store.mode === 'single';

// ---------- 补录 ----------
function RecordForm({ date, planId, close }) {
  const [id, setId] = useState(planId ?? store.timer().planId);
  const [from, setFrom] = useState('19:00');
  const [to, setTo] = useState('19:30');
  const [note, setNote] = useState('');
  const minute = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
  const length = minute(to) - minute(from);
  const late = date === TODAY && minute(to) > store.now().minute;
  const wrong = !(length > 0) ? '结束要晚于开始' : late ? '还没到这个时间' : '';
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (wrong) return;
        store.addSession(date, id, minute(from), minute(to), note.trim());
        close();
      }}
    >
      <h3>补录 {fmt.dayName(date)}</h3>
      {!single && (
        <label>
          计划
          <select value={id} onChange={(e) => setId(Number(e.target.value))}>
            {store.plans().map((p) => (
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
          <input type="time" required value={from} onChange={(e) => setFrom(e.target.value)} />
          <i>到</i>
          <input type="time" required value={to} onChange={(e) => setTo(e.target.value)} />
        </span>
      </label>
      <label>
        备注
        <input value={note} maxLength={40} onChange={(e) => setNote(e.target.value)} />
      </label>
      <footer>
        <span>{wrong || `共 ${fmt.minutes(length)}`}</span>
        <button type="submit" className="plain main" disabled={!!wrong}>
          记下
        </button>
      </footer>
    </form>
  );
}
export const openRecord = (e, date, planId) =>
  openPop(
    {
      // 从菜单里点出来的没有按钮可以对齐，就放在点的地方
      currentTarget: e.currentTarget ?? {
        getBoundingClientRect: () => new DOMRect(e.clientX, e.clientY),
      },
    },
    (close) => <RecordForm {...{ date, planId, close }} />,
  );

// ---------- 没学够 ----------
function SplitForm({ item, close }) {
  const plan = store.plan(item.planId);
  const days = [];
  for (let d = addDays(TODAY, 1); days.length < 5; d = addDays(d, 1))
    if (plan.weekdays.includes(weekdayOf(d))) days.push(d);
  const [parts, setParts] = useState(() => days.map((_, i) => (i ? 0 : item.minutes)));
  const sum = parts.reduce((a, b) => a + b, 0);
  const put = (i, by) => setParts((old) => old.map((v, n) => (n === i ? Math.max(0, v + by) : v)));
  return (
    <div className="form">
      <h3>拆分 {fmt.minutes(item.minutes)}</h3>
      {days.map((d, i) => (
        <div className="part" key={d}>
          <span>
            {fmt.dayName(d)} {fmt.weekdayShort(d)}
          </span>
          <button
            type="button"
            className="plain"
            aria-label="减 5 分钟"
            disabled={!parts[i]}
            onClick={() => put(i, -Math.min(5, parts[i]))}
          >
            −
          </button>
          <b>{parts[i]}</b>
          <button
            type="button"
            className="plain"
            aria-label="加 5 分钟"
            disabled={sum >= item.minutes}
            onClick={() => put(i, Math.min(5, item.minutes - sum))}
          >
            +
          </button>
        </div>
      ))}
      <footer>
        <span>{sum === item.minutes ? '分完了' : `还有 ${item.minutes - sum} 分钟`}</span>
        <button
          type="button"
          className="plain main"
          disabled={sum !== item.minutes}
          onClick={() => {
            store.arrange(
              item.id,
              days.map((date, i) => ({ date, minutes: parts[i] })).filter((p) => p.minutes),
            );
            close();
          }}
        >
          安排
        </button>
      </footer>
    </div>
  );
}

export function Pending() {
  const list = store.pending();
  if (!list.length) return null;
  return (
    <section>
      <h2>没学够</h2>
      {list.map((it) => (
        <div className="short" key={it.id}>
          <p>
            {!single && <Chip id={it.planId} />}
            <span>{single ? fmt.dayName(it.date) : `${fmt.dayName(it.date)} ${it.planName}`}</span>
            <b>{it.minutes} 分钟</b>
          </p>
          <div>
            <Key tip="分到后面 5 个学习日" onClick={() => store.arrange(it.id, 'spread')}>
              均分
            </Key>
            <Key tip="加到下一个学习日" onClick={() => store.arrange(it.id, 'nextDay')}>
              顺延
            </Key>
            <Key
              tip="自己定分到哪几天"
              onClick={(e) => openPop(e, (close) => <SplitForm item={it} close={close} />)}
            >
              拆分
            </Key>
          </div>
        </div>
      ))}
    </section>
  );
}

// ---------- 待办 ----------
function Todo({ it }) {
  const [editing, setEditing] = useState(false);
  const save = (title) => {
    setEditing(false);
    if (title.trim() && title !== it.title) store.updateTodo(it.id, { title: title.trim() });
  };
  const menu = (e) =>
    openMenu(e, [
      [it.done ? '标成没做' : '标成做完', () => store.updateTodo(it.id, { done: !it.done })],
      ['改名', () => setEditing(true)],
      null,
      ['删除', () => store.removeTodo(it.id), { danger: true }],
    ]);
  return (
    <li
      tabIndex={0}
      className={it.done ? 'done' : ''}
      onContextMenu={menu}
      onDoubleClick={() => setEditing(true)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Delete') store.removeTodo(it.id);
        if (e.key === 'F2') setEditing(true);
      }}
    >
      <button
        type="button"
        data-z=""
        className="tick"
        role="checkbox"
        aria-checked={it.done}
        aria-pressed={it.done}
        aria-label={it.title}
        onClick={() => store.updateTodo(it.id, { done: !it.done })}
      >
        {it.done && <Icon name="check" />}
      </button>
      {editing ? (
        <input
          autoFocus
          aria-label="待办名称"
          defaultValue={it.title}
          onFocus={(e) => e.target.select()}
          onBlur={(e) => save(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save(e.target.value);
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <span>{it.title}</span>
      )}
      {!single && it.plan && <Chip id={it.plan.id} />}
    </li>
  );
}

export function Todos({ date }) {
  const [title, setTitle] = useState('');
  const [planId, setPlanId] = useState('');
  const list = store.day(date).todos;
  const add = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    store.addTodo(date, title.trim(), single ? null : Number(planId) || null);
    setTitle('');
  };
  return (
    <section>
      <h2>
        待办
        {list.length > 0 && <span>剩 {list.filter((t) => !t.done).length} 件</span>}
      </h2>
      <ul className="todos">
        {list.map((it) => (
          <Todo key={it.id} it={it} />
        ))}
      </ul>
      <form className="add" onSubmit={add} data-z="">
        <input
          placeholder="加一条待办"
          aria-label="加一条待办"
          value={title}
          maxLength={60}
          onChange={(e) => setTitle(e.target.value)}
        />
        {!single && title && (
          <select
            aria-label="属于哪个计划"
            value={planId}
            onChange={(e) => setPlanId(e.target.value)}
          >
            <option value="">不属于计划</option>
            {store.plans().map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </form>
    </section>
  );
}

// ---------- 学习记录 ----------
function OpenLength({ from }) {
  const ref = useRef(null);
  useTick(() => {
    setText(ref.current, hm((store.now().minute - from) * 60));
  });
  return <b ref={ref} />;
}

export function Records({ date }) {
  const day = store.day(date);
  if (date > TODAY) return null;
  const row = (it, remove) => ({
    tabIndex: 0,
    onContextMenu: (e) => openMenu(e, [['删除', remove, { danger: true, disabled: it.open }]]),
    onKeyDown: (e) => e.key === 'Delete' && !it.open && remove(),
  });
  return (
    <section>
      <h2>
        学习记录
        <button
          type="button"
          className="icon"
          aria-label="补录"
          data-tip="补录"
          onClick={(e) => openRecord(e, date)}
        >
          <Icon name="plus" />
        </button>
      </h2>
      <ul className="records">
        {day.sessions.map((s) => (
          <li
            key={s.id}
            className={s.open ? 'open' : ''}
            {...row(s, () => store.removeSession(s.id))}
          >
            {!single && <Chip id={s.planId} />}
            <time>
              {fmt.time(s.from)}–{s.open ? '现在' : fmt.time(s.to)}
            </time>
            <span>{s.note || (s.source === 'manual' ? '补录' : '')}</span>
            {s.open ? <OpenLength from={s.from} /> : <b>{fmt.hm(s.to - s.from + 0.001)}</b>}
          </li>
        ))}
        {day.corrections.map((c) => (
          <li key={c.id} {...row(c, () => store.removeCorrection(c.id))}>
            {!single && <Chip id={c.planId} />}
            <time>手动修正</time>
            <span />
            <b>
              {c.seconds < 0 ? '−' : '+'}
              {fmt.clock(c.seconds)}
            </b>
          </li>
        ))}
        {!day.sessions.length && !day.corrections.length && <li className="none">还没有记录</li>}
      </ul>
    </section>
  );
}

// ---------- 调整记录 ----------
/** 最近动过的都在过去几天里，按天翻出来去重 */
const recentAdjustments = () => [
  ...new Map(
    range(addDays(TODAY, -10), TODAY).flatMap((d) =>
      store.day(d).adjustments.map((a) => [a.id, a]),
    ),
  ).values(),
];
const HOW = { nextDay: '顺延', spread: '均分', split: '拆分' };
export function Adjusted({ date }) {
  const { adjustments, entries } = store.day(date);
  const list = date === TODAY ? recentAdjustments() : adjustments;
  const today = entries.filter((e) => e.incoming || e.outgoing);
  if (!list.length && !today.length) return null;
  return (
    <section>
      <h2>调整记录</h2>
      <ul className="records">
        {list.map((a) => {
          const sum = a.items.reduce((n, i) => n + i.minutes, 0);
          return (
            <li key={a.id}>
              {!single && <Chip id={a.planId} />}
              <span className="long">
                {fmt.dayName(a.from)}的 {sum} 分钟{HOW[a.mode]}到
                {a.items.length > 1
                  ? `${fmt.dayName(a.items[0].date)}起 ${a.items.length} 天`
                  : fmt.dayName(a.items[0].date)}
              </span>
              <button
                type="button"
                className="icon"
                aria-label="撤销这次调整"
                data-tip="撤销"
                onClick={() => store.undoAdjustment(a.id)}
              >
                <Icon name="close" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** 可以拖宽窄的板 */
export function Side({ width, setWidth, children, label }) {
  const from = useRef(null);
  useEffect(() => {
    const fit = () => setWidth((w) => Math.min(w, Math.max(240, innerWidth * 0.36)));
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [setWidth]);
  return (
    <aside data-z="" className="side" style={{ width }} aria-label={label}>
      <div
        className="grip"
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动改宽窄"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          from.current = { x: e.clientX, width };
        }}
        onPointerMove={(e) =>
          from.current &&
          setWidth(
            Math.round(
              Math.max(
                232,
                Math.min(innerWidth * 0.4, from.current.width + from.current.x - e.clientX),
              ),
            ),
          )
        }
        onPointerUp={() => (from.current = null)}
        onDoubleClick={() => setWidth(innerWidth < 1100 ? 250 : 288)}
      />
      <div className="roll" data-clip="">
        {children}
      </div>
    </aside>
  );
}
