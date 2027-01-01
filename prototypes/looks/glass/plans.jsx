// 计划页：把植物拆开来比。多计划一栏一株；单计划一栏一个阶段，就是它的一根大枝。
import { useLayoutEffect, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { fmt, store } from '../store.js';
import { IconButton, Mark, useData } from './ui.jsx';
import { Panel } from './panels.jsx';
import { useSize } from './ruler.jsx';
import { StageActions, forecast, lateText } from './today.jsx';

/** 一栏顶上留给画布的位置，按 ref 报给场景 */
function useStage(scene, version, place) {
  const boxes = useRef(new Map());
  const [ref, width, height] = useSize();
  useLayoutEffect(() => {
    if (!width) return;
    const home = scene.canvas.getBoundingClientRect();
    const rects = new Map(
      [...boxes.current].map(([key, el]) => {
        const r = el.getBoundingClientRect();
        return [
          key,
          { left: r.left - home.left, top: r.top - home.top, width: r.width, height: r.height },
        ];
      }),
    );
    scene.setMode('split', place(rects, scene.state.plants));
  }, [width, height, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const bind = (key) => (el) => (el ? boxes.current.set(key, el) : boxes.current.delete(key));
  return [ref, bind];
}

const Bars = ({ days, tone }) => {
  const most = Math.max(...days.map((d) => Math.max(d.studied / 60, d.target)), 1);
  return (
    <div className="bars" style={{ '--fill': tone }}>
      {days.map((d) => (
        <span
          key={d.date}
          data-tip={`${fmt.date(d.date)} ${fmt.weekdayShort(d.date)}：${d.studied ? fmt.seconds(d.studied) : d.target ? '没学' : '休息日'}`}
        >
          {d.target > 0 && <u style={{ bottom: `${(d.target / most) * 100}%` }} />}
          <i style={{ height: `${(d.studied / 60 / most) * 100}%` }} />
        </span>
      ))}
    </div>
  );
};

// ---------- 多计划：一栏一株 ----------
export function PlansTable({ scene, focus, version, onFocus, onEdit, planMenu }) {
  useData();
  const plans = store.plans();
  const [ref, bind] = useStage(scene, `${version}|${plans.length}`, (rects, plants) => {
    // 四株用同一个比例，大小才能比
    const scale = Math.min(
      ...plants.map((p) => {
        const r = rects.get(p.plan.id);
        return Math.min(
          (r.width - 12) / (p.box.right - p.box.left),
          (r.height - 14) / (12 - p.box.top),
        );
      }),
    );
    const spot = (p) => {
      const r = rects.get(p.plan.id);
      return {
        x: r.left + r.width / 2,
        y: r.top + r.height - 12,
        scale,
        ox: (p.box.left + p.box.right) / 2,
        oy: 0,
      };
    };
    return { part: (p) => spot(p), parts: (p) => [spot(p)] };
  });
  const row = (title, cell) => (
    <tr>
      <th scope="row">{title}</th>
      {plans.map((p) => (
        <td key={p.id} data-focus={p.id === focus || undefined}>
          {cell(p)}
        </td>
      ))}
    </tr>
  );
  return (
    <section className="sheet glass split" ref={ref}>
      <table style={{ '--columns': plans.length }}>
        <thead>
          <tr>
            <th aria-label="计划" />
            {plans.map((p) => (
              <th
                key={p.id}
                scope="col"
                data-focus={p.id === focus || undefined}
                onClick={() => onFocus(p.id)}
                onContextMenu={(e) => planMenu(e, p.id)}
              >
                <div className="pot" ref={bind(p.id)} />
                <span>
                  <Mark id={p.id} />
                  <b>{p.name}</b>
                  <IconButton
                    tip="编辑计划"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(p);
                    }}
                  >
                    <Pencil size={13} />
                  </IconButton>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row('已学', (p) => (
            <>
              <span className="num big">{fmt.hours(p.studied / 60)}</span>
              <small className="num"> / {fmt.hours(p.estimate)} 小时</small>
              <div className="meter" style={{ '--fill': `var(--plan-${p.id})` }}>
                <i style={{ width: `${Math.min(1, p.progress) * 100}%` }} />
              </div>
            </>
          ))}
          {row('期限', (p) => (
            <>
              {fmt.date(p.due)}{' '}
              <small>还有 {Math.round((new Date(p.due) - new Date(store.today)) / 864e5)} 天</small>
            </>
          ))}
          {row('每天', (p) => (
            <>
              {fmt.minutes(p.daily)} <small>{fmt.weekdays(p.weekdays)}</small>
            </>
          ))}
          {row('最近 14 天', (p) => (
            <Bars days={p.recent} tone={`var(--plan-${p.id})`} />
          ))}
          {row('照现在的速度', (p) => {
            const f = forecast(p, p);
            return f ? (
              <>
                {fmt.date(f.date)}做完 <small className="own">{lateText(f.late)}</small>
              </>
            ) : null;
          })}
          {plans.some((p) => p.staged) &&
            row('阶段', (p) =>
              p.staged ? (
                <>
                  <ol className="mini">
                    {p.stages.map((s) => (
                      <li key={s.id} data-state={s.state}>
                        {s.name}
                        <small className="num">
                          {s.state === 'upcoming'
                            ? '还没开始'
                            : `${fmt.hours(s.studied / 60)} / ${fmt.hours(s.estimate)}`}
                        </small>
                      </li>
                    ))}
                  </ol>
                  <StageActions plan={p} key={p.current?.id} />
                </>
              ) : null,
            )}
        </tbody>
      </table>
    </section>
  );
}

// ---------- 单计划：一栏一个阶段 ----------
export function StageTable({ scene, plan, version }) {
  useData();
  const [ref, bind] = useStage(scene, version, (rects, plants) => {
    const [plant] = plants;
    const boxOf = (limb) => {
      const start = limb.axis.at(0);
      const pts = [
        [start.x, start.y, 4],
        ...limb.weeks.flatMap((w) => w.leaves.map((l) => [l.x, l.y, 26])),
        ...(limb.rest ?? []).map(([x, y]) => [x, y, 6]),
      ];
      return {
        left: Math.min(...pts.map(([x, , r]) => x - r)),
        right: Math.max(...pts.map(([x, , r]) => x + r)),
        top: Math.min(...pts.map(([, y, r]) => y - r)),
        bottom: Math.max(...pts.map(([, y, r]) => y + r * 0.3)),
      };
    };
    const boxes = plant.limbs.map(boxOf);
    const scale = Math.min(
      1.1,
      ...plant.limbs.map((limb, i) => {
        const r = rects.get(limb.stage.id);
        return Math.min(
          (r.width - 24) / (boxes[i].right - boxes[i].left),
          (r.height - 20) / (boxes[i].bottom - boxes[i].top),
        );
      }),
    );
    const spot = (limb) => {
      const [r, b] = [rects.get(limb.stage.id), boxes[limb.index]];
      return {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        scale,
        ox: (b.left + b.right) / 2,
        oy: (b.top + b.bottom) / 2,
        limb,
      };
    };
    return { part: (_, limb) => spot(limb), parts: (p) => p.limbs.map(spot) };
  });
  const ahead = forecast(plan);
  const weekly = (s) => {
    const weeks = [];
    for (const d of plan.days) {
      if (!s.start || d.date < s.start || d.date > (s.end ?? store.today)) continue;
      if (!weeks.length || new Date(d.date).getUTCDay() === 1)
        weeks.push({ date: d.date, target: 0, studied: 0 });
      weeks.at(-1).studied += d.studied;
      weeks.at(-1).target += d.target;
    }
    return weeks;
  };
  const row = (title, cell) => (
    <tr>
      <th scope="row">{title}</th>
      {plan.stages.map((s) => (
        <td key={s.id} data-state={s.state}>
          {cell(s)}
        </td>
      ))}
    </tr>
  );
  return (
    <section className="sheet glass split stagewise" ref={ref}>
      <table style={{ '--columns': plan.stages.length }}>
        <thead>
          <tr>
            <th aria-label="阶段" />
            {plan.stages.map((s) => (
              <th key={s.id} scope="col" data-state={s.state}>
                <div className="pot" ref={bind(s.id)} />
                <span>
                  <b>{s.name}</b>
                  <em>{{ done: '做完了', current: '进行中', upcoming: '还没开始' }[s.state]}</em>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row('要做成', (s) => s.goal)}
          {row('已学', (s) => (
            <>
              <span className="num big">{fmt.hours(s.studied / 60)}</span>
              <small className="num"> / {fmt.hours(s.estimate)} 小时</small>
              <div className="meter">
                <i style={{ width: `${Math.min(1, s.progress) * 100}%` }} />
              </div>
            </>
          ))}
          {row('日子', (s) =>
            s.start ? (
              <>
                {fmt.date(s.start)} – {s.end ? fmt.date(s.end) : '现在'}
              </>
            ) : (
              <small>前一个做完就开始</small>
            ),
          )}
          {row('期限', (s) =>
            s.due ? (
              <>
                {fmt.date(s.due)}{' '}
                <small>
                  {s.end
                    ? lateText(Math.round((new Date(s.end) - new Date(s.due)) / 864e5))
                    : `还有 ${s.daysLeft} 天`}
                </small>
              </>
            ) : (
              <small>没有设</small>
            ),
          )}
          {row('每周', (s) => {
            const weeks = weekly(s);
            return weeks.length ? (
              <div className="bars">
                {weeks.map((w) => (
                  <span
                    key={w.date}
                    data-tip={`${fmt.date(w.date)}那周：${fmt.seconds(w.studied)}`}
                  >
                    <u style={{ bottom: `${(w.target / 60 / 18) * 100}%` }} />
                    <i style={{ height: `${Math.min(1, w.studied / 3600 / 18) * 100}%` }} />
                  </span>
                ))}
              </div>
            ) : null;
          })}
          {row('照现在的速度', (s) =>
            s.state === 'current' ? (
              <>
                {ahead && (
                  <p>
                    {fmt.date(ahead.date)}做完 {s.due && <small>{lateText(ahead.late)}</small>}
                  </p>
                )}
                <StageActions plan={plan} key={s.id} />
              </>
            ) : null,
          )}
        </tbody>
      </table>
    </section>
  );
}

/** 单计划：整个计划的情况 */
export function OverviewPanel({ plan, onEdit }) {
  useData();
  return (
    <Panel
      id="overview"
      title="计划"
      note={<span className="num">{fmt.percent(plan.progress)}</span>}
      tools={
        <IconButton tip="编辑计划" onClick={() => onEdit(plan)}>
          <Pencil size={13} />
        </IconButton>
      }
    >
      <p className="goal">{plan.goal}</p>
      <div className="meter">
        <i style={{ width: `${plan.progress * 100}%` }} />
      </div>
      <dl className="facts">
        <div>
          <dt>累计</dt>
          <dd>
            {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时
          </dd>
        </div>
        <div>
          <dt>开始</dt>
          <dd>{fmt.date(plan.start)}</dd>
        </div>
        <div>
          <dt>期限</dt>
          <dd>{fmt.date(plan.due)}</dd>
        </div>
        <div>
          <dt>每天</dt>
          <dd>{fmt.minutes(plan.daily)}</dd>
        </div>
        <div>
          <dt>学习日</dt>
          <dd>{fmt.weekdays(plan.weekdays)}</dd>
        </div>
      </dl>
      <h3>最近 14 天</h3>
      <Bars days={plan.recent} />
      <p className="sum">
        <span>平均每天</span>
        <span className="num">{fmt.seconds(plan.average)}</span>
      </p>
    </Panel>
  );
}

// ---------- 新建 / 编辑 ----------
export function PlanForm({ plan, onClose }) {
  const [weekdays, setWeekdays] = useState(plan?.weekdays ?? [0, 1, 2, 3, 4]);
  const [stages, setStages] = useState(plan?.staged ? plan.stages.map((s) => s.name) : []);
  return (
    <form
      className="planform"
      onSubmit={(e) => {
        e.preventDefault();
        onClose(true);
      }}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <label>
        <span>名称</span>
        <input name="name" defaultValue={plan?.name} autoFocus required />
      </label>
      <label>
        <span>目标</span>
        <input name="goal" defaultValue={plan?.goal} placeholder="学完能做成什么" />
      </label>
      <label>
        <span>总时长</span>
        <input
          type="number"
          defaultValue={plan ? Math.round(plan.estimate / 60) : 60}
          min="1"
        />{' '}
        小时
      </label>
      <label>
        <span>期限</span>
        <input type="date" defaultValue={plan?.due ?? '2027-03-31'} />
      </label>
      <div className="pick">
        <span>学习日</span>
        {'一二三四五六日'.split('').map((d, i) => (
          <button
            type="button"
            key={d}
            aria-pressed={weekdays.includes(i)}
            onClick={() =>
              setWeekdays(
                weekdays.includes(i) ? weekdays.filter((x) => x !== i) : [...weekdays, i].sort(),
              )
            }
          >
            {d}
          </button>
        ))}
      </div>
      <div className="pick stagelist">
        <span>阶段</span>
        <div>
          {stages.map((name, i) => (
            <input
              key={i}
              aria-label={`第 ${i + 1} 个阶段`}
              defaultValue={name}
              placeholder="阶段名称"
            />
          ))}
          <button type="button" className="quiet" onClick={() => setStages([...stages, ''])}>
            {stages.length ? '再加一个' : '分成几个阶段'}
          </button>
        </div>
      </div>
      <div className="acts">
        <button type="submit" className="primary">
          {plan ? '保存' : '新建'}
        </button>
        <button type="button" className="quiet" onClick={() => onClose()}>
          取消
        </button>
      </div>
    </form>
  );
}
