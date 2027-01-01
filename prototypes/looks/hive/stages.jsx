// 单计划的计划页：每个阶段的说明写在地图左边，引线连到它在地图上的那片地。
import { diffDays, fmt, store } from '../store.js';
import { Btn, useDesk } from './ui.jsx';
import { finishOf, pace, shortDate } from './world.js';

/** 阶段的几行字，地图注记和多计划的列表共用 */
export function stageLines(plan, stage) {
  if (stage.state === 'done') {
    const late = stage.due && diffDays(stage.due, stage.end);
    return [
      `${shortDate(stage.start)}到 ${shortDate(stage.end)}`,
      late ? `比期限${late > 0 ? '晚' : '早'} ${Math.abs(late)} 天` : null,
    ].filter(Boolean);
  }
  if (stage.state === 'upcoming') return ['还没开始'];
  const finish = finishOf(stage.left, plan.average);
  const soon = stage.start > store.today;
  return [
    soon && '明天开始',
    stage.due ? `期限 ${shortDate(stage.due)}，还有 ${stage.daysLeft} 天` : '没有设期限',
    finish &&
      `照现在的速度 ${shortDate(finish)}做完${stage.due ? `，${pace(finish, stage.due).text}` : ''}`,
  ].filter(Boolean);
}

export function Callouts({ refs, world, zone, setZone, small }) {
  const desk = useDesk();
  const { plan } = world.islands[0];
  if (!plan.staged) return null;
  return (
    <div className={`callouts ${small ? 'compact' : ''}`}>
      {plan.stages.map((s, i) => (
        <section
          key={s.id}
          ref={(el) => (refs.current[i] = el)}
          className={`${s.state} ${zone?.stage === i ? 'sel' : ''}`}
        >
          <button
            type="button"
            aria-pressed={zone?.stage === i}
            onClick={() => setZone(zone?.stage === i ? null : { stage: i })}
          >
            {s.name}
          </button>
          <p className="figure">
            <b>{fmt.hours(s.studied / 60)}</b> / {fmt.hours(s.estimate)} 小时
          </p>
          {!small && s.goal && <p>{s.goal}</p>}
          {stageLines(plan, s).map((line) => (
            <p key={line}>{line}</p>
          ))}
          {s.state === 'current' && (
            <div className="acts">
              <Btn small main onClick={(e) => desk.finish(plan, e)}>
                {plan.stages[i + 1] ? '完成，开始下一个' : '完成'}
              </Btn>
              <Btn small onClick={(e) => desk.extend(plan, e)}>
                延长
              </Btn>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
