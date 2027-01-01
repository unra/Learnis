// 月历：把这个月的书页拆下来平摊开。一格是一天，里面的小书页和真的那一页一样大小比例、一样的行：
// 一行是一刻钟，学了多少印多少，没学的留着淡线。角线是裁切线，代替格子框。
import { useState } from 'react';
import { diffDays, fmt, store, TODAY, weekdayOf } from '../store.js';
import { hm, lookVars, near, PER_LINE } from './book.js';
import { openMenu, Splitter, useData, useLive } from './ui.jsx';
import { openRecord } from './day.jsx';

/** 一张小书页 */
function Leaf({ entry, future }) {
  const { target, studied, planId } = entry;
  const minutes = studied / 60;
  const lines = Math.ceil(Math.max(target, minutes) / PER_LINE - 0.01);
  if (!lines) return null;
  return (
    <span className={`leaf-mini ${future ? 'future' : ''}`} style={lookVars(planId)}>
      {Array.from({ length: lines }, (_, i) => {
        const room = Math.min(1, Math.max(0, target / PER_LINE - i)); // 目标占这一行多长
        const ink = Math.min(1, Math.max(0, minutes / PER_LINE - i));
        return (
          <i key={i} style={{ '--room': room, '--written': ink }} className={room ? '' : 'over'} />
        );
      })}
    </span>
  );
}

/** 单计划的格子放得下边注：每段几点开始，和它在小书页上的那一行对齐 */
function Starts({ sessions }) {
  let minutes = 0;
  return (
    <span className="starts">
      {sessions.map((s, i) => {
        const line = Math.floor(minutes / PER_LINE);
        minutes += s.to - s.from;
        return (
          <i key={s.id} style={{ '--line': line, '--i': i }}>
            {fmt.time(s.from)}
          </i>
        );
      })}
    </span>
  );
}

const WORD = { missed: '没学够', done: '达标', overtime: '达标', studied: '休息日学了' };

function Cell({ day, stage, picked, onPick, onOpen }) {
  const { date, target, studied, status } = day;
  const future = date > TODAY;
  const entries = day.entries.filter((e) => e.target || e.studied >= 60);
  return (
    <button
      className="cell"
      data-status={status}
      data-date={date}
      aria-current={date === TODAY ? 'date' : undefined}
      aria-selected={picked}
      onClick={onPick}
      onDoubleClick={onOpen}
      onContextMenu={(e) => {
        onPick();
        openMenu(e, [
          { label: '翻开这一天', hint: '双击', run: onOpen },
          {
            label: '补录…',
            disabled: future,
            run: () => openRecord(e.target, date, store.timer().planId),
          },
        ]);
      }}
    >
      <b>{Number(date.slice(8))}</b>
      {stage && <span className="begins">{stage}</span>}
      {day.adjusted && <span className="adjusted" data-tip="有调整" />}
      <span className="leaves">
        {entries.map((e) => (
          <Leaf key={e.planId} entry={e} future={future} />
        ))}
        {store.mode === 'single' && <Starts sessions={day.sessions} />}
      </span>
      <span className="count">
        {target || studied >= 60 ? (
          <>
            {!future && <b>{fmt.hours(studied / 60)}</b>}
            {target > 0 && (future ? fmt.hours(target) : ` / ${fmt.hours(target)}`)}
          </>
        ) : (
          ''
        )}
      </span>
    </button>
  );
}

