// 月历：把这个月的叶子从枝头摘下来，按日子摊开。
import { useLayoutEffect, useRef } from 'react';
import { fmt, store } from '../store.js';
import { radius } from './geometry.js';
import { Mark, openMenu, useData, useTick } from './ui.jsx';
import { Panel } from './panels.jsx';
import { useSize } from './ruler.jsx';
import { STATUS } from './today.jsx';

/** 各种叶的宽度是半径的几倍 */
const WIDE = { needles: 2, lance: 0.8, heart: 1.95, round: 1.75 };
const WEEK = ['一', '二', '三', '四', '五', '六', '日'];

export function CalendarSheet({ month, date, single, only, scene, onDay, onOpen }) {
  useData();
  const [ref, width, height] = useSize();
  const cells = useRef(new Map());
  const data = store.month(month.year, month.month);
  const weeks = Math.ceil((data.offset + data.days.length) / 7);
  const tight = height / weeks < 92;
  const narrow = width / 7 < 88; // 放不下「已学 / 目标」，目标收进悬停提示

  // 树上只有这周的芽；再往后的学习日，树上还没有，直接画在格子里
  const grown = new Set(
    scene.state.plants.flatMap((p) => p.leaves.map((leaf) => `${leaf.planId}|${leaf.date}`)),
  );
  const buds = (day) =>
    day.date > store.today
      ? day.entries.filter((e) => e.target && !grown.has(`${e.planId}|${day.date}`))
      : [];

  // 告诉画布每片叶落在哪一格
  useLayoutEffect(() => {
    if (!width) return;
    const home = scene.canvas.getBoundingClientRect();
    const spots = new Map();
    const shapes = Object.fromEntries(
      scene.state.plants.map((p) => [p.plan.id, WIDE[p.habit.leaf]]),
    );
    const rows = data.days.map((day) => {
      const list = day.entries
        .filter((e) => e.target || e.studied)
        .map((e) => [e.planId, radius(Math.max(e.target, e.studied / 60)) * shapes[e.planId]]);
      return { date: day.date, list, sum: list.reduce((s, [, w]) => s + w + 5, -5) };
    });
    const { width: w, height: h } = cells.current.values().next().value.getBoundingClientRect();
    const tall = h - (single ? 50 : 46);
    // 同一个月用同一个比例，大小才能比
    const scale = Math.min(
      tall / (single ? 34 : 42),
      (w - 12) / Math.max(...rows.map((r) => r.sum)),
      1.5,
    );
    const ground = 22 + Math.min(tall, tall / 2 + 21 * scale); // 叶柄落在格子里多高
    ref.current.style.setProperty('--ground', `${ground}px`);
    ref.current.style.setProperty('--bud', `${12 * scale}px`);
    for (const { date: d, list, sum } of rows) {
      const box = cells.current.get(d).getBoundingClientRect();
      let x = box.left - home.left + (box.width - sum * scale) / 2;
      const y = box.top - home.top + ground;
      for (const [id, wide] of list) {
        spots.set(`${id}|${d}`, {
          x: x + (wide * scale) / 2,
          y,
          angle: 0,
          scale,
          alpha: only && only !== id ? 0.18 : 1,
        });
        x += (wide + 5) * scale;
      }
    }
    scene.setMode('month', { leaf: (leaf) => spots.get(`${leaf.planId}|${leaf.date}`) });
  });

  return (
    <section className="sheet glass month" aria-label={`${month.year}年${month.month}月`}>
      <div className="weekdays">
        {WEEK.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div
        className="cells"
        ref={ref}
        style={{ gridTemplateRows: `repeat(${weeks}, 1fr)` }}
        data-narrow={narrow || undefined}
      >
        {Array.from({ length: data.offset }, (_, i) => (
          <i key={i} />
        ))}
        {data.days.map((d) => {
          const stage =
            single && store.plans()[0].stages.find((s) => s.start === d.date || s.end === d.date);
          return (
            <button
              type="button"
              key={d.date}
              ref={(el) => (el ? cells.current.set(d.date, el) : cells.current.delete(d.date))}
              data-date={d.date}
              data-tip={
                narrow && d.target
                  ? `已学 ${fmt.hm(d.studied / 60)}，目标 ${fmt.hm(d.target)}`
                  : undefined
              }
              data-status={d.status}
              data-today={d.date === store.today || undefined}
              aria-pressed={d.date === date}
              onClick={() => onDay(d.date)}
              onDoubleClick={() => onOpen(d.date)}
              onContextMenu={(e) => {
                onDay(d.date);
                openMenu(e, [{ label: '在今天页打开', hint: '双击', run: () => onOpen(d.date) }]);
              }}
            >
              <span className="head">
                <b>{Number(d.date.slice(8))}</b>
                {stage && (
                  <em>{stage.start === d.date ? `${stage.name}开始` : `${stage.name}做完`}</em>
                )}
                {d.adjusted && !stage && (
                  <em>{d.entries.some((e) => e.incoming) ? '调入' : '调出'}</em>
                )}
              </span>
              {buds(d).length > 0 && (
                <span className="buds" aria-hidden="true">
                  {buds(d).map((e) => (
                    <svg
                      key={e.planId}
                      viewBox="-4 -11 8 12"
                      style={{ opacity: only && only !== e.planId ? 0.18 : 1 }}
                    >
                      <path d="M0 1Q-3.6-4 0-9.500 3.6-4 0 1Z" />
                    </svg>
                  ))}
                </span>
              )}
              {single && !tight && d.sessions.length > 0 && (
                <span className="when" aria-hidden="true">
                  {d.sessions.map((s) => (
                    <i
                      key={s.id}
                      style={{
                        left: `${((s.from - 360) / 1080) * 100}%`,
                        width: `${((s.to - s.from) / 1080) * 100}%`,
                      }}
                    />
                  ))}
                </span>
              )}
              <Foot day={d} />
              <span className="sr">{STATUS[d.status]}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
/** 格子最下面一行：已学 / 目标 */
function Foot({ day }) {
  const { status, studied, target } = day;
  if (status === 'rest') return <span className="foot" data-quiet="" />;
  if (status === 'future')
    return (
      <span className="foot num" data-quiet="">
        {fmt.hm(target)}
      </span>
    );
  return (
    <span className="foot num">
      <b>{fmt.hm(studied / 60)}</b>
      {target > 0 && <small>/ {fmt.hm(target)}</small>}
      {(status === 'done' || status === 'overtime') && <i className="ok" />}
    </span>
  );
}

// ---------- 左侧：这个月 ----------
export function MonthPanel({ month, single, only, onOnly }) {
  useTick();
  const data = store.month(month.year, month.month);
  const past = data.days.filter((d) => d.date <= store.today && d.target);
  const met = past.filter((d) => d.status === 'done' || d.status === 'overtime').length;
  const name = `${month.year === 2026 ? '' : `${month.year}年`}${month.month}月`;
  const weeks = [];
  data.days.forEach((d, i) => {
    if (!i || (data.offset + i) % 7 === 0) weeks.push([]);
    weeks.at(-1).push(d);
  });
  const sum = (list, key) => list.reduce((s, d) => s + d[key], 0);
  const most = Math.max(1, ...weeks.map((w) => Math.max(sum(w, 'studied') / 60, sum(w, 'target'))));
  return (
    <Panel
      id="month"
      title={name}
      note={<span className="num">{fmt.hours(data.studied / 60)} 小时</span>}
    >
      <dl className="facts">
        <div>
          <dt>已学</dt>
          <dd>{fmt.seconds(data.studied)}</dd>
        </div>
        <div>
          <dt>目标</dt>
          <dd>{fmt.minutes(data.target)}</dd>
        </div>
        <div>
          <dt>达标</dt>
          <dd>{past.length ? `${past.length} 天里 ${met} 天` : '还没到'}</dd>
        </div>
      </dl>
      {single ? (
        <ul className="weeks">
          {weeks.map((w) => (
            <li key={w[0].date}>
              <span className="num">
                {Number(w[0].date.slice(8))}–{Number(w.at(-1).date.slice(8))} 日
              </span>
              <span
                className="meter"
                style={{
                  width: `${(Math.max(sum(w, 'target'), sum(w, 'studied') / 60) / most) * 100}%`,
                }}
              >
                <i
                  style={{
                    width: `${Math.min(1, sum(w, 'studied') / 60 / Math.max(1, sum(w, 'target'))) * 100}%`,
                  }}
                />
              </span>
              <span className="num">{fmt.hm(sum(w, 'studied') / 60)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="rows plans" aria-label="各计划">
          {data.plans.map((row) => (
            <li
              key={row.plan.id}
              tabIndex={0}
              aria-selected={only === row.plan.id}
              onClick={() => onOnly(only === row.plan.id ? null : row.plan.id)}
              data-tip="只看这一个"
            >
              <Mark id={row.plan.id} />
              <b>{row.plan.name}</b>
              <span className="num">
                {fmt.hours(row.studied / 60)} <small>/ {fmt.hours(row.target)} 小时</small>
              </span>
              <div className="meter" style={{ '--fill': `var(--plan-${row.plan.id})` }}>
                <i
                  style={{
                    width: `${Math.min(1, row.studied / 60 / Math.max(1, row.target)) * 100}%`,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
