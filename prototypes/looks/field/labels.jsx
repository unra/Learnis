// 地图上的标注：选中的亮边、刻度、犁、名字。字不跟着缩放，位置跟着地走
import { Pause, Play } from 'lucide-react';
import { addDays, fmt, store } from '../store.js';
import { toScreen } from './camera.js';
import { dayY } from './plots.js';
import { Crop, finishOn, pick, preview } from './ui.jsx';
import { Plough } from './plough.jsx';

const single = store.mode === 'single';
const WEEK = '一二三四五六日';

/** 一垄从 x0 到 x1 的边线 */
export function outline(row, x0, x1) {
  const n = row.straight ? 1 : 8;
  const side = (y) =>
    Array.from({ length: n + 1 }, (_, i) => row.point(x0 + ((x1 - x0) * i) / n, y));
  return [...side(0), ...side(row.width).reverse()];
}
const path = (points) => `M${points.map((p) => p.map((v) => v.toFixed(1)).join()).join('L')}Z`;
export const reach = (r) => (Math.max(r.goal, r.done) || 149) + 1;

function Mark({ at, align = 'left', className = '', children, ...rest }) {
  const shift = { left: '0', center: '-50%', right: '-100%' }[align];
  return (
    <span
      className={`mark ${className}`}
      style={{
        transform: `translate(${Math.round(at[0])}px, ${Math.round(at[1])}px) translate(${shift}, -50%)`,
      }}
      {...rest}
    >
      {children}
    </span>
  );
}
const stop = {
  onPointerDown: (e) => e.stopPropagation(),
  onDoubleClick: (e) => e.stopPropagation(),
};

/** 没学够的那一截：点它来安排 */
const Short = ({ row, at, on }) => {
  const item = store.pending().find((p) => p.planId === row.planId && p.date === row.date);
  return (
    item && (
      <Mark at={at(row.point(row.done + 2, row.width / 2))} className="short">
        <button {...stop} onClick={(e) => on.arrange(e, item)}>
          少学 {fmt.minutes(item.minutes)}
        </button>
      </Mark>
    )
  );
};

export function Labels(props) {
  const { land, cam, size, hover, date, page, on } = props;
  const at = (p) => toScreen(cam, p);
  const edge = (r, x0 = -1, x1 = reach(r)) => path(outline(r, x0, x1).map(at));
  const t = store.timer();
  const Body = { basin: Basin, beds: Beds, farm: Farm, grid: Grid }[land.kind];
  const moving =
    (land.kind === 'basin' || land.kind === 'beds') &&
    land.rows.find((r) => r.live && r.planId === t.planId);
  const chosen =
    land.kind === 'grid' || (land.kind === 'farm' ? [] : land.rows.filter((r) => r.date === date));
  const over =
    hover?.point && !hover.cell && hover.date !== (land.kind === 'farm' ? '' : date) ? hover : null;
  return (
    <div className="labels">
      <svg width={size.width} height={size.height}>
        <linearGradient id="beam">
          <stop stopColor="#ffe2a0" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffe2a0" stopOpacity="0" />
        </linearGradient>
        {page !== 'plans' &&
          Array.isArray(chosen) &&
          chosen.map((r) => (
            <path
              key={r.planId}
              className="glow"
              data-on={r.planId === t.planId || undefined}
              d={edge(r)}
            />
          ))}
        {over && <path className="over" d={edge(over)} />}
        {moving && cam.zoom > 1.4 && date === store.today && <Ticks row={moving} at={at} />}
        <Body.Lines {...props} at={at} />
        {moving && (
          <Plough row={moving} at={at} cam={cam} running={t.running} planId={t.planId} on={on} />
        )}
      </svg>
      <Body {...props} at={at} timer={t} />
    </div>
  );
}

/** 今天那一垄上的刻度：半小时一短，一小时一长 */
function Ticks({ row, at }) {
  const marks = [];
  for (let m = 30; m < Math.max(row.goal, row.done) + 1; m += 30) {
    const [a, b] = [at(row.point(m, 0)), at(row.point(m, row.width * (m % 60 ? 0.16 : 0.32)))];
    marks.push(`M${a}L${b}`);
  }
  return <path className="ticks" d={marks.join('')} />;
}

