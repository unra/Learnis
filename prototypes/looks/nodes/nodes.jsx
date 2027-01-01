// 各种节点的样子。位置和大小由排版给，这里只管里面写什么。
import { useRef } from 'react';
import { diffDays, fmt, store, TODAY } from '../store.js';
import { Icon } from './kit.jsx';
import { thick } from './layout-today.js';
import { finish } from './menus.js';
import { arrange, COLORS, forecast, near, nextStudyDays, single, ui, useTick } from './ui.js';

const box = ({ x, y, w, h }) => ({ left: x, top: y, width: w, height: h });

/** 节点的壳：位置、选中、左边的一排针脚 */
function Node({ n, on, cls = '', children, ...rest }) {
  return (
    <section
      className={`node ${n.kind} ${cls} ${on ? 'on' : ''}`}
      style={{ ...box(n), '--c': n.color }}
      data-node={n.id}
      {...rest}
    >
      {children}
    </section>
  );
}

/** 针脚：接上的亮着，空着的是还没学的 */
function Pins({ list, used = list.length, pins = list.length, pitch, side = 'left' }) {
  const size = thick(pitch);
  const bar = (from, to) =>
    list
      .slice(from, to)
      .map((y) => `M0 ${y}H6`)
      .join('');
  return (
    <svg className={`pins ${side}`} width="6" height="100%">
      <path className="full" d={bar(0, used)} strokeWidth={size} />
      <path className="empty" d={bar(used, pins)} strokeWidth={size} />
    </svg>
  );
}

/** 每秒跟着走的文字 */
export function Live({ get, ...rest }) {
  const ref = useRef(null);
  useTick(() => {
    const text = get();
    if (ref.current.textContent !== text) ref.current.textContent = text;
  });
  return <span ref={ref} {...rest} />;
}

const left = (e) => Math.ceil(Math.max(0, e.target - e.studied / 60));

function Session({ n, on }) {
  const { s } = n;
  const live = s.open && store.timer().running;
  const range = `${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}`;
  return (
    <Node
      n={{ ...n, color: single ? null : s.plan.color && `var(--p${s.planId})` }}
      on={on}
      cls={live ? 'live' : ''}
      data-tip={`${s.plan.name} ${range}，${fmt.minutes(s.to - s.from)}${s.note ? `，${s.note}` : ''}${s.source === 'manual' ? '，补录' : ''}`}
    >
      <header>{n.w < 92 ? fmt.time(s.from) : range}</header>
      <b>{fmt.hm(s.to - s.from)}</b>
      {n.w > 120 && s.note && <small>{s.note}</small>}
    </Node>
  );
}

function Fix({ n, on }) {
  return (
    <Node n={n} on={on} data-tip="在计时读数上拖动记下的">
      <header>手动修正</header>
      <b>+{fmt.hm(Math.round(n.s.fix / 60))}</b>
    </Node>
  );
}

const STATUS = {
  rest: '休息日',
  studied: '休息日也学了',
  future: '还没到',
  done: '达标',
  overtime: '达标，多学了',
  progress: '还没学完',
  missed: '没学够',
};

/** 单计划：今天这一天。针脚旁边写着这几股是什么 */
function Day({ n, on }) {
  const { e, day, pinList, sockets, marks } = n;
  return (
    <Node n={{ ...n, color: null }} on={on}>
      <header>
        {fmt.dayName(day.date)}
        <i>{STATUS[day.status]}</i>
      </header>
      {marks.map((m) => (
        <p key={m.name} className={m.big ? 'mark big' : 'mark'} style={{ top: m.y }}>
          {m.name} <b>{fmt.hm(m.value)}</b>
        </p>
      ))}
      {e.target > 0 && (
        <footer>
          目标 <b>{fmt.hm(e.target)}</b>
          {e.incoming > 0 && <span>调入 {e.incoming} 分钟</span>}
          {e.outgoing > 0 && <span>调出 {e.outgoing} 分钟</span>}
        </footer>
      )}
      <Pins list={pinList} used={sockets.used} pitch={sockets.pitch} />
    </Node>
  );
}

