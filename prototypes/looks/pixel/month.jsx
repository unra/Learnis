// 月历：每格是那天学的那一片，一行 15 分钟。单计划一格只有一片，画得大；多计划各计划从上往下排。
import { useEffect, useRef } from 'react';
import { fmt, store } from '../store.js';
import { patch, sheet } from './paint.js';
import { DaySide, addSessionPop, statusOf } from './side.jsx';
import { Side } from './shell.jsx';
import { Orb, Px, openMenu, set, snap, ui, useData, useSize } from './ui.jsx';
import { COLS, dayIn, worldOf } from './world.js';

const multi = store.mode === 'multi';
const HEAD = 24; // 一格里日期那一行
const EMPTY = 0xff3a342f; // 该学没学的块
const FUTURE = 0xff29231f;

/** 一天里各计划从上往下排，返回每片在第几行 */
function stack(day) {
  let y = 0;
  return day.entries.flatMap((e) => {
    const rows = Math.ceil(Math.max(e.studied / 60, e.target) / COLS);
    if (!rows) return [];
    const spot = { e, y, rows };
    y += rows + 1;
    return [spot];
  });
}

function Grid({ width, height, month }) {
  const canvas = useRef(null);
  height -= 28; // 星期那一行
  width -= 8;
  const weeks = Math.ceil((month.offset + month.days.length) / 7);
  const spots = month.days.map(stack);
  const tallest = Math.max(10, ...spots.map((s) => (s.length ? s.at(-1).y + s.at(-1).rows : 0)));
  const block =
    (multi ? [6, 5, 4, 3, 2] : [12, 10, 8, 6, 5, 4]).find(
      (b) =>
        (COLS * b + (multi ? 44 : 4)) * 7 <= width && (tallest * b + HEAD + 4) * weeks <= height,
    ) ?? 2;
  const size = snap(block);
  // 格子的宽高都是整数块，所有格子共用一张画布
  const cw = Math.floor(width / 7 / size);
  const ch = Math.floor(height / weeks / size);
  const head = Math.ceil(HEAD / size);

  useEffect(() => {
    const out = sheet(canvas.current, cw * 7, ch * weeks);
    month.days.forEach((day, i) => {
      const at = month.offset + i;
      const [x, y] = [(at % 7) * cw, Math.floor(at / 7) * ch + head];
      for (const spot of spots[i]) {
        const world = worldOf(spot.e.planId);
        const had = dayIn(world, day.date) ?? { from: world.lit, to: world.lit };
        patch(
          out,
          world,
          { from: had.from, to: had.to, target: spot.e.target },
          x,
          y + spot.y,
          day.date < store.today ? EMPTY : FUTURE,
          ch - head - spot.y,
        );
      }
    });
    out.show();
  });

  const open = (date) => set({ page: 'today', date });
  return (
    <>
      <div className="weekdays">
        {[...'一二三四五六日'].map((d) => (
          <span key={d} style={{ width: cw * size }}>
            周{d}
          </span>
        ))}
      </div>
      <div className="cells" style={{ width: cw * 7 * size, height: ch * weeks * size }}>
        {month.days.map((day, i) => {
          const at = month.offset + i;
          const studied = Math.floor(day.studied / 60);
          const past = day.date < store.today;
          return (
            <button
              key={day.date}
              type="button"
              className={`cell ${day.date === ui.date ? 'on' : ''} ${day.date === store.today ? 'now' : ''}`}
              style={{
                left: (at % 7) * cw * size,
                top: Math.floor(at / 7) * ch * size,
                width: cw * size,
                height: ch * size,
              }}
              data-tip={[
                `${fmt.date(day.date)}，${statusOf(day)}`,
                ...day.entries
                  .filter((e) => e.incoming || e.outgoing)
                  .map(
                    (e) =>
                      `${multi ? e.plan.name : ''}${e.incoming ? `调入 ${fmt.minutes(e.incoming)}` : `调出 ${fmt.minutes(e.outgoing)}`}`,
                  ),
              ].join('，')}
              onClick={() => set({ date: day.date })}
              onDoubleClick={() => open(day.date)}
              onContextMenu={(e) => {
                const anchor = {
                  getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }),
                };
                set({ date: day.date });
                openMenu(e, [
                  ['打开这天', () => open(day.date), '双击'],
                  [
                    '补录',
                    day.date <= store.today
                      ? () => addSessionPop({ currentTarget: anchor }, day.date)
                      : null,
                  ],
                ]);
              }}
            >
              <span className="cell-head" style={multi ? undefined : { width: COLS * size }}>
                <span className="cell-day">
                  <Px t={i + 1} />
                </span>
                {day.adjusted && <i className="moved" />}
                {studied > 0 || (past && day.target) ? (
                  <span className={`push ${day.status === 'missed' ? 'short' : ''}`}>
                    <Px t={fmt.hm(studied)} />
                  </span>
                ) : (
                  day.target > 0 && (
                    <span className="push later">
                      <Px t={fmt.hm(day.target)} />
                    </span>
                  )
                )}
              </span>
              {multi &&
                studied > 0 &&
                spots[i].map(({ e, y }) => (
                  <span
                    key={e.planId}
                    className={`cell-plan ${past && e.left > 30 ? 'short' : ''}`}
                    style={{ top: (head + y) * size, left: (COLS + 1) * size + 6 }}
                  >
                    <Px t={fmt.hm(e.studied / 60)} />
                  </span>
                ))}
            </button>
          );
        })}
        <canvas ref={canvas} style={{ width: cw * 7 * size, height: ch * weeks * size }} />
      </div>
    </>
  );
}