/** 选中的那天：学了什么、做了什么、怎么调整的 */
function Detail({ date, openDay }) {
  useLive(() => Math.floor(store.now().minute));
  const day = store.day(date);
  const single = store.mode === 'single';
  const entries = day.entries.filter((e) => e.target || e.studied >= 60);
  return (
    <section className="detail">
      <header>
        <h2>
          {near(date)}
          <small>{fmt.weekday(date)}</small>
        </h2>
        <button className="btn" onClick={() => openDay(date)}>
          翻开
        </button>
      </header>
      {!entries.length && <p className="none">休息日</p>}
      {entries.map((e) => (
        <button
          key={e.planId}
          className="row"
          style={lookVars(e.planId)}
          onClick={() => openDay(date, e.planId)}
        >
          <i />
          <span>
            {single ? (WORD[day.status] ?? (date > TODAY ? '目标' : '已学')) : e.plan.name}
          </span>
          <span className="num">
            {date <= TODAY && <b>{hm(e.studied)}</b>}
            {e.target > 0 && `${date <= TODAY ? ' / ' : ''}${fmt.hm(e.target)}`}
          </span>
          {e.pending > 0 && <em>差 {fmt.minutes(e.pending)}，还没安排</em>}
        </button>
      ))}
      {day.adjustments.map((a) => (
        <p key={a.id} className="line-note">
          {a.from === date
            ? `调出 ${a.items.reduce((s, i) => s + i.minutes, 0)} 分钟到 ${near(a.items[0].date)}`
            : `从 ${near(a.from)}调入 ${a.items.find((i) => i.date === date)?.minutes} 分钟`}
        </p>
      ))}
      {day.sessions.length > 0 && (
        <ul className="records" aria-label="学习记录">
          {day.sessions.map((s) => (
            <li key={s.id} style={lookVars(s.planId)}>
              {!single && <i />}
              <span>
                {fmt.time(s.from)}–{s.open ? '' : fmt.time(s.to)}
              </span>
              <span className="grow">{s.note}</span>
              <span className="num">{fmt.hm(s.to - s.from)}</span>
            </li>
          ))}
        </ul>
      )}
      {day.todos.length > 0 && (
        <ul className="todos" aria-label="待办">
          {day.todos.map((t, i) => (
            <li key={t.id} className={t.done ? 'done' : ''}>
              <span className="no">{i + 1}</span>
              <span className="title">{t.title}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** 这个月合计。单计划多看每周，多计划看各本书 */
function Total({ data, weeks }) {
  const single = store.mode === 'single';
  const past = data.days.filter((d) => d.date <= TODAY && d.target);
  const met = past.filter((d) => d.status === 'done' || d.status === 'overtime').length;
  const due = data.days.filter((d) => d.date <= TODAY).reduce((s, d) => s + d.target, 0);
  const most = Math.max(...weeks.map((w) => w.studied), 1);
  return (
    <section className="total">
      <p className="sum">
        <b>{fmt.hours(data.studied / 60)}</b> / {fmt.hours(data.target)} 小时
      </p>
      <p>
        {past.length > 0 && `${past.length} 个学习日，${met} 天达标`}
        {past.length > 0 && data.studied / 60 < due && (
          <span>到今天差 {fmt.minutes(due - data.studied / 60)}</span>
        )}
      </p>
      {single ? (
        <ul className="by-week" style={lookVars(1)}>
          {weeks.map((w) => (
            <li key={w.name}>
              <span>{w.name}</span>
              <i>
                <i style={{ width: `${(w.studied / most) * 100}%` }} />
              </i>
              <span className="num">{w.studied >= 60 ? fmt.hours(w.studied / 60) : ''}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="by-plan">
          {data.plans.map(({ plan, target, studied }) => (
            <li key={plan.id} style={lookVars(plan.id)}>
              <i />
              <span>{plan.name}</span>
              <span className="num">
                <b>{fmt.hours(studied / 60)}</b> / {fmt.hours(target)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

let keptWidth = null;
export function MonthPage({ year, month, picked, pick, openDay }) {
  useData();
  useLive(() => Math.floor(store.now().minute));
  const [width, setWidth] = useState(keptWidth);
  const data = store.month(year, month);
  const first = store.plans()[0];
  const stages = store.mode === 'single' && first.staged ? first.stages : [];
  const cells = [...Array(data.offset).fill(null), ...data.days];
  const rows = Math.ceil(cells.length / 7);
  const weeks = Array.from({ length: rows }, (_, i) => {
    const days = cells.slice(i * 7, i * 7 + 7).filter(Boolean);
    return {
      name: `${days[0].date.slice(8).replace(/^0/, '')}–${days.at(-1).date.slice(8).replace(/^0/, '')} 日`,
      studied: days.reduce((sum, d) => sum + d.studied, 0),
      now: diffDays(days[0].date, TODAY) >= 0 && diffDays(TODAY, days.at(-1).date) >= 0,
    };
  });
  return (
    <div
      className={`month ${store.mode}`}
      style={{ '--rows': rows, '--side': width ? `${width}px` : undefined }}
    >
      <div className="sheet">
        <div className="weekdays">
          {[...'一二三四五六日'].map((d, i) => (
            <span key={d} aria-current={weekdayOf(TODAY) === i || undefined}>
              {d}
            </span>
          ))}
        </div>
        <div className="grid">
          {cells.map((day, i) =>
            day ? (
              <Cell
                key={day.date}
                day={day}
                stage={stages.find((s) => s.start === day.date)?.name}
                picked={day.date === picked}
                onPick={() => pick(day.date)}
                onOpen={() => openDay(day.date)}
              />
            ) : (
              <span key={i} />
            ),
          )}
        </div>
      </div>
      <Splitter
        invert
        value={width ?? 256}
        min={220}
        max={360}
        onChange={(v) => setWidth((keptWidth = v))}
      />
      <aside className="inspector">
        <Total data={data} weeks={weeks} />
        <Detail date={picked} openDay={openDay} />
      </aside>
    </div>
  );
}