// ---------- 单计划：流域 ----------
function Basin({ land, cam, date, picked, page, at, on }) {
  const plan = store.plan(land.rows[0].planId);
  const row = land.rows.find((r) => r.date === date);
  if (cam.zoom > 1.7) {
    // 拉近了：这一周每天一行字
    return (
      <>
        {row?.field.dates.map((d) => {
          const r = land.rows.find((v) => v.date === d);
          const e = pick(store.day(d), r.planId);
          const rest = !r.goal && !r.done;
          const moved =
            e &&
            (e.incoming ? `调入 ${e.incoming} 分钟` : e.outgoing ? `调出 ${e.outgoing} 分钟` : '');
          const end = at(
            r.point(
              reach(r) +
                (d === store.today && r.done > r.goal - 14
                  ? Math.max(0, r.done - r.goal + 14) - Math.max(0, r.done - r.goal)
                  : 2),
              r.width / 2,
            ),
          );
          return (
            <span key={d}>
              <Mark
                at={at(r.point(-2.5, r.width / 2))}
                align="right"
                className={d === date ? 'day now' : 'day'}
              >
                {`周${WEEK[(new Date(`${d}T00:00Z`).getUTCDay() + 6) % 7]}`}
                <b>{Number(d.slice(8))}</b>
              </Mark>
              {d === store.today && d === date ? (
                <Mark at={end} className="say">
                  {!r.goal
                    ? `学了 ${fmt.minutes(r.done)}`
                    : r.done >= r.goal
                      ? `多学 ${fmt.minutes(r.done - r.goal)}`
                      : `还剩 ${fmt.minutes(Math.ceil(r.goal - r.done))}`}
                </Mark>
              ) : (
                <Mark at={rest ? at(r.point(3, r.width / 2)) : end} className="num">
                  {rest
                    ? '休息日'
                    : d > store.today
                      ? d === date
                        ? fmt.hm(r.goal)
                        : ''
                      : fmt.hm(r.done)}
                  {moved && <small> {moved}</small>}
                </Mark>
              )}
              <Short row={r} at={at} on={on} />
            </span>
          );
        })}
      </>
    );
  }
  // 拉远了：阶段、月份、今天、期限
  const last = land.rows.findLast((r) => r.goal);
  const pace = finishOn(plan.left, plan.average);
  const done = pace && land.rows.find((r) => r.date >= pace && r.goal);
  const far = (r, d = 190) => at(r.point(d, r.width / 2));
  const flags = [
    [land.rows.find((r) => r.live), '今天'],
    done && done !== last && [done, `照现在的速度 ${fmt.date(pace)}做完`],
    last && [last, `期限 ${fmt.date(plan.due)}`],
  ]
    .filter((v) => v?.[0])
    .map(([r, text]) => {
      const p = far(r, 196);
      return {
        text,
        x: Math.min(cam.width - 90, Math.max(60, p[0])),
        y: p[1] + (p[1] > cam.height / 2 ? 8 : -8),
      };
    });
  return (
    <>
      {land.rows
        .filter((r) => r.date.endsWith('-01') || r.date === plan.start)
        .map((r) => (
          <Mark key={r.date} at={far(r, 166)} align="center" className="month">
            {Number(r.date.slice(5, 7))}月
          </Mark>
        ))}
      {plan.staged &&
        plan.stages.map((s) => {
          const points = land.rows.filter((r) => r.stage.id === s.id).map((r) => far(r, 172));
          if (!points.length) return null;
          const xs = points.map((p) => p[0]);
          const x = (Math.min(...xs) + Math.max(...xs)) / 2;
          // 放在这一段地的上方，碰到别的标签再往上让
          const y = Math.min(
            ...points.map((p) => p[1] - 30),
            ...flags
              .filter((f) => Math.abs(f.x - x) < 100 && f.y < cam.height / 2)
              .map((f) => f.y - 42),
          );
          return (
            <Mark
              key={s.id}
              at={[x, Math.max(26, y)]}
              align="center"
              className="place"
              data-on={(page === 'plans' && picked === s.id) || undefined}
            >
              <button {...stop} onClick={() => on.stage(s.id)}>
                {s.name}
              </button>
              <small>
                {
                  { done: '做完了', current: fmt.percent(s.progress), upcoming: '还没开始' }[
                    s.state
                  ]
                }
              </small>
            </Mark>
          );
        })}
      {flags.map((f) => (
        <Mark key={f.text} at={[f.x, f.y]} align="center" className="say">
          {f.text}
        </Mark>
      ))}
    </>
  );
}
/** 一个阶段在两岸各围成一圈 */
Basin.Lines = ({ land, picked, page, at, cam }) => {
  if (page !== 'plans' || !picked) return null;
  const list = land.fields.filter((f) => f.stage.id === picked);
  const ring = (side) => {
    const fields = list.filter((f) => f.side === side);
    return [
      ...fields.flatMap((f) => [f.quad[0], f.quad[1]]),
      ...fields.toReversed().flatMap((f) => [f.quad[3], f.quad[2]]),
    ];
  };
  return [1, -1].map((side) => {
    const points = ring(side);
    return (
      points.length > 2 && (
        <path
          key={side}
          className="glow"
          data-on={cam.zoom < 3 || undefined}
          d={path(points.map(at))}
        />
      )
    );
  });
};

