// 左页：有几个阶段的计划是目录，看着的那个阶段在目录里展开；只有一个阶段的直接是这一本的概况。
// 日子按周排成一段文字：每个日期下面的线是学了目标的几成。最下面夹着没学够的条子。
import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, diffDays, fmt, store, TODAY, weekdayOf } from '../store.js';
import {
  against,
  cn,
  dayOfMonth,
  finishDate,
  mondayOf,
  near,
  pagesOf,
  stageStart,
} from './book.js';
import { openMenu, openPop, useData, useLive } from './ui.jsx';

const hours = (seconds) => fmt.hours(seconds / 60);

/** 三个数：学了多少、期限、照现在的速度 */
export function Figures({ plan, stage }) {
  const left = stage.estimate - stage.studied / 60;
  const finish = stage.state === 'current' ? finishDate(plan, left) : null;
  return (
    <dl className="figures">
      <div>
        <dt>已学</dt>
        <dd>
          {hours(stage.studied)}
          <small> / {fmt.hours(stage.estimate)} 小时</small>
        </dd>
        <dd className="sub">{fmt.percent(stage.progress)}</dd>
      </div>
      <div>
        <dt>期限</dt>
        <dd>{stage.due ? near(stage.due) : '没定'}</dd>
        <dd className="sub">
          {stage.end
            ? against(stage.due, stage.end)
            : stage.daysLeft !== null && `还有 ${stage.daysLeft} 天`}
        </dd>
      </div>
      {stage.end ? (
        <div>
          <dt>完成</dt>
          <dd>{near(stage.end)}</dd>
          <dd className="sub">用了 {diffDays(stage.start, stage.end) + 1} 天</dd>
        </div>
      ) : (
        <div>
          <dt>照最近 14 天</dt>
          <dd>{finish ? near(finish) : '学不完'}</dd>
          <dd className={`sub ${finish > stage.due ? 'late' : ''}`}>
            {against(stage.due, finish)}
          </dd>
        </div>
      )}
    </dl>
  );
}

