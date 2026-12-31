import type { PointerEvent } from 'react';
import type { StageEdge, StageSummary, Timeline as TimelineData } from '../../api/types';
import { addDays, diffDays, formatDayLabel, formatShortDate } from '../../lib/dates';
import { formatMinutes, formatSeconds } from '../../lib/format';
import { hoursText, startedOf } from '../../lib/stages';
import styles from './Timeline.module.css';

/** 进行中的用计划颜色，做完的一深一浅交替，不在阶段里的是灰的 */
const toneOf = (stage: StageSummary | undefined, index: number) => {
  if (!stage) return 'var(--color-text-tertiary)';
  if (stage.end === null) return 'var(--c)';
  return `color-mix(in srgb, var(--c) ${index % 2 ? 62 : 36}%, var(--color-bg-elevated))`;
};

/**
 * 从计划开始到今天每天学了多久，按阶段分段，一天里有两个阶段时柱子分成两截。
 * 传入 onMove 时分界可以拖（一天一格），也可以用方向键挪
 */
export function Timeline({
  data: { stages: all, days },
  today,
  onMove,
}: {
  data: TimelineData;
  today: string;
  onMove?: (index: number, date: string) => void;
}) {
  const stages = startedOf(all);
  const first = days[0].date;
  const count = days.length;
  const totals = days.map((day) => day.parts.reduce((total, part) => total + part.seconds, 0));
  const max = Math.max(...totals, 1);

  const indexOf = (edge: StageEdge) => diffDays(first, edge.date);
  /** 分界在横向的位置（0 ~ 1）；当天换阶段的画在那天柱子中间 */
  const place = (edge: StageEdge) =>
    Math.min(1, (indexOf(edge) + (edge.at === null ? 0 : 0.5)) / count);
  const placeEnd = ({ date, at }: StageEdge) =>
    place(at === null ? { date: addDays(date, 1), at } : { date, at });

  const move = (index: number, to: number) => {
    const low = indexOf(stages[index - 1].start) + 1;
    const next = stages.at(index + 1);
    const high = next ? indexOf(next.start) - 1 : count - 1;
    if (low <= high) onMove?.(index, addDays(first, Math.min(high, Math.max(low, to))));
  };
  const drag = (event: PointerEvent<HTMLElement>, index: number) => {
    const { currentTarget: handle, pointerId, clientX } = event;
    if (!handle.hasPointerCapture(pointerId) || !handle.parentElement) return;
    const { left, width } = handle.parentElement.getBoundingClientRect();
    const to = Math.round(((clientX - left) / width) * count);
    if (to !== indexOf(stages[index].start)) move(index, to);
  };

  /** 鼠标停在一天上时的明细 */
  const tip = (index: number) => {
    const { date, parts, targetMinutes } = days[index];
    const name = (stage: number | null) =>
      stage === null ? '不在阶段里' : (stages.at(stage)?.name ?? '');
    return [
      formatDayLabel(date, today),
      totals[index] > 0 ? formatSeconds(totals[index]) : '没学',
      ...(targetMinutes > 0 ? [`目标 ${formatMinutes(targetMinutes)}`] : []),
      ...(parts.length > 1
        ? parts.map((part) => `${name(part.stage)}：${formatSeconds(part.seconds)}`)
        : []),
    ].join('\n');
  };

  return (
    <div>
      <div className={styles.segments}>
        {stages.map((stage) => {
          const left = place(stage.start);
          const width = (stage.end ? placeEnd(stage.end) : 1) - left;
          // 太窄的写不下
          return (
            width > 0.09 && (
              <div
                key={stage.id}
                className={styles.segment}
                style={{ left: `${left * 100}%`, width: `${width * 100}%` }}
              >
                <b>{stage.name}</b>
                <span>{hoursText(stage.studiedSeconds)}</span>
              </div>
            )
          );
        })}
      </div>

      <div className={styles.plot}>
        {days.map(({ date, parts }, index) => (
          <div key={date} className={styles.day} data-tip={tip(index)}>
            {/* 先学的在下面 */}
            {[...parts].reverse().map(({ stage, seconds }) => (
              <i
                key={stage}
                style={{
                  height: `${(seconds / max) * 100}%`,
                  background: toneOf(stage === null ? undefined : stages.at(stage), stage ?? 0),
                }}
              />
            ))}
            {parts.length === 0 && <i className={styles.none} />}
          </div>
        ))}

        {stages.map((stage, index) => {
          if (index === 0) return null;
          const style = { left: `${place(stage.start) * 100}%` };
          if (!onMove) return <span key={index} className={styles.divider} style={style} />;
          return (
            <button
              key={index}
              type="button"
              role="slider"
              aria-label={`第 ${index + 1} 段从哪天开始`}
              aria-valuemin={0}
              aria-valuemax={count - 1}
              aria-valuenow={indexOf(stage.start)}
              aria-valuetext={formatShortDate(stage.start.date, today)}
              className={`${styles.divider} ${styles.handle}`}
              style={style}
              onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
              onPointerMove={(event) => drag(event, index)}
              onKeyDown={(event) => {
                const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
                if (step) move(index, indexOf(stage.start) + step);
              }}
            />
          );
        })}
      </div>

      <div className={styles.axis}>
        {days.map(({ date }, index) => {
          const last = index === count - 1;
          // 首尾和每月 1 日写日期；离两头太近的不写，免得挤在一起
          const near = index < count * 0.08 || index > count * 0.9;
          if (index > 0 && !last && (!date.endsWith('-01') || near)) return null;
          return (
            <span
              key={date}
              className={last ? styles.axisEnd : undefined}
              style={last ? undefined : { left: `${(index / count) * 100}%` }}
            >
              {last ? '今天' : formatShortDate(date)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