// ---------- 多计划的今天：几片地并排 ----------
function Beds({ land, cam, size, date, at, on, timer }) {
  const day = store.day(date);
  const now = date === store.today;
  const step = at([0, dayY(addDays(store.today, 1))])[1] - at([0, dayY(store.today)])[1];
  const first = land.beds[0];
  const days = [];
  for (let n = -150; n < 200; n++) {
    const d = addDays(store.today, n);
    const y = at(first.point(0, dayY(d) + 7))[1];
    if (
      y > 70 &&
      y < size.height - 8 &&
      (step > 17 || d.endsWith('-01') || (step > 5 && fmt.weekdayShort(d) === '周一'))
    )
      days.push([d, y]);
  }
  const top = (bed) => {
    const y = at(bed.point(0, 0))[1];
    return at(bed.point(0, (34 - y) / cam.zoom))[0];
  };
  return (
    <>
      <div className="gutter">
        {days.map(([d, y]) => (
          <Mark key={d} at={[58, y]} align="right" className={d === date ? 'day now' : 'day'}>
            {d.endsWith('-01') && step <= 17 ? '' : step > 17 ? fmt.weekdayShort(d) : ''}
            <b>
              {step <= 17 || d.endsWith('-01')
                ? `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`
                : Number(d.slice(8))}
            </b>
          </Mark>
        ))}
      </div>
      {land.rows
        .filter((r) => r.date < store.today && r.goal > r.done && cam.zoom > 1.2)
        .map((r) => (
          <Short key={r.planId + r.date} row={r} at={at} on={on} />
        ))}
      {land.beds.map((bed) => {
        const { plan } = bed;
        const e = pick(day, plan.id);
        const running = timer.running
          ? timer.planId === plan.id
          : timer.otherRunning?.id === plan.id;
        const studied = Math.max(0, (e?.studied ?? 0) + (now ? preview.of(plan.id) : 0));
        const left = (e?.target ?? 0) * 60 - studied;
        // 放大后地的左边出了画面，标签贴着日期栏；整片都出去了就不显示
        const x = Math.max(72, top(bed));
        const width = top(bed) + bed.width * cam.zoom - x;
        if (width < 50 || x > size.width - 60) return null;
        const text = !e?.target
          ? studied
            ? `学了 ${fmt.hm(studied / 60)}`
            : '休息日'
          : !now
            ? `${date > store.today ? '' : `${fmt.hm(studied / 60)} / `}${fmt.hm(e.target)}`
            : left > 30
              ? `剩 ${fmt.hm(Math.ceil(left / 60))}`
              : left < -60
                ? `多学 ${fmt.hm(-left / 60)}`
                : '学完了';
        return (
          <div
            key={plan.id}
            className="tag"
            data-on={plan.id === timer.planId || undefined}
            style={{ left: Math.round(x), minWidth: Math.round(Math.min(width, 380)) }}
            {...stop}
            onClick={() => store.select(plan.id)}
            onContextMenu={(ev) => on.planMenu(ev, plan.id)}
          >
            <Crop id={plan.id} />
            <b>{plan.name}</b>
            <span>{text}</span>
            <button
              className="icon"
              aria-label={running ? `暂停${plan.name}` : `开始${plan.name}`}
              onClick={(ev) => (ev.stopPropagation(), on.run(plan.id, running))}
            >
              {running ? (
                <Pause size={13} fill="currentColor" strokeWidth={0} />
              ) : (
                <Play size={13} fill="currentColor" strokeWidth={0} />
              )}
            </button>
          </div>
        );
      })}
    </>
  );
}
/** 同一天连成一条线，几片地的长短直接比 */
Beds.Lines = ({ land, date, at }) => {
  const points = [];
  for (const bed of land.beds)
    for (const u of [0, bed.plan.daily / 2, bed.width])
      points.push(at(bed.point(u, dayY(date) + 14)));
  return (
    <path
      className="level"
      d={`M${points.map((p) => p.map((v) => v.toFixed(1)).join()).join('L')}`}
    />
  );
};