/** 按周排的日子。放得下几周就排几周，看着的那天总在里面 */
function Weeks({ planId, from, to, date, go }) {
  useLive(() => Math.floor(store.now().minute));
  const ref = useRef(null);
  const [rows, setRows] = useState(6);
  useLayoutEffect(() => {
    const read = () => setRows(Math.max(2, Math.floor((ref.current.clientHeight - 22) / 22)));
    read();
    const ro = new ResizeObserver(read);
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const pages = new Map(pagesOf(planId).map((p) => [p.date, p]));
  const first = mondayOf(from);
  const count = Math.floor(diffDays(first, to) / 7) + 1;
  const now = Math.floor(diffDays(first, date) / 7);
  const ahead = rows >= 7 ? 2 : rows >= 4 ? 1 : 0; // 往后露几周
  const start = Math.max(0, Math.min(now - rows + 1 + ahead, count - rows));
  const weeks = Array.from({ length: Math.min(rows, count) }, (_, i) =>
    addDays(first, (start + i) * 7),
  );
  return (
    <div className="weeks" ref={ref}>
      <table>
        <thead>
          <tr>
            <th />
            {[...'一二三四五六日'].map((d) => (
              <th key={d}>{d}</th>
            ))}
            <th>小时</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((monday, i) => {
            const days = Array.from({ length: 7 }, (_, n) => addDays(monday, n));
            const sum = days.reduce(
              (s, d) => s + (d >= from && d <= to ? (pages.get(d)?.studied ?? 0) : 0),
              0,
            );
            const named = days.find((d) => dayOfMonth(d) === 1) ?? (i ? null : days[0]);
            return (
              <tr key={monday}>
                <th>{named && `${Number(named.slice(5, 7))}月`}</th>
                {days.map((d) => {
                  const p = pages.get(d);
                  const inside = d >= from && d <= to;
                  return (
                    <td key={d}>
                      {inside && (
                        <button
                          className={[
                            !p && 'off',
                            d > TODAY && 'future',
                            d === TODAY && 'today',
                            d === date && 'here',
                          ]
                            .filter(Boolean)
                            .join(' ')}
                          data-tip={
                            d > TODAY || !p
                              ? undefined
                              : `${fmt.date(d)}　${p.studied >= 60 ? fmt.seconds(p.studied) : '没学'}`
                          }
                          onClick={() => go(d)}
                        >
                          {dayOfMonth(d)}
                          {p && d <= TODAY && (
                            <i style={{ width: `${Math.min(1, p.ratio) * 100}%` }} />
                          )}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="sum">{sum >= 60 ? hours(sum) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 拆分：自己定后面几天各加多少 */
function SplitForm({ item, close }) {
  const plan = store.plan(item.planId);
  const days = Array.from({ length: 21 }, (_, i) => addDays(TODAY, i + 1))
    .filter((d) => plan.weekdays.includes(weekdayOf(d)))
    .slice(0, 6);
  const [parts, setParts] = useState(() => days.map((_, i) => (i ? 0 : item.minutes)));
  const sum = parts.reduce((a, b) => a + b, 0);
  const set = (i, value) =>
    setParts(parts.map((v, n) => (n === i ? Math.max(0, Math.min(item.minutes, value || 0)) : v)));
  return (
    <form
      className="split-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (sum !== item.minutes) return;
        store.arrange(
          item.id,
          days.map((date, i) => ({ date, minutes: parts[i] })).filter((it) => it.minutes),
        );
        close();
      }}
    >
      <h3>拆分 {fmt.minutes(item.minutes)}</h3>
      {days.map((d, i) => (
        <label key={d}>
          <span>
            {fmt.dayName(d)} {fmt.weekdayShort(d)}
          </span>
          <input
            className="field"
            type="number"
            min="0"
            step="5"
            data-autofocus={i ? undefined : true}
            value={parts[i]}
            onChange={(e) => set(i, Number(e.target.value))}
          />
          分钟
        </label>
      ))}
      <footer>
        <span className={sum === item.minutes ? '' : 'late'}>
          {sum === item.minutes
            ? '正好分完'
            : sum < item.minutes
              ? `还剩 ${item.minutes - sum} 分钟`
              : `多了 ${sum - item.minutes} 分钟`}
        </span>
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn solid" disabled={sum !== item.minutes}>
          拆分
        </button>
      </footer>
    </form>
  );
}

const HOW = { spread: '均分', nextDay: '顺延', split: '拆分' };
/** 夹条：没学够的，和最近怎么安排的 */
function Slips({ planId, go }) {
  const pending = store.pending().filter((p) => p.planId === planId);
  const done = new Map();
  for (let i = -7; i < 0; i++)
    for (const a of store.day(addDays(TODAY, i)).adjustments)
      if (a.planId === planId) done.set(a.id, a);
  if (!pending.length && !done.size) return null;
  return (
    <div className="slips">
      {pending.map((p) => (
        <section className="slip" key={p.id}>
          <p>
            <button onClick={() => go(p.date)}>{fmt.dayName(p.date)}没学够</button>
            <b>差 {fmt.minutes(p.minutes)}</b>
          </p>
          <div>
            <button
              className="btn"
              data-tip={`后面 5 个学习日，每天多 ${Math.ceil(p.minutes / 5)} 分钟`}
              onClick={() => store.arrange(p.id, 'spread')}
            >
              均分
            </button>
            <button
              className="btn"
              data-tip="都加到下一个学习日"
              onClick={() => store.arrange(p.id, 'nextDay')}
            >
              顺延
            </button>
            <button
              className="btn"
              onClick={(e) =>
                openPop(e.currentTarget, (close) => <SplitForm item={p} close={close} />)
              }
            >
              拆分…
            </button>
          </div>
        </section>
      ))}
      {[...done.values()].map((a) => {
        const minutes = a.items.reduce((sum, i) => sum + i.minutes, 0);
        return (
          <p className="moved" key={a.id}>
            <span>
              {fmt.date(a.from)}的 {minutes} 分钟，{HOW[a.mode]}到 {fmt.date(a.items[0].date)}
              {a.items.length > 1 && `至 ${fmt.date(a.items.at(-1).date)}`}
            </span>
            <button className="text-btn" onClick={() => store.undoAdjustment(a.id)}>
              撤销
            </button>
          </p>
        );
      })}
    </div>
  );
}

/** 延长：再加多少小时、到哪天 */
export function ExtendForm({ planId, stage, close }) {
  const [add, setAdd] = useState(20);
  const [due, setDue] = useState(addDays(stage.due ?? TODAY, 14));
  return (
    <form
      className="split-form"
      onSubmit={(e) => {
        e.preventDefault();
        store.extendStage(planId, add * 60, due);
        close();
      }}
    >
      <h3>延长{stage.name}</h3>
      <label>
        <span>多学</span>
        <input
          className="field"
          type="number"
          min="0"
          step="5"
          data-autofocus
          value={add}
          onChange={(e) => setAdd(Number(e.target.value))}
        />
        小时
      </label>
      <label>
        <span>期限</span>
        <input
          className="field date"
          type="date"
          value={due}
          min={TODAY}
          onChange={(e) => setDue(e.target.value)}
        />
      </label>
      <footer>
        <span />
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn solid">延长</button>
      </footer>
    </form>
  );
}
export const stageMenu = (e, planId, stage) => {
  const anchor = e.currentTarget;
  openMenu(e, [
    {
      label: '完成，开始下一个',
      disabled: stage.state !== 'current',
      run: () => store.finishStage(planId),
    },
    {
      label: '延长…',
      disabled: stage.state !== 'current',
      run: () =>
        openPop(anchor, (close) => <ExtendForm planId={planId} stage={stage} close={close} />),
    },
  ]);
};

export function ChapterPage({ date, planId, go, size }) {
  useData();
  const plan = store.plan(planId);
  const tight = size.w < 385;
  const vars = {
    '--inner': `${tight ? 18 : size.w > 500 ? 46 : 36}px`,
    '--outer': `${tight ? 16 : size.w > 500 ? 40 : 30}px`,
  };
  const now = plan.staged
    ? plan.stages.findLastIndex((s, i) => (stageStart(plan, i) ?? '9999') <= date)
    : 0;
  const stage = plan.stages[Math.max(0, now)];
  const from = stageStart(plan, plan.stages.indexOf(stage));
  const to = stage.end ?? stage.due ?? plan.due;
  const open = (
    <>
      <Figures plan={plan} stage={stage} />
      <Weeks planId={planId} from={from} to={to} date={date} go={go} />
    </>
  );
  return (
    <div className={`chapter ${tight ? 'tight' : ''}`} style={vars}>
      <header className="run">
        <span>{plan.staged ? plan.name : ''}</span>
        <span>{plan.staged ? plan.goal : ''}</span>
      </header>
      {plan.staged ? (
        <ol className="contents">
          {plan.stages.map((s, i) => (
            <li key={s.id} className={s === stage ? 'open' : ''} data-state={s.state}>
              <button
                className="line"
                onClick={() => stageStart(plan, i) && go(s === stage ? TODAY : stageStart(plan, i))}
                onContextMenu={(e) => stageMenu(e, planId, s)}
              >
                <span className="no">{cn(i + 1)}</span>
                <span className="name">{s.name}</span>
                <span className="leader" />
                <span className="at">{s.start ? fmt.date(s.start) : '还没开始'}</span>
              </button>
              {s === stage ? (
                <>
                  <p className="aim">{s.goal}</p>
                  {open}
                </>
              ) : (
                <p className="aim">
                  {s.goal}
                  <span>
                    {s.state === 'done'
                      ? `学了 ${hours(s.studied)} 小时`
                      : `预估 ${fmt.hours(s.estimate)} 小时`}
                  </span>
                </p>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <>
          <h2 className="book-title">{plan.name}</h2>
          <p className="aim">
            {plan.goal && `${plan.goal}　`}
            {fmt.weekdays(plan.weekdays)}，每天 {fmt.minutes(plan.daily)}
          </p>
          {open}
        </>
      )}
      <Slips planId={planId} go={go} />
    </div>
  );
}
