// 月历：单计划每天是一小段台阶，半小时一级；多计划每天是几条带子，一个计划占一条，位置固定。
import { useEffect, useRef } from 'react';
import { TODAY, addDays, fmt, store } from '../store.js';
import { Chip, Key, openMenu, useRelief, useSize } from './ui.jsx';
import { drawSteps } from './shapes.js';
import { hours, paint, runningId } from './plan.js';
import { Adjusted, Records, Side, Todos, openRecord } from './side.jsx';

const single = store.mode === 'single';
const WEEK = '一二三四五六日';

function DayCell({ day, chosen, onPick, goDay, tall }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const { date, entries, target } = day;
  const today = date === TODAY;
  const running = today ? runningId() : null;
  useRelief(ref, (pen) => {
    if (!w) return;
    if (single) {
      const it = entries[0];
      if (!it) return;
      const deep = Math.round(Math.min(20, h * 0.22));
      const foot = Math.round(Math.min(30, h * 0.27)); // 影子落在自己这格里
      drawSteps(pen, {
        x: 0,
        y: h - deep - foot,
        deep,
        px: w / Math.max(190, it.target, it.studied / 60),
        rise: Math.max(2, Math.min(8, (h - deep - foot - 3) / 6)),
        size: 30,
        target: it.target,
        studied: it.studied / 60,
        live: today,
        lift: 0,
        paint: () => paint(today ? 'live' : 'white'),
      });
      return;
    }
    // 每条带子长 = 目标，凸起来的 = 学了的，凹下去的 = 没学的
    const list = store.plans();
    const gap = Math.min(21, (h - 9) / list.length);
    const px = w / 190;
    list.forEach((plan, i) => {
      const it = entries.find((e) => e.planId === plan.id);
      if (!it || (!it.target && !it.studied)) return;
      const y = Math.round(9 + i * gap);
      const deep = Math.max(5, Math.round(gap - 10));
      const got = Math.round(Math.min(w, (it.studied / 60) * px));
      const all = Math.round(it.target * px);
      if (got > 1) pen.box(0, y, got, deep, plan.id === running ? 11 : 6, paint(plan.id));
      if (all - got > 3) pen.box(got + (got ? 2 : 0), y, all - got - 2, deep, -3);
    });
  });
  const move = entries.reduce((sum, e) => sum + e.incoming - e.outgoing, 0);
  const menu = (e) =>
    openMenu(e, [
      ['打开这天', () => goDay(date)],
      ...(date > TODAY ? [] : [['补录', () => openRecord(e, date)]]),
    ]);
  const short = date < TODAY && day.status === 'missed';
  return (
    <div
      role="gridcell"
      aria-selected={chosen}
      tabIndex={chosen ? 0 : -1}
      data-z=""
      className={`cell ${today ? 'now' : ''} ${date > TODAY ? 'later' : ''} ${target ? '' : 'rest'}`}
      onClick={() => onPick(date)}
      onDoubleClick={() => goDay(date)}
      onContextMenu={(e) => {
        onPick(date);
        menu(e);
      }}
    >
      <header>
        <b>{Number(date.slice(8))}</b>
        {move !== 0 && tall && (
          <small>
            {w < 84
              ? `${move > 0 ? '+' : '−'}${Math.abs(move)}`
              : `${move > 0 ? '调入' : '调出'} ${Math.abs(move)}`}
          </small>
        )}
        {day.studied > 0 ? (
          <span className={short ? 'late' : ''}>{fmt.hm(day.studied / 60 + 0.001)}</span>
        ) : target > 0 ? (
          <span className={short ? 'late' : 'plan'}>{short ? '没学' : fmt.hm(target)}</span>
        ) : null}
      </header>
      <div ref={ref} data-z="" className="relief" />
    </div>
  );
}

const STATUS = {
  rest: '休息日',
  studied: '休息日，也学了',
  future: '还没到',
  progress: '还没学完',
  done: '达标',
  overtime: '达标，多学了',
  missed: '没学够',
};

