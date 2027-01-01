// 右边的属性栏：选中什么就写什么；下面是这一天的待办、记录和调整
import { useRef, useState } from 'react';
import { addDays, diffDays, fmt, store, TODAY } from '../store.js';
import { Sheet } from './forms.jsx';
import { stage } from './graph.jsx';
import { Icon } from './kit.jsx';
import { finish, removeSessions } from './menus.js';
import { Bars } from './nodes.jsx';
import { arrange, COLORS, forecast, near, single, ui, useData, useUI } from './ui.js';

export { Sheet };

export function Panel() {
  const { page } = useUI();
  useData();
  return page === 'today' ? <TodayPanel /> : page === 'month' ? <MonthPanel /> : <PlanPanel />;
}

function Section({ title, extra, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={open ? '' : 'closed'}>
      <h2>
        <button onClick={() => setOpen(!open)} aria-expanded={open}>
          <Icon name="down" />
          {title}
        </button>
        {extra}
      </h2>
      {open && children}
    </section>
  );
}

const Rows = ({ list }) => (
  <dl className="rows">
    {list.filter(Boolean).map(([name, value, color]) => (
      <div key={name}>
        <dt>
          {color && <i style={{ background: color }} />}
          {name}
        </dt>
        <dd>{value}</dd>
      </div>
    ))}
  </dl>
);

const tag = (planId) => (single ? null : <i style={{ background: COLORS[planId] }} />);

// ---------- 今天 ----------
function TodayPanel() {
  const { date, selected } = useUI();
  const day = store.day(date);
  const picked = day.sessions.filter((s) => selected.includes(`s${s.id}`));
  return (
    <>
      {picked.length > 0 && <Picked list={picked} date={date} />}
      <Todos date={date} />
      {date <= TODAY && <Records day={day} />}
      <Adjust day={day} />
    </>
  );
}

function Picked({ list, date }) {
  const sum = list.reduce((a, s) => a + s.to - s.from, 0);
  const [s] = list;
  return (
    <Section
      title={list.length > 1 ? `选中 ${list.length} 段` : '这段记录'}
      extra={
        list.some((it) => !it.open) && (
          <button onClick={() => removeSessions(list.map((it) => ({ ...it, date })))}>删除</button>
        )
      }
    >
      <Rows
        list={
          list.length > 1
            ? [
                ['合计', fmt.minutes(sum)],
                ...store.plans().flatMap((p) => {
                  const own = list.filter((it) => it.planId === p.id);
                  return own.length && !single
                    ? [
                        [
                          p.name,
                          fmt.hm(own.reduce((a, it) => a + it.to - it.from, 0)),
                          COLORS[p.id],
                        ],
                      ]
                    : [];
                }),
              ]
            : [
                !single && ['计划', s.plan.name, COLORS[s.planId]],
                ['时间', `${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}`],
                ['时长', fmt.minutes(s.to - s.from)],
                s.note && ['备注', s.note],
                s.source === 'manual' && ['来源', '补录'],
              ]
        }
      />
    </Section>
  );
}