/** 一格一小时的横条 */
function Hours({ studied, target }) {
  const done = Math.round(studied / 3600);
  return (
    <span className="hour-bar">
      {Array.from({ length: Math.max(done, Math.round(target / 60)) }, (_, i) => (
        <i key={i} className={i < done ? 'on' : ''} />
      ))}
    </span>
  );
}

function Summary({ month }) {
  const count = (...names) => month.days.filter((d) => names.includes(d.status)).length;
  const [met, missed] = [count('done', 'overtime'), count('missed')];
  const weeks = [];
  month.days.forEach((d, i) => {
    const n = Math.floor((month.offset + i) / 7);
    (weeks[n] ??= []).push(d);
  });
  const sum = (list, key) => list.reduce((n, d) => n + d[key], 0);
  return (
    <section>
      <div className="month-sum">
        <Px t={`${fmt.hours(month.studied / 60)}/${fmt.hours(month.target)}`} m />
        <small>小时</small>
      </div>
      <small className="dim">
        达标 {met} 天，没学够 {missed} 天
      </small>
      <div className="month-rows">
        {multi
          ? month.plans.map((row) => (
              <div className="line" key={row.plan.id}>
                <Orb id={row.plan.id} />
                <span className="cut">{row.plan.name}</span>
                <span className="push">
                  <Px t={`${fmt.hours(row.studied / 60)}/${fmt.hours(row.target)}`} />
                </span>
              </div>
            ))
          : weeks.map((days) => (
              <div className="line" key={days[0].date}>
                <small className="week">
                  {[...new Set([days[0], days.at(-1)])]
                    .map((d) => Number(d.date.slice(8)))
                    .join('–')}
                  日
                </small>
                <Hours studied={sum(days, 'studied')} target={sum(days, 'target')} />
                <span className="push">
                  <Px t={fmt.hm(sum(days, 'studied') / 60)} />
                </span>
              </div>
            ))}
      </div>
    </section>
  );
}

export function MonthPage() {
  useData();
  const box = useRef(null);
  const size = useSize(box);
  const month = store.month(...ui.month.split('-').map(Number));
  return (
    <div className="columns">
      <div className="month night" ref={box}>
        {size && <Grid width={size[0]} height={size[1]} month={month} />}
      </div>
      <Side>
        <Summary month={month} />
        <DaySide date={ui.date} open />
      </Side>
    </div>
  );
}
