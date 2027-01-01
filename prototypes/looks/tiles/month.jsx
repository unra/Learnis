// 月历页的窗格：月历、那天、本月。
import { fmt, store } from '../store.js';
import { AddRecord, Meter, Records, shortDate } from './today.jsx';
import { Button, colorOf, useTick, useUi } from './ui.jsx';

const WEEK = '一二三四五六日';
const single = store.mode === 'single';
const planIds = store.plans().map((p) => p.id);

export function Calendar() {
  useTick();
  const ui = useUi();
  const [y, m] = ui.month.split('-').map(Number);
  const { days, offset } = store.month(y, m);
  const stages = single ? store.plan(1).stages : [];
  return (
    <div className="calendar" style={{ '--weeks': Math.ceil((offset + days.length) / 7) }}>
      {[...WEEK].map((d) => (
        <span key={d} className="weekday">
          周{d}
        </span>
      ))}
      {days.map((day, i) => (
        <div
          key={day.date}
          className={`cell is-${day.status} ${day.date === store.today ? 'is-today' : ''} ${day.date === ui.picked ? 'is-picked' : ''}`}
          style={i ? undefined : { gridColumnStart: offset + 1 }}
          data-date={day.date}
          onPointerDown={() => ui.setPicked(day.date)}
          onDoubleClick={() => ui.openDay(day.date)}
          onContextMenu={(e) =>
            ui.menu(e, [
              { label: '打开这天', keys: '双击', run: () => ui.openDay(day.date) },
              ...store
                .pending()
                .filter((p) => p.date === day.date)
                .flatMap((p) => [
                  { label: `均分差的 ${p.minutes} 分钟`, run: () => store.arrange(p.id, 'spread') },
                  {
                    label: `顺延差的 ${p.minutes} 分钟`,
                    run: () => store.arrange(p.id, 'nextDay'),
                  },
                ]),
            ])
          }
        >
          <div className="cell-top">
            <b>{Number(day.date.slice(8))}</b>
            <span>
              {day.status === 'rest' ? (
                ''
              ) : day.date > store.today ? (
                <i>{fmt.hm(day.target)}</i>
              ) : (
                <>
                  <em>{fmt.hm(day.studied / 60)}</em>
                  {(day.status === 'missed' || day.status === 'progress') && (
                    <i className="goal-of">/{fmt.hm(day.target)}</i>
                  )}
                </>
              )}
            </span>
          </div>
          {single ? <DayCloth day={day} /> : <PlanCloths day={day} />}
          <Mark day={day} stages={stages} />
        </div>
      ))}
    </div>
  );
}

const FULL = 200; // 布挂满一格是多少分钟
const long = (minutes) => `${Math.min(1, minutes / FULL) * 100}%`;