export function MonthPage({ month, turn, date, setDate, goDay, width, setWidth }) {
  const grid = useRef(null);
  const { h } = useSize(grid);
  const it = store.month(...month);
  const rows = Math.ceil((it.offset + it.days.length) / 7);
  const day = store.day(date);
  const met = it.days.filter((d) => d.status === 'done' || d.status === 'overtime').length;
  const short = it.days.filter((d) => d.status === 'missed').length;
  const inside = date.startsWith(`${month[0]}-${String(month[1]).padStart(2, '0')}`);

  useEffect(() => {
    const keys = (e) => {
      if (e.target.closest?.('input, textarea, select, [role=menu], [role=dialog]')) return;
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (by) {
        e.preventDefault();
        const next = addDays(date, by);
        setDate(next);
        const gap =
          Number(next.slice(0, 4)) * 12 + Number(next.slice(5, 7)) - month[0] * 12 - month[1];
        if (gap) turn(gap);
      }
      if (e.key === 'PageUp') turn(-1);
      if (e.key === 'PageDown') turn(1);
      if (e.key === 'Enter' && !e.target.closest?.('button')) goDay(date);
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, [date, month, setDate, turn, goDay]);

  const weeks = Array.from({ length: rows }, (_, r) =>
    it.days.filter((_, i) => Math.floor((i + it.offset) / 7) === r),
  );
  const sum = (list, name) => list.reduce((n, d) => n + d[name], 0);
  return (
    <>
      <main className="month">
        <div className="days">
          {[...WEEK].map((c) => (
            <span key={c}>周{c}</span>
          ))}
          <span className="total">一周</span>
        </div>
        <div
          ref={grid}
          className="grid"
          role="grid"
          aria-label="月历"
          style={{ gridTemplateRows: `repeat(${rows}, 1fr)` }}
        >
          {weeks.map((week, r) => [
            r === 0 && it.offset > 0 && (
              <i key="lead" className="blank" style={{ gridColumn: `1 / span ${it.offset}` }} />
            ),
            ...week.map((d) => (
              <DayCell
                key={d.date}
                day={d}
                chosen={d.date === date}
                onPick={setDate}
                goDay={goDay}
                tall={h / rows > 84}
              />
            )),
            <div key={`sum${r}`} className="sum" style={{ gridColumn: 8, gridRow: r + 1 }}>
              <b>{hours(sum(week, 'studied'))}</b>
              <span>/ {fmt.hours(sum(week, 'target'))}</span>
            </div>,
          ])}
        </div>
      </main>
      <Side width={width} setWidth={setWidth} label="这个月和这一天">
        <section>
          <h2>{month[1]}月</h2>
          <p className="huge">
            <b>{hours(it.studied)}</b> / {fmt.hours(it.target)} 小时
          </p>
          <p>
            达标 {met} 天{short > 0 && `，没学够 ${short} 天`}
          </p>
          {!single && (
            <ul className="records totals">
              {it.plans.map((row) => (
                <li key={row.plan.id}>
                  <Chip id={row.plan.id} />
                  <span className="long">{row.plan.name}</span>
                  <b>{hours(row.studied)}</b>
                  <em>/ {fmt.hours(row.target)}</em>
                </li>
              ))}
            </ul>
          )}
        </section>
        {inside && (
          <section>
            <h2>
              {fmt.dayName(date)} {fmt.weekday(date)}
            </h2>
            <p>
              {STATUS[day.status]}
              {day.target > 0 &&
                `，${date > TODAY ? '目标' : `${fmt.hm(day.studied / 60 + 0.001)} /`} ${fmt.hm(day.target)}`}
            </p>
            {!single && date <= TODAY && (
              <ul className="records totals">
                {day.entries
                  .filter((e) => e.target || e.studied)
                  .map((e) => (
                    <li key={e.planId}>
                      <Chip id={e.planId} />
                      <span className="long">{e.plan.name}</span>
                      <b>{fmt.hm(e.studied / 60 + 0.001)}</b>
                      <em>/ {fmt.hm(e.target)}</em>
                    </li>
                  ))}
              </ul>
            )}
            <Key onClick={() => goDay(date)} tip="双击日子也可以">
              打开这天
            </Key>
          </section>
        )}
        {inside && <Records date={date} />}
        {inside && <Todos date={date} />}
        {inside && date !== TODAY && <Adjusted date={date} />}
      </Side>
    </>
  );
}