/** 多计划：今天分给这个计划的时间 */
function Plan({ n, on }) {
  const { e, day, pinList, sockets, h } = n;
  const today = day.date === TODAY;
  const later = day.date > TODAY;
  const t = store.timer();
  const live = today && t.running && t.planId === e.planId;
  const more = left(e);
  const plan = store.plan(e.planId);
  const go = () => (live ? store.pause() : store.start(e.planId));
  return (
    <Node
      n={{ ...n, color: `var(--p${e.planId})` }}
      on={on}
      cls={`${live ? 'live' : ''} ${h < 40 ? 'flat' : h < 80 ? 'low' : ''}`}
      onDoubleClick={today ? go : undefined}
    >
      <header>
        {e.plan.name}
        {h < 40 && <i>{e.isStudyDay ? '没有安排' : '休息日'}</i>}
      </header>
      {h >= 40 && (
        <p className="read">
          {later ? (
            <>
              <b>{fmt.hm(e.target)}</b>
              {e.incoming > 0 && <em>含调入 {e.incoming} 分钟</em>}
            </>
          ) : (
            <>
              <b>{fmt.hm(e.studied / 60)}</b>
              <span> / {fmt.hm(e.target)}</span>
              <em>
                {e.extra >= 60
                  ? `多学 ${fmt.hm(e.extra / 60)}`
                  : more
                    ? `${today ? '还差' : '差'} ${fmt.hm(more)}`
                    : '达标'}
              </em>
            </>
          )}
        </p>
      )}
      {h >= 80 && (
        <p className="sum">
          <span className="meter" style={{ '--v': plan.progress }} />共{' '}
          {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时
        </p>
      )}
      {today && (
        <button
          className="go"
          onClick={go}
          data-tip={live ? '暂停' : `开始学${e.plan.name}`}
          aria-label={live ? '暂停' : `开始学${e.plan.name}`}
        >
          <Icon name={live ? 'pause' : 'play'} />
        </button>
      )}
      <Pins list={pinList} used={sockets.used} pitch={sockets.pitch} />
    </Node>
  );
}

const stageNote = (s) =>
  s.state === 'done'
    ? `${fmt.date(s.end)}做完${s.due ? (s.end > s.due ? `，晚 ${diffDays(s.due, s.end)} 天` : '') : ''}`
    : s.state === 'upcoming'
      ? '还没开始'
      : s.start > TODAY
        ? `${fmt.dayName(s.start)}开始`
        : `${fmt.date(s.start)}开始`;

/** 最近 14 天 */
export function Bars({ plan }) {
  const days = plan.recent;
  const top = Math.max(...days.map((d) => Math.max(d.target, d.studied / 60)), 1);
  return (
    <figure>
      <figcaption>最近 14 天，平均每天 {fmt.hm(plan.average / 60)}</figcaption>
      <div className="bars">
        {days.map((d) => (
          <span
            key={d.date}
            className={d.date === TODAY ? 'now' : ''}
            style={{ '--t': d.target / top, '--v': d.studied / 60 / top }}
            onDoubleClick={() => ui.open(d.date)}
            data-tip={`${fmt.dayName(d.date)} ${fmt.hm(d.studied / 60)}${d.target ? ` / ${fmt.hm(d.target)}` : '，休息日'}`}
          />
        ))}
      </div>
    </figure>
  );
}

/** 一个阶段 */
function Stage({ n, on }) {
  const { stage: s, plan, main, h, pinList, pitch } = n;
  const pace = s.state === 'current' ? forecast(plan, s.left, s.due) : null;
  return (
    <Node n={n} on={on} cls={`${s.state} ${main ? 'main' : 'mini'}`}>
      <header>
        {s.name}
        <i>{fmt.percent(s.progress)}</i>
      </header>
      {!main && (
        <p>
          {s.state === 'done' ? stageNote(s) : `${fmt.hours(s.estimate)} 小时，${stageNote(s)}`}
        </p>
      )}
      {main && (
        <>
          <p className="read">
            <b>{fmt.hours(s.studied / 60)}</b>
            <span> / {fmt.hours(s.estimate)} 小时</span>
          </p>
          <span className="meter" style={{ '--v': Math.min(1, s.progress) }} />
          <dl>
            <div>
              <dt>{s.end ? '做完' : '期限'}</dt>
              <dd>
                {s.end
                  ? near(s.end)
                  : s.due
                    ? `${near(s.due)}${s.daysLeft >= 0 ? `，还有 ${s.daysLeft} 天` : ''}`
                    : '没有设'}
              </dd>
            </div>
            {pace && (
              <div>
                <dt>照现在</dt>
                <dd>{pace.text}</dd>
              </div>
            )}
          </dl>
          {h > 210 && <Bars plan={plan} />}
        </>
      )}
      {pinList && <Pins list={pinList} pitch={pitch} />}
    </Node>
  );
}

/** 悬着的线头从这里出来：没学够的，或者已经安排到别处的 */
function Loose({ n, on, split }) {
  const { item, adjustment: a, minutes, planId } = n;
  const name = store.plans().find((p) => p.id === planId).name;
  const when = `${fmt.dayName(n.date)}${single ? '' : ` ${name}`}`;
  if (a)
    return (
      <Node n={n} on={on} cls="done">
        <p>
          {when} <b>调出 {minutes} 分钟</b>
        </p>
        <button onClick={() => store.undoAdjustment(a.id)}>撤销</button>
      </Node>
    );
  const draft = split?.id === item.id ? split.items : null;
  const rest = minutes - Object.values(draft ?? {}).reduce((x, y) => x + y, 0);
  return (
    <Node n={n} on={on}>
      <p>
        {when} <b>{draft ? `还有 ${rest} 分钟没接` : `没学够 ${minutes} 分钟`}</b>
      </p>
      {draft ? (
        <>
          <button
            className="main"
            disabled={rest > 0}
            onClick={() =>
              arrange(
                item,
                Object.entries(draft)
                  .filter(([, m]) => m)
                  .map(([date, m]) => ({ date, minutes: m })),
              )
            }
          >
            确定
          </button>
          <button onClick={() => ui.set({ split: null })}>取消</button>
        </>
      ) : (
        <>
          <button data-tip="分到后面 5 个学习日" onClick={() => arrange(item, 'spread')}>
            均分
          </button>
          <button
            data-tip={`加到${fmt.dayName(nextStudyDays(planId, 1)[0])}`}
            onClick={() => arrange(item, 'nextDay')}
          >
            顺延
          </button>
          <button
            data-tip="自己决定哪天接多少"
            onClick={() => ui.set({ split: { id: item.id, items: {} } })}
          >
            拆分
          </button>
        </>
      )}
    </Node>
  );
}

/** 后面的某一天，线头可以接在它上面 */
function Target({ n, on, split }) {
  const day = store.day(n.date);
  const pending = split && store.pending().find((p) => p.id === split.id);
  const can = pending && nextStudyDays(pending.planId, 5).includes(n.date);
  const mine = split?.items[n.date] ?? 0;
  const rest = pending
    ? pending.minutes - Object.values(split.items).reduce((a, b) => a + b, 0)
    : 0;
  const add = (m) => ui.set({ split: { ...split, items: { ...split.items, [n.date]: mine + m } } });
  const incoming = day.entries.reduce((sum, e) => sum + e.incoming, 0);
  return (
    <Node n={n} on={on} data-date={n.date} onDoubleClick={() => ui.open(n.date)}>
      <p>{n.w > 84 || fmt.dayName(n.date).length < 4 ? fmt.dayName(n.date) : n.date.slice(8)}</p>
      {can ? (
        <div className="step">
          <button disabled={!mine} onClick={() => add(-(mine % 5 || 5))} aria-label="少 5 分钟">
            −
          </button>
          <b>{mine}</b>
          <button disabled={!rest} onClick={() => add(Math.min(5, rest))} aria-label="多 5 分钟">
            +
          </button>
        </div>
      ) : (
        <b>
          {day.target ? fmt.hm(day.target) : '休息'}
          {incoming > 0 && <small> +{incoming}</small>}
        </b>
      )}
    </Node>
  );
}

/** 月历里的一天 */
function Tile({ n, on }) {
  const { day, h } = n;
  const ratio = day.target ? Math.min(1, day.studied / 60 / day.target) : 0;
  const later = day.date > TODAY;
  const incoming = day.entries.reduce((sum, e) => sum + e.incoming, 0);
  const outgoing = day.entries.reduce((sum, e) => sum + e.outgoing, 0);
  const todo = day.todos.filter((t) => !t.done).length;
  return (
    <Node
      n={n}
      on={on}
      cls={`${day.status} ${later ? 'later' : ''} ${n.now ? 'now' : ''} ${h < 42 ? 'low' : ''}`}
      data-date={n.date}
      onDoubleClick={() => ui.open(n.date)}
      data-tip={`${fmt.date(n.date)}，${STATUS[day.status]}${incoming ? `，调入 ${incoming} 分钟` : ''}${outgoing ? `，调出 ${outgoing} 分钟` : ''}${todo ? `，待办 ${todo} 件` : ''}`}
    >
      <b>{Number(n.date.slice(8))}</b>
      {(day.target > 0 || day.studied > 0) && (
        <span>
          {later ? fmt.hm(day.target) : fmt.hm(day.studied / 60)}
          {!later && day.target > 0 && n.w > 84 && <em>/{fmt.hm(day.target)}</em>}
        </span>
      )}
      {day.target > 0 && !later && single && <span className="meter" style={{ '--v': ratio }} />}
      {(day.target > 0 || day.studied > 0) && !later && !single && (
        <span className="meter mix">
          {day.entries.map((e) => (
            <i
              key={e.planId}
              style={{
                background: COLORS[e.planId],
                width: `${(e.studied / 60 / Math.max(day.target, day.studied / 60)) * 100}%`,
              }}
            />
          ))}
        </span>
      )}
    </Node>
  );
}

/** 一周合计 */
function Total({ n, on }) {
  const studied = n.week.reduce((sum, d) => sum + d.studied, 0) / 60;
  const target = n.week.reduce((sum, d) => sum + d.target, 0);
  return (
    <Node n={n} on={on}>
      <p>
        <b>{fmt.hours(studied)}</b>/{fmt.hours(target)}
      </p>
      <p>小时</p>
      <Pins list={n.pinList} used={n.used} pitch={n.pitch} />
    </Node>
  );
}

// ---------- 计划页 ----------

/** 一周：七根柱子是七天 */
function Week({ n, on }) {
  const { week, plan, live } = n;
  const top = plan.daily * 1.3;
  const sum = week.days.reduce((a, d) => a + d.studied, 0) / 60;
  const goal = week.days.reduce((a, d) => a + d.target, 0);
  return (
    <Node
      n={n}
      on={on}
      cls={live ? 'now' : ''}
      data-tip={`${fmt.date(week.from)}–${fmt.date(week.to)}，${fmt.hm(sum)} / ${fmt.hm(goal)}`}
    >
      {week.days.map((d) => (
        <i
          key={d.date}
          style={{ '--t': Math.min(1, d.target / top), '--v': Math.min(1, d.studied / 60 / top) }}
        />
      ))}
    </Node>
  );
}

/** 收起来的一个阶段：几周并成一束 */
function Bundle({ n, on }) {
  return (
    <Node n={n} on={on}>
      <b>{n.weeks.length} 周</b>
      <p>{fmt.hours(n.stage.studied / 60)} 小时</p>
    </Node>
  );
}

/** 还没学的那部分，照现在的速度什么时候学完 */
function Guess({ n, on }) {
  const { stage: s, pace } = n;
  return (
    <Node n={n} on={on} cls={n.h < 60 ? 'tight' : ''} data-tip="照最近 14 天的速度算">
      <b>还剩 {fmt.hours(s.left)} 小时</b>
      {pace && <p>{near(pace.date)}做完</p>}
      {pace?.late ? <p>{pace.late > 0 ? `晚 ${pace.late} 天` : `早 ${-pace.late} 天`}</p> : null}
    </Node>
  );
}

function Gate({ n }) {
  return (
    <Node n={n} cls={n.stage.state}>
      <Pins list={n.pinList} used={n.used} pitch={n.pitch} />
    </Node>
  );
}

/** 阶段节点的内容，接在插板下面 */
function Card({ n, on }) {
  const { stage: s, plan, pace, fold, weeks } = n;
  const toggle = () => ui.set({ folded: { ...ui.get().folded, [`st${s.id}`]: !fold } });
  return (
    <Node n={n} on={on} cls={s.state} onDoubleClick={weeks.length ? toggle : undefined}>
      <header>
        {weeks.length > 0 && (
          <button
            onClick={toggle}
            aria-expanded={!fold}
            data-tip={fold ? '展开每一周' : '收成一束'}
            aria-label={fold ? '展开' : '收起'}
          >
            <Icon name={fold ? 'right' : 'down'} />
          </button>
        )}
        <span>{s.name}</span>
        <i>{s.state === 'upcoming' ? '还没开始' : fmt.percent(s.progress)}</i>
      </header>
      {s.goal && <p>{s.goal}</p>}
      <p className="read">
        <b>{fmt.hours(s.studied / 60)}</b>
        <span> / {fmt.hours(s.estimate)} 小时</span>
      </p>
      {s.state !== 'upcoming' && (
        <span className="meter" style={{ '--v': Math.min(1, s.progress) }} />
      )}
      <p>
        {s.start
          ? s.start > TODAY
            ? `${fmt.dayName(s.start)}开始`
            : `${near(s.start)}–${s.end ? near(s.end) : '现在'}`
          : ''}
      </p>
      <p>
        {s.state === 'done'
          ? s.due && s.end > s.due
            ? `比期限晚 ${diffDays(s.due, s.end)} 天`
            : '按期做完'
          : s.due
            ? `期限 ${near(s.due)}，还有 ${s.daysLeft} 天`
            : '没有设期限'}
      </p>
      {s.state === 'current' && n.h > 176 && (
        <p className="acts">
          {plan.stages.some((it) => it.state === 'upcoming') && (
            <button className="main" onClick={() => finish(plan.id)}>
              完成，开始下一个
            </button>
          )}
          <button onClick={() => ui.set({ form: { type: 'extend', planId: plan.id } })}>
            延长
          </button>
        </p>
      )}
    </Node>
  );
}

/** 多计划：一条支流 */
function Stream({ n, on }) {
  const { plan, h } = n;
  return (
    <Node n={{ ...n, color: COLORS[plan.id] }} on={on}>
      <header>
        {plan.name}
        <i>{fmt.percent(plan.progress)}</i>
      </header>
      <p className="read">
        <b>{fmt.hours(plan.studied / 60)}</b>
        <span> / {fmt.hours(plan.estimate)} 小时</span>
      </p>
      <p>
        每天 {fmt.hm(plan.daily)}，{fmt.weekdays(plan.weekdays)}
      </p>
      {plan.staged && h > 140 && (
        <ol>
          {plan.stages.map((s) => (
            <li key={s.id} className={s.state}>
              <span>{s.name}</span>
              {fmt.hours(s.studied / 60)} / {fmt.hours(s.estimate)}
            </li>
          ))}
        </ol>
      )}
      <Pins list={n.pinList} used={n.used} pitch={n.pitch} />
    </Node>
  );
}

/** 支流的尽头：期限 */
function Due({ n, on }) {
  const { plan, pace, late, h } = n;
  return (
    <Node n={n} on={on} cls={late ? 'late' : ''}>
      <p>
        期限 <b>{near(plan.due)}</b>
      </p>
      <p>还有 {diffDays(TODAY, plan.due)} 天</p>
      {pace && (
        <p>
          {n.w > 160 ? '照现在的速度' : '照现在'} {near(pace.date)}
        </p>
      )}
      {pace && h > 80 && (
        <p>
          <b>
            {pace.late > 0
              ? `晚 ${pace.late} 天，差 ${Math.round(late / 60)} 小时`
              : pace.late < 0
                ? `早 ${-pace.late} 天`
                : '正好赶上'}
          </b>
        </p>
      )}
    </Node>
  );
}

export const NODES = {
  session: Session,
  fix: Fix,
  day: Day,
  plan: Plan,
  stage: Stage,
  loose: Loose,
  target: Target,
  tile: Tile,
  total: Total,
  week: Week,
  bundle: Bundle,
  guess: Guess,
  gate: Gate,
  card: Card,
  stream: Stream,
  due: Due,
};
