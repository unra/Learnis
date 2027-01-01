// 右边一栏里「某一天」的内容：安排、没学够、待办、学习记录、调整记录。今天页和月历共用。
import { ChevronLeft, ChevronRight, Pause, Play, Plus, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { addDays, diffDays, fmt, range, store } from '../store.js';
import { Btn, IconBtn, Popover, useDesk } from './ui.jsx';

const many = store.mode === 'multi';
const HOW = { spread: '均分', nextDay: '顺延', split: '拆分' };
const anchor = (e) => {
  const box = e.currentTarget.getBoundingClientRect();
  return { x: box.left, y: box.bottom + 4, top: box.top, right: box.right };
};

export function Section({ title, side, children }) {
  return (
    <section className="part">
      <h2>
        {title}
        {side && <span>{side}</span>}
      </h2>
      {children}
    </section>
  );
}

/** 一句话说清这天怎么样 */
function verdict(day) {
  const left = Math.ceil(day.target - day.studied / 60 - 0.001);
  if (!day.target) return day.studied ? '休息日，也学了' : '休息日';
  if (day.date > store.today) return `要学 ${fmt.minutes(day.target)}`;
  if (day.status === 'done') return '达标';
  if (day.status === 'overtime') return `多学 ${fmt.minutes(day.studied / 60 - day.target)}`;
  if (day.date === store.today) return left > 0 ? `还差 ${fmt.minutes(left)}` : '今天目标学完了';
  return day.studied ? `差 ${fmt.minutes(left)}` : '没学';
}

export function DayHead({ date, children }) {
  const desk = useDesk();
  const day = store.day(date);
  const gap = diffDays(store.today, date);
  const near =
    { 0: '今天', 1: '明天', [-1]: '昨天' }[gap] ?? `${Math.abs(gap)} 天${gap > 0 ? '后' : '前'}`;
  return (
    <header className="dayhead">
      <div>
        <h2>{fmt.date(date)}</h2>
        <span>
          {fmt.weekday(date)}　{near}
        </span>
      </div>
      <nav>
        {gap !== 0 && (
          <Btn small onClick={() => desk.setDate(store.today)}>
            回到今天
          </Btn>
        )}
        <IconBtn label="前一天" onClick={() => desk.setDate(addDays(date, -1))}>
          <ChevronLeft size={16} />
        </IconBtn>
        <IconBtn label="后一天" onClick={() => desk.setDate(addDays(date, 1))}>
          <ChevronRight size={16} />
        </IconBtn>
      </nav>
      <p>
        {date <= store.today && (
          <b>
            {fmt.hm(day.studied / 60)}
            {day.target > 0 && <i> / {fmt.hm(day.target)}</i>}
          </b>
        )}
        {verdict(day)}
      </p>
      {children}
    </header>
  );
}

/** 一小格表示做了多少：从下往上填 */
export function Cell({ ratio, on, size = 18 }) {
  const top = 11.55 * (1 - Math.min(1, ratio));
  return (
    <svg
      className={`cell ${on ? 'on' : ''}`}
      width={size}
      height={size * 1.155}
      viewBox="0 0 10 11.55"
    >
      <path className="bed" d="M5 .3L9.7 3V8.55L5 11.25L.3 8.55V3Z" />
      <clipPath id={`c${Math.round(top * 100)}`}>
        <rect y={top} width="10" height="12" />
      </clipPath>
      <path
        className="fill"
        clipPath={`url(#c${Math.round(top * 100)})`}
        d="M5 .3L9.7 3V8.55L5 11.25L.3 8.55V3Z"
      />
      <path className="rim" d="M5 .5L9.5 3.1V8.45L5 11.05L.5 8.45V3.1Z" />
    </svg>
  );
}

/** 多计划：这天各计划学到哪，今天可以直接换着学 */
export function Roster({ date }) {
  const desk = useDesk();
  const timer = store.timer();
  const today = date === store.today;
  return (
    <ul className="roster">
      {store.day(date).entries.map((e) => {
        const live = today && timer.planId === e.planId;
        const on = live && timer.running;
        const rest = !e.target && !e.studied;
        return (
          <li
            key={e.planId}
            className={live ? 'sel' : ''}
            onContextMenu={(ev) => desk.planMenu(ev, e.planId)}
          >
            <button type="button" className="pick" onClick={() => store.select(e.planId)}>
              <Cell ratio={e.target ? e.studied / 60 / e.target : 0} on={today && !rest} />
              <span>{e.plan.name}</span>
              <em>
                {rest
                  ? '休息'
                  : today && e.left > 30
                    ? `差 ${fmt.hm(Math.ceil(e.left / 60))}`
                    : date > store.today
                      ? fmt.hm(e.target)
                      : `${fmt.hm(e.studied / 60)}${e.target ? ` / ${fmt.hm(e.target)}` : ''}`}
              </em>
            </button>
            {today && (
              <IconBtn
                label={on ? '暂停' : `开始学${e.plan.name}`}
                onClick={() => (on ? store.pause() : store.start(e.planId))}
              >
                {on ? <Pause size={13} /> : <Play size={13} />}
              </IconBtn>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** 拆分：自己填每天加几分钟，合计要对上 */
function Split({ item, at, close }) {
  const desk = useDesk();
  const plan = store.plan(item.planId);
  const days = range(addDays(store.today, 1), addDays(store.today, 21))
    .filter((d) => store.day(d).entries.find((e) => e.planId === plan.id)?.target)
    .slice(0, 5);
  // 先对半分到前两天，凑成 5 的倍数
  const half = Math.ceil(item.minutes / 10) * 5;
  const [values, setValues] = useState(() =>
    days.map((_, i) => [half, item.minutes - half][i] ?? 0),
  );
  const rest = item.minutes - values.reduce((a, b) => a + b, 0);
  return (
    <Popover at={at} close={close} title={`拆分 ${fmt.minutes(item.minutes)}`}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          store.arrange(
            item.id,
            days.map((date, i) => ({ date, minutes: values[i] })).filter((d) => d.minutes),
          );
          desk.say('已经拆分到后面的学习日');
          close();
        }}
      >
        {days.map((date, i) => (
          <label key={date} className="row">
            {fmt.date(date)} {fmt.weekdayShort(date)}
            <input
              type="number"
              min="0"
              step="5"
              value={values[i]}
              onChange={(e) =>
                setValues(values.map((v, n) => (n === i ? Math.max(0, Number(e.target.value)) : v)))
              }
            />
            分钟
          </label>
        ))}
        <footer>
          <span>{rest ? `${rest > 0 ? '还剩' : '多了'} ${Math.abs(rest)} 分钟` : '正好分完'}</span>
          <Btn main type="submit" disabled={rest !== 0}>
            拆分
          </Btn>
        </footer>
      </form>
    </Popover>
  );
}

/** 没学够的：今天列出全部，翻到那天只列那天的 */
export function Pending({ date }) {
  const desk = useDesk();
  const [split, setSplit] = useState(null);
  const list = store.pending().filter((p) => date === store.today || p.date === date);
  if (!list.length) return null;
  const arrange = (item, how) => {
    store.arrange(item.id, how);
    desk.say(how === 'spread' ? '已经均分到后面 5 个学习日' : '已经加到下一个学习日');
  };
  return (
    <Section title="没学够">
      <ul className="pending">
        {list.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="link"
              onClick={() => desk.setDate(item.date, item.planId)}
            >
              {fmt.dayName(item.date)}
              {many && ` ${item.planName}`}
            </button>
            <span>差 {fmt.minutes(item.minutes)}</span>
            <div>
              <Btn small onClick={() => arrange(item, 'spread')}>
                均分
              </Btn>
              <Btn small onClick={() => arrange(item, 'nextDay')}>
                顺延
              </Btn>
              <Btn small onClick={(e) => setSplit({ item, at: anchor(e) })}>
                拆分
              </Btn>
            </div>
          </li>
        ))}
      </ul>
      {split && <Split {...split} close={() => setSplit(null)} />}
    </Section>
  );
}

function Todo({ todo }) {
  const desk = useDesk();
  const [editing, setEditing] = useState(false);
  const row = useRef(null);
  const remove = () => {
    store.removeTodo(todo.id);
    desk.say(`已删除「${todo.title}」`, () => store.addTodo(todo.date, todo.title, todo.planId));
  };
  const finish = (value, back) => {
    const title = value.trim();
    if (title && title !== todo.title) store.updateTodo(todo.id, { title });
    setEditing(false);
    if (back) requestAnimationFrame(() => row.current?.focus());
  };
  return (
    <li
      ref={row}
      tabIndex={0}
      className={todo.done ? 'done' : ''}
      onDoubleClick={(e) => !e.target.closest('input, label') && setEditing(true)}
      onKeyDown={(e) => {
        if (editing || e.target !== e.currentTarget) return;
        if (e.key === 'Delete') remove();
        if (e.key === 'F2' || e.key === 'Enter') setEditing(true);
      }}
      onContextMenu={(e) =>
        desk.openMenu(e, [
          {
            label: todo.done ? '标为没做完' : '标为做完',
            run: () => store.updateTodo(todo.id, { done: !todo.done }),
          },
          { label: '改名', hint: 'F2', run: () => setEditing(true) },
          null,
          { label: '删除', hint: 'Delete', run: remove },
        ])
      }
    >
      <label className="check">
        <input
          type="checkbox"
          checked={todo.done}
          aria-label={todo.title}
          onChange={() => store.updateTodo(todo.id, { done: !todo.done })}
        />
        <svg viewBox="0 0 10 11.55" aria-hidden="true">
          <path d="M5 .6L9.4 3.15V8.4L5 10.95L.6 8.4V3.15Z" />
          <path className="tick" d="M2.9 5.9L4.5 7.5L7.3 4.2" />
        </svg>
      </label>
      {editing ? (
        <input
          autoFocus
          className="edit"
          defaultValue={todo.title}
          onBlur={(e) => finish(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') finish(e.target.value, true);
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <span>{todo.title}</span>
      )}
      {many && todo.plan && !editing && <em>{todo.plan.name}</em>}
    </li>
  );
}

export function Todos({ date }) {
  const { todos } = store.day(date);
  const timer = store.timer();
  const [text, setText] = useState('');
  return (
    <Section
      title="待办"
      side={todos.length ? `${todos.filter((t) => t.done).length} / ${todos.length}` : ''}
    >
      <ul className="todos">
        {todos.map((t) => (
          <Todo key={t.id} todo={t} />
        ))}
      </ul>
      <form
        className="add"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) store.addTodo(date, text.trim(), timer.planId);
          setText('');
        }}
      >
        <Plus size={13} aria-hidden="true" />
        <input
          value={text}
          placeholder="加一条待办"
          aria-label="加一条待办"
          onChange={(e) => setText(e.target.value)}
        />
      </form>
    </Section>
  );
}

/** 补录：填起止时间 */
export function AddRecord({ date, at, close }) {
  const desk = useDesk();
  const submit = (e) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const [from, to] = ['from', 'to'].map((k) => {
      const [h, m] = data.get(k).split(':').map(Number);
      return h * 60 + m;
    });
    if (!(to > from)) return desk.say('结束要比开始晚');
    store.addSession(date, Number(data.get('plan')), from, to, data.get('note').trim());
    desk.say(`补录了 ${fmt.minutes(to - from)}`);
    close();
  };
  return (
    <Popover at={at} close={close} title={`补录 ${fmt.dayName(date)}`}>
      <form onSubmit={submit}>
        {many ? (
          <label className="row">
            计划
            <select name="plan" defaultValue={store.timer().planId}>
              {store.plans().map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="plan" value={store.timer().planId} />
        )}
        <label className="row">
          从
          <input name="from" defaultValue="08:00" pattern="[0-2]?[0-9]:[0-5][0-9]" required />
        </label>
        <label className="row">
          到
          <input name="to" defaultValue="08:30" pattern="[0-2]?[0-9]:[0-5][0-9]" required />
        </label>
        <label className="row">
          备注
          <input name="note" />
        </label>
        <footer>
          <Btn main type="submit">
            补录
          </Btn>
        </footer>
      </form>
    </Popover>
  );
}

export function Records({ date }) {
  const desk = useDesk();
  const { sessions, corrections } = store.day(date);
  if (date > store.today) return null;
  const remove = (s) => {
    store.removeSession(s.id);
    desk.say(`已删除 ${fmt.time(s.from)} 的记录`, () =>
      store.addSession(date, s.planId, s.from, s.to, s.note),
    );
  };
  return (
    <Section
      title="学习记录"
      side={
        <IconBtn label="补录" onClick={(e) => desk.record(date, anchor(e))}>
          <Plus size={14} />
        </IconBtn>
      }
    >
      <ul className="records">
        {sessions.map((s) => (
          <li
            key={s.id}
            tabIndex={0}
            className={s.open ? 'open' : ''}
            onKeyDown={(e) => e.key === 'Delete' && !s.open && remove(s)}
            onContextMenu={(e) =>
              desk.openMenu(e, [
                { label: '删除这条记录', hint: 'Delete', off: s.open, run: () => remove(s) },
              ])
            }
          >
            <time>
              {fmt.time(s.from)}–{s.open ? '现在' : fmt.time(s.to)}
            </time>
            <span>
              {[many && s.plan.name, s.note, s.source === 'manual' && '补录']
                .filter(Boolean)
                .join('　')}
            </span>
            <b>{fmt.hm(s.to - s.from)}</b>
          </li>
        ))}
        {corrections.map((c) => (
          <li key={c.id}>
            <time>手动修正</time>
            <span>{many && store.plan(c.planId).name}</span>
            <b>
              {c.seconds > 0 ? '+' : '−'}
              {fmt.clock(c.seconds)}
            </b>
            <IconBtn label="删掉手动修正" onClick={() => store.removeCorrection(c.id)}>
              <X size={12} />
            </IconBtn>
          </li>
        ))}
        {!sessions.length && !corrections.length && <li className="none">还没有记录</li>}
      </ul>
    </Section>
  );
}

export function Adjustments({ date }) {
  const list = store.day(date).adjustments;
  if (!list.length) return null;
  return (
    <Section title="调整记录">
      <ul className="moves">
        {list.map((a) => {
          const total = a.items.reduce((sum, i) => sum + i.minutes, 0);
          const here = a.items.find((i) => i.date === date);
          return (
            <li key={a.id}>
              <span>
                {many && `${store.plan(a.planId).name} `}
                {HOW[a.mode]}
                <em>
                  {here
                    ? `从${fmt.dayName(a.from)}调入 ${fmt.minutes(here.minutes)}`
                    : `调出 ${fmt.minutes(total)}${a.items.length > 1 ? `，分到 ${a.items.length} 天` : `，到${fmt.dayName(a.items[0].date)}`}`}
                </em>
              </span>
              <Btn small onClick={() => store.undoAdjustment(a.id)}>
                撤销
              </Btn>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