function Todos({ date }) {
  const { todos } = store.day(date);
  const [editing, setEditing] = useState(null);
  const [selected, setSelected] = useState(null);
  const input = useRef(null);
  const [planId, setPlan] = useState('');
  const add = (e) => {
    e.preventDefault();
    const text = input.current.value.trim();
    if (!text) return;
    store.addTodo(date, text, single ? 1 : Number(planId) || null);
    input.current.value = '';
  };
  const save = (todo, text) => {
    setEditing(null);
    if (text.trim() && text !== todo.title) store.updateTodo(todo.id, { title: text.trim() });
  };
  const remove = (todo) => {
    store.removeTodo(todo.id);
    ui.toast(`删了「${todo.title}」`, () => store.addTodo(todo.date, todo.title, todo.planId));
  };
  const menu = (e, todo) => {
    e.preventDefault();
    setSelected(todo.id);
    ui.set({
      menu: {
        x: e.clientX,
        y: e.clientY,
        items: [
          { text: '改名', hint: 'F2', run: () => setEditing(todo.id) },
          {
            text: `挪到${fmt.dayName(addDays(date, 1))}`,
            run: () => store.updateTodo(todo.id, { date: addDays(date, 1) }),
          },
          null,
          { text: '删除', hint: 'Delete', run: () => remove(todo) },
        ],
      },
    });
  };
  const keys = (e, todo) => {
    if (e.target !== e.currentTarget) return;
    if (e.key === 'F2' || e.key === 'Enter') setEditing(todo.id);
    else if (e.key === 'Delete') remove(todo);
    else if (e.key === 'ArrowDown') e.currentTarget.nextElementSibling?.focus();
    else if (e.key === 'ArrowUp') e.currentTarget.previousElementSibling?.focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };
  const rest = todos.filter((t) => !t.done).length;
  return (
    <Section
      title="待办"
      extra={<span>{todos.length ? (rest ? `还有 ${rest} 件` : '都做完了') : ''}</span>}
    >
      <ul className="todos">
        {todos.map((t) => (
          <li
            key={t.id}
            tabIndex={0}
            className={`${t.done ? 'done' : ''} ${selected === t.id ? 'on' : ''}`}
            onFocus={() => setSelected(t.id)}
            onBlur={() => setSelected(null)}
            onDoubleClick={() => setEditing(t.id)}
            onContextMenu={(e) => menu(e, t)}
            onKeyDown={(e) => keys(e, t)}
          >
            <input
              type="checkbox"
              checked={t.done}
              onChange={() => store.updateTodo(t.id, { done: !t.done })}
              aria-label={t.title}
            />
            {editing === t.id ? (
              <input
                className="rename"
                defaultValue={t.title}
                autoFocus
                onFocus={(e) => e.target.select()}
                onBlur={(e) => save(t, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.target.blur();
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <span>{t.title}</span>
            )}
            {t.plan && !single && (
              <i style={{ background: COLORS[t.planId] }} data-tip={t.plan.name} />
            )}
          </li>
        ))}
      </ul>
      <form className="add" onSubmit={add}>
        <input ref={input} placeholder="添加待办" aria-label="添加待办" />
        {!single && (
          <select
            value={planId}
            onChange={(e) => setPlan(e.target.value)}
            aria-label="属于哪个计划"
          >
            <option value="">不分计划</option>
            {store.plans().map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </form>
    </Section>
  );
}

function Records({ day }) {
  const { selected } = useUI();
  const sum = day.studied / 60;
  return (
    <Section title="学习记录" extra={<span>{sum >= 1 ? fmt.hm(sum) : ''}</span>}>
      {day.sessions.length ? (
        <ul className="records">
          {day.sessions.map((s) => (
            <li
              key={s.id}
              className={selected.includes(`s${s.id}`) ? 'on' : ''}
              onClick={() => ui.set({ selected: [`s${s.id}`] })}
            >
              {tag(s.planId)}
              <span>
                {fmt.time(s.from)}–{s.open ? '现在' : fmt.time(s.to)}
              </span>
              <em>{s.note || (s.source === 'manual' ? '补录' : '')}</em>
              <b>{s.to - s.from < 1 ? '不到 1 分' : fmt.hm(s.to - s.from)}</b>
            </li>
          ))}
        </ul>
      ) : (
        <p className="none">{day.date === TODAY ? '今天还没开始' : '这天没有学习记录'}</p>
      )}
    </Section>
  );
}

function Adjust({ day }) {
  const { adjustments, corrections } = day;
  if (!adjustments.length && !corrections.length) return null;
  return (
    <Section title="调整">
      <ul className="moves">
        {adjustments.map((a) => {
          const sum = a.items.reduce((n, i) => n + i.minutes, 0);
          return (
            <li key={a.id}>
              {tag(a.planId)}
              <span>
                {fmt.dayName(a.from)}的 {sum} 分钟接到
                {a.items.length > 2
                  ? `后面 ${a.items.length} 天`
                  : a.items.map((i) => fmt.dayName(i.date)).join('、')}
              </span>
              <button onClick={() => store.undoAdjustment(a.id)}>撤销</button>
            </li>
          );
        })}
        {corrections.map((c) => (
          <li key={c.id}>
            {tag(c.planId)}
            <span>
              手动修正 {c.seconds < 0 ? '−' : '+'}
              {fmt.clock(c.seconds)}
            </span>
            <button onClick={() => store.removeCorrection(c.id)}>撤销</button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------- 月历 ----------
const met = (d) => d.status === 'done' || d.status === 'overtime';

function MonthPanel() {
  const { selected, month } = useUI();
  const info = store.month(...month);
  const ids = selected.filter((id) => id.startsWith('t')).map((id) => id.slice(1));
  const days = ids.length ? ids.sort().map(store.day) : [];
  const date = days.length === 1 ? days[0].date : month.join() === '2026,12' ? TODAY : null;
  const day = date && store.day(date);
  const past = info.days.filter((d) => d.date <= TODAY && d.target);
  return (
    <>
      {days.length > 1 ? (
        <Section title={`选中 ${days.length} 天`}>
          <Rows
            list={[
              ['已学', fmt.minutes(days.reduce((n, d) => n + d.studied, 0) / 60)],
              ['目标', fmt.minutes(days.reduce((n, d) => n + d.target, 0))],
              ['达标', `${days.filter(met).length} 天`],
            ]}
          />
        </Section>
      ) : (
        day && <OneDay day={day} />
      )}
      <Section title={`${month[1]}月合计`} extra={<span>达标 {past.filter(met).length} 天</span>}>
        <Rows
          list={[
            ['已学', `${fmt.hours(info.studied / 60)} / ${fmt.hours(info.target)} 小时`],
            ...(single
              ? [
                  [
                    '学习日',
                    `${info.days.filter((d) => d.target).length} 天，过了 ${past.length} 天`,
                  ],
                  ['没学够', `${past.filter((d) => d.status === 'missed').length} 天`],
                ]
              : info.plans.map((r) => [
                  r.plan.name,
                  `${fmt.hours(r.studied / 60)} / ${fmt.hours(r.target)}`,
                  COLORS[r.plan.id],
                ])),
          ]}
        />
      </Section>
      {date && <Todos date={date} key={date} />}
    </>
  );
}

function OneDay({ day }) {
  const pending = store.pending().filter((p) => p.date === day.date);
  return (
    <>
      <Section
        title={`${fmt.dayName(day.date)} ${fmt.weekday(day.date)}`}
        extra={<button onClick={() => ui.open(day.date)}>打开</button>}
      >
        {day.target || day.studied ? (
          <Rows
            list={day.entries
              .filter((e) => e.target || e.studied)
              .map((e) => [
                single ? '已学' : e.plan.name,
                `${fmt.hm(e.studied / 60)} / ${fmt.hm(e.target)}`,
                !single && COLORS[e.planId],
              ])}
          />
        ) : (
          <p className="none">休息日</p>
        )}
        {pending.map((p) => (
          <p className="short" key={p.id}>
            <span>
              {single ? '' : p.planName}没学够 {p.minutes} 分钟
            </span>
            <button onClick={() => arrange(p, 'spread')}>均分</button>
            <button onClick={() => arrange(p, 'nextDay')}>顺延</button>
          </p>
        ))}
      </Section>
      {day.sessions.length > 0 && <Records day={day} />}
      <Adjust day={day} />
    </>
  );
}

// ---------- 计划 ----------
function PlanPanel() {
  const { selected } = useUI();
  const node = stage.graph?.nodes.find((n) => n.id === selected.at(-1));
  const plan = store.plan(node?.plan?.id ?? store.timer().planId);
  const week = node?.kind === 'week' ? node.week : null;
  const pace = forecast(plan, plan.left, plan.due);
  const { current } = plan;
  return (
    <>
      {week && (
        <Section title={`${fmt.date(week.from)}–${fmt.date(week.to)}`}>
          <ul className="records">
            {week.days.map((d) => (
              <li key={d.date} onDoubleClick={() => ui.open(d.date)}>
                <span>
                  {fmt.weekdayShort(d.date)} {Number(d.date.slice(8))} 日
                </span>
                <em>
                  {d.target
                    ? d.studied / 60 >= d.target - 0.5
                      ? ''
                      : `差 ${fmt.hm(Math.ceil(d.target - d.studied / 60))}`
                    : d.studied
                      ? ''
                      : '休息日'}
                </em>
                <b>{d.studied ? fmt.hm(d.studied / 60) : d.target ? '0:00' : ''}</b>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section
        title={plan.name}
        extra={
          <button onClick={() => ui.set({ form: { type: 'plan', planId: plan.id } })}>编辑</button>
        }
      >
        {plan.goal && <p className="goal">{plan.goal}</p>}
        <Rows
          list={[
            ['已学', `${fmt.hours(plan.studied / 60)} / ${fmt.hours(plan.estimate)} 小时`],
            ['期限', `${near(plan.due)}，还有 ${diffDays(TODAY, plan.due)} 天`],
            ['每天', fmt.minutes(plan.daily)],
            ['学习日', fmt.weekdays(plan.weekdays)],
            pace && ['照现在的速度', pace.short],
          ]}
        />
        <Bars plan={plan} />
      </Section>
      {current && (
        <Section title={plan.staged ? current.name : '这个计划'}>
          {plan.staged && (
            <Rows
              list={[
                [
                  '已学',
                  `${fmt.hours(current.studied / 60)} / ${fmt.hours(current.estimate)} 小时`,
                ],
                ['期限', current.due ? near(current.due) : '没有设'],
              ]}
            />
          )}
          <p className="acts">
            {plan.staged && plan.stages.some((s) => s.state === 'upcoming') && (
              <button onClick={() => finish(plan.id)}>完成，开始下一个</button>
            )}
            <button onClick={() => ui.set({ form: { type: 'extend', planId: plan.id } })}>
              延长
            </button>
          </p>
        </Section>
      )}
    </>
  );
}
