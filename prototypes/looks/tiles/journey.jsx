// 单计划的「进度」：从第一天到期限，一天一根；下面一条是各阶段；右边的空地写照现在的速度哪天做完。
import { addDays, diffDays, fmt, range, store } from '../store.js';
import { ArrangeButtons, shortDate } from './today.jsx';
import { useSize, useTick, useUi } from './ui.jsx';

/** 照最近 14 天的平均，还要几天做完 minutes 分钟 */
export function forecast(plan, minutes) {
  if (minutes <= 0) return store.today;
  if (plan.average < 60) return null;
  return addDays(store.today, Math.ceil((minutes * 60) / plan.average));
}
/** 和期限比：早几天 / 晚几天 */
export function against(due, date) {
  if (!due || !date) return '';
  const d = diffDays(due, date);
  return d > 0 ? `比期限晚 ${d} 天` : d < 0 ? `比期限早 ${-d} 天` : '正好在期限那天';
}

/** 半年内的日子不写年份 */
export const nearDate = (date) =>
  Math.abs(diffDays(store.today, date)) < 180
    ? fmt.date(date).replace(/^\d+年/, '')
    : fmt.date(date);

export function Journey({ planId, date }) {
  useTick();
  const ui = useUi();
  const [ref, { w, h }] = useSize();
  const plan = store.plan(planId);
  const stage = plan.current;
  const total = diffDays(plan.start, plan.due) + 1;
  // 柱子一根挨一根，落在整像素上；星期天休息，自然就分出一周一周
  const at = (n) => Math.round((n * w) / total);
  const x = (d) => at(diffDays(plan.start, d));
  const wide = (d) => at(diffDays(plan.start, d) + 1) - x(d);
  const band = 22;
  const base = Math.max(20, h - band - 24); // 柱子的底
  const most = Math.max(...plan.days.map((d) => d.studied / 60), plan.daily) * 1.05;
  const tall = (minutes) => (minutes / most) * (base - 4);
  const months = range(plan.start, plan.due).filter((d) => d.endsWith('-01'));
  const left = stage ? stage.estimate - stage.studied / 60 : 0;
  const doneBy = stage && forecast(plan, left);
  const short = store.pending()[0];
  const nowX = x(store.today) + wide(store.today);
  // 还没定日子的阶段，排在前一个的期限后面
  let from = plan.start;
  const bands = plan.stages.map((s) => {
    const a = s.start ?? from;
    const b = s.end ?? s.due ?? plan.due;
    from = addDays(b, 1);
    return { ...s, a, b };
  });
  return (
    <div className="journey" ref={ref}>
      {w > 0 && (
        <svg width={w} height={h}>
          <path className="goal-line" d={`M0 ${base - tall(plan.daily)}H${nowX}`} />
          {plan.days.map((d) => (
            <g
              key={d.date}
              data-tip={`${fmt.date(d.date)} ${fmt.weekdayShort(d.date)}\n${d.studied >= 60 ? `已学 ${fmt.seconds(d.studied)}` : d.target ? '没有学' : '休息日'}`}
              onClick={() => ui.openDay(d.date)}
            >
              <rect className="hit" x={x(d.date)} y="0" width={wide(d.date)} height={base} />
              <rect
                className={`day ${d.date === date ? 'is-picked' : ''} ${d.target && d.studied < d.target * 60 - 30 && d.date < store.today ? 'is-short' : ''}`}
                x={x(d.date)}
                y={base - Math.round(tall(d.studied / 60))}
                width={wide(d.date)}
                height={Math.round(tall(d.studied / 60))}
              />
            </g>
          ))}
          <path className="base" d={`M0 ${base + 0.5}H${w}`} />
          <path className="today-line" d={`M${nowX} 0V${base + band + 6}`} />
          {bands.map((s) => {
            const [a, b] = [x(s.a), x(s.b) + wide(s.b) - 2];
            const say =
              s.state === 'done'
                ? `${s.name}\n${fmt.date(s.start)}到${fmt.date(s.end)}，学了 ${fmt.hours(s.studied / 60)} 小时`
                : `${s.name}\n${fmt.hours(s.studied / 60)} / ${fmt.hours(s.estimate)} 小时${s.due ? `，期限 ${fmt.date(s.due)}` : '，还没开始'}`;
            return (
              <g key={s.id} className={`stage is-${s.state}`} data-tip={say}>
                <rect x={a} y={base + 5} width={b - a} height={band} />
                {s.state === 'current' && (
                  <rect
                    className="fill"
                    x={a}
                    y={base + 5}
                    width={(b - a) * Math.min(1, s.progress)}
                    height={band}
                  />
                )}
                <text x={a + 8} y={base + 5 + 15}>
                  {s.name}
                  {b - a > 150 && (
                    <tspan dx="8">
                      {s.state === 'done' ? '' : `${fmt.hours(s.studied / 60)}/`}
                      {fmt.hours(s.state === 'done' ? s.studied / 60 : s.estimate)} 小时
                    </tspan>
                  )}
                </text>
              </g>
            );
          })}
          {doneBy && doneBy < plan.due && (
            <path className="eta" d={`M${x(doneBy)} ${base + 2}l-4 -7h8Z`} />
          )}
          {months.map((d) => (
            <text key={d} className="month" x={x(d)} y={h - 3}>
              {Number(d.slice(5, 7))}月
            </text>
          ))}
        </svg>
      )}
      <div className="forecast" style={{ left: nowX + 14 }}>
        {stage ? (
          <>
            <p>
              {stage.name}还差 <b>{fmt.hours(left)} 小时</b>
            </p>
            <p data-tip="按最近 14 天的平均算">
              照最近的速度，<b>{doneBy ? nearDate(doneBy) : '暂时算不出'}</b>
              {doneBy && '做完'}
            </p>
            <p>{against(stage.due, doneBy)}</p>
          </>
        ) : (
          <p>各阶段都做完了</p>
        )}
        {short && (
          <p className="short-line">
            {shortDate(short.date)} 差 {short.minutes} 分钟
            <ArrangeButtons item={short} />
          </p>
        )}
      </div>
    </div>
  );
}