/** 单计划的一格：一整块布，长短是学了多久；缝线分开每一段，写着几点开始 */
function DayCloth({ day }) {
  const target = day.entries[0]?.target ?? 0;
  return (
    <div className="hang is-single">
      <div className="spot" style={{ '--plan': colorOf(1) }}>
        {target > 0 && <u style={{ height: long(target) }} />}
        <div className="towel is-1" style={{ height: long(day.studied / 60) }}>
          {day.sessions.map((s) => (
            <span
              key={s.id}
              style={{ flexGrow: s.to - s.from }}
              data-tip={`${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}\n${fmt.minutes(s.to - s.from)}`}
            >
              {s.to - s.from >= 36 && (
                <>
                  {fmt.time(s.from)}
                  <small>{fmt.hm(s.to - s.from)}</small>
                </>
              )}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 多计划的一格：每个计划固定挂在一个位置，浅色是目标 */
function PlanCloths({ day }) {
  return (
    <div className="hang">
      {planIds.map((id) => {
        const e = day.entries.find((x) => x.planId === id);
        if (!e || (!e.target && !e.studied)) return <div key={id} className="spot" />;
        return (
          <div
            key={id}
            className="spot"
            style={{ '--plan': colorOf(id) }}
            data-tip={`${e.plan.name}\n${day.date > store.today ? '' : `已学 ${fmt.seconds(e.studied)}，`}${e.target ? `目标 ${fmt.minutes(e.target)}` : '休息日'}`}
          >
            <u style={{ height: long(e.target) }} />
            <div className={`towel is-${id}`} style={{ height: long(e.studied / 60) }} />
          </div>
        );
      })}
    </div>
  );
}

/** 格子底下一行小字：只写值得说的 */
function Mark({ day, stages }) {
  const moved = day.entries.reduce((a, e) => a + e.incoming - e.outgoing, 0);
  const owed = day.entries.reduce((a, e) => a + e.pending, 0);
  const begin = stages.find((s) => s.start === day.date);
  const done = stages.find((s) => s.end === day.date);
  const due = stages.find((s) => s.due === day.date && !s.end);
  const text = done
    ? `${done.name}做完`
    : begin
      ? `开始${begin.name}`
      : due
        ? `${due.name}期限`
        : owed
          ? `差 ${owed} 分钟`
          : moved
            ? `${moved > 0 ? '调入' : '调出'} ${Math.abs(moved)}`
            : '';
  return <span className={`mark ${owed && !done && !begin ? 'is-owed' : ''}`}>{text}</span>;
}

const STATUS = {
  rest: '休息日',
  studied: '休息日，也学了',
  future: '还没到',
  progress: '还没学完',
  done: '达标',
  overtime: '达标，还多学了',
  missed: '没学够',
};

export function ThatDay() {
  useTick();
  const ui = useUi();
  const day = store.day(ui.picked);
  const shown = day.entries.filter((e) => e.target || e.studied);
  const left = day.todos.filter((t) => !t.done).length;
  return (
    <div className="thatday">
      <div className="thatday-head">
        <span>{STATUS[day.status]}</span>
        <span>
          {ui.picked <= store.today && (
            <Button
              onClick={(e) =>
                ui.pop(e, `补录 ${fmt.date(ui.picked)}`, (close) => (
                  <AddRecord date={ui.picked} close={close} />
                ))
              }
            >
              补录
            </Button>
          )}
          <Button onClick={() => ui.openDay(ui.picked)}>打开这天</Button>
        </span>
      </div>
      {shown.map((e) => (
        <div key={e.planId} className="thatday-plan" style={{ '--plan': colorOf(e.planId) }}>
          {!single && <span className="name">{e.plan.name}</span>}
          <Meter entry={e} />
          <span className="ratio">
            {fmt.hm(e.studied / 60)}
            <i>/{fmt.hm(e.target)}</i>
          </span>
        </div>
      ))}
      {day.adjustments.map((a) => (
        <p key={a.id} className="line">
          {shortDate(a.from)} 差的 {a.items.reduce((s, i) => s + i.minutes, 0)} 分钟调到{' '}
          {shortDate(a.items[0].date)}
          {a.items.length > 1 ? ` 起 ${a.items.length} 天` : ''}
        </p>
      ))}
      {day.todos.length > 0 && (
        <p className="line">
          待办 {day.todos.length} 件{left ? `，剩 ${left}` : '，都做完了'}
        </p>
      )}
      {day.sessions.length > 0 && <Records date={ui.picked} />}
    </div>
  );
}

export function Total() {
  useTick();
  const ui = useUi();
  const [y, m] = ui.month.split('-').map(Number);
  const month = store.month(y, m);
  const count = (list) => month.days.filter((d) => list.includes(d.status)).length;
  let rows;
  if (single) {
    // 按周：这个月每一周学了多少
    const weeks = [];
    month.days.forEach((d, i) => (weeks[Math.floor((month.offset + i) / 7)] ??= []).push(d));
    rows = weeks.map((w) => ({
      name: `${Number(w[0].date.slice(8))}–${Number(w.at(-1).date.slice(8))}日`,
      studied: w.reduce((a, d) => a + d.studied, 0) / 60,
      target: w.reduce((a, d) => a + d.target, 0),
      color: colorOf(1),
      now: w.some((d) => d.date === store.today),
    }));
  } else
    rows = month.plans.map((r) => ({
      name: r.plan.name,
      studied: r.studied / 60,
      target: r.target,
      color: colorOf(r.plan.id),
      now: true,
    }));
  const most = Math.max(1, ...rows.map((r) => Math.max(r.studied, r.target)));
  return (
    <div className="total">
      {rows.map((r) => (
        <div
          key={r.name}
          className={`total-row ${r.now ? 'is-now' : ''}`}
          style={{ '--plan': r.color }}
        >
          <span className="name">{r.name}</span>
          <span
            className="track"
            style={{ '--goal': r.target / most, '--done': r.studied / most }}
          />
          <span className="ratio">
            {fmt.hours(r.studied)}
            <i>/{fmt.hours(r.target)}</i>
          </span>
        </div>
      ))}
      <p className="line">
        达标 {count(['done', 'overtime'])} 天，没学够 {count(['missed'])} 天
      </p>
    </div>
  );
}

export function monthPanes(ui, spec) {
  const [y, m] = ui.month.split('-').map(Number);
  const month = store.month(y, m);
  return {
    calendar: {
      title: `${m}月`,
      brief: '',
      body: <Calendar />,
      spec: spec('calendar', [500, 360], [800, 600]),
    },
    thatday: {
      title: `${fmt.dayName(ui.picked)} ${fmt.weekday(ui.picked)}`,
      body: <ThatDay />,
      spec: spec('thatday', [240, 110], [366, 236]),
    },
    total: {
      title: '本月',
      body: <Total />,
      foot: `合计 ${fmt.hours(month.studied / 60)} / ${fmt.hours(month.target)} 小时`,
      spec: spec('total', [240, 90], [366, single ? 196 : 166]),
    },
  };
}