// ---------- 多计划的计划页：面积就是总时长 ----------
const corner = ({ rect: [x, y, w, h], warp }, n = 8) => {
  const side = (a, b) =>
    Array.from({ length: n }, (_, i) =>
      warp([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]),
    );
  const c = [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
  return c.flatMap((p, i) => side(p, c[(i + 1) % 4]));
};
function Farm({ land, cam, at, picked, on }) {
  return land.tracts.map((t) => {
    const p = store.plan(t.plan.id);
    const [x, y, w] = t.rect;
    const small = w * cam.zoom < 150; // 地太窄，名字靠右放，不折行
    const [left, top] = at(t.warp([small ? x + w : x + 6, y + 6]));
    return (
      <button
        key={p.id}
        className="tract"
        data-on={picked === p.id || undefined}
        data-small={small || undefined}
        style={{ left: Math.round(left + (small ? 0 : 4)), top: Math.round(top + 4) }}
        {...stop}
        onClick={() => on.plan(p.id)}
        onContextMenu={(e) => on.planMenu(e, p.id)}
      >
        <strong>{p.name}</strong>
        <span>
          {fmt.hours(p.studied / 60)} / {fmt.hours(p.estimate)} 小时
        </span>
      </button>
    );
  });
}
Farm.Lines = ({ land, at, picked }) =>
  land.tracts
    .filter((t) => t.plan.id === picked)
    .map((t) => <path key={t.plan.id} className="glow" data-on d={path(corner(t).map(at))} />);

// ---------- 月历 ----------
const cellBox = (land, c, cam) => {
  const zoom = cam.zoom;
  const [w, h] = [(land.box[2] / 7) * zoom, (land.box[3] / land.weeks) * zoom];
  return { x: c.x * zoom, y: c.y * zoom, w, h };
};
function Grid({ land, cam, date }) {
  return land.cells.map((c) => {
    const { x, y, w } = cellBox(land, c, cam);
    const d = c.day;
    return (
      <div
        key={c.date}
        className="cell"
        data-now={c.date === store.today || undefined}
        data-on={c.date === date || undefined}
        style={{ left: x, top: y, width: w }}
      >
        <b>{Number(c.date.slice(8))}</b>
        {d.adjusted && <small>{d.entries.some((e) => e.incoming) ? '调入' : '调出'}</small>}
        <span data-state={d.status}>
          {d.date > store.today
            ? d.target
              ? fmt.hm(d.target)
              : ''
            : d.studied
              ? fmt.hm(d.studied / 60)
              : d.target
                ? '0:00'
                : ''}
        </span>
      </div>
    );
  });
}
Grid.Lines = ({ land, cam, date, hover }) => {
  const rect = (d, name) => {
    const c = d && land.cells.find((v) => v.date === d);
    if (!c) return null;
    const { x, y, w, h } = cellBox(land, c, cam);
    return (
      <path className={name} data-on d={`M${x + 1.5},${y + 1.5}h${w - 3}v${h - 3}h${3 - w}Z`} />
    );
  };
  return (
    <>
      {hover?.date !== date && rect(hover?.date, 'over')}
      {rect(date, 'glow')}
    </>
  );
};
