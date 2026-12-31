import type { AllocationPreview, PlanSummary, StageEdge, StageSummary } from '../api/types';
import { addDays, diffDays, formatShortDate, formatTimeOfDay } from './dates';
import { formatHours, formatMinutes } from './format';

/** 和 Rust 端 plans::MAX_TOTAL_MINUTES 一致 */
export const MAX_MINUTES = 100_000 * 60;

/** 开始了的阶段 */
export type Started = StageSummary & { start: StageEdge };

export const startedOf = (stages: StageSummary[]) =>
  stages.filter((stage): stage is Started => stage.start !== null);
/** 进行中的阶段，最多一个 */
export const currentOf = (stages: StageSummary[]) =>
  startedOf(stages).find((stage) => stage.end === null);
export const upcomingOf = (stages: StageSummary[]) =>
  stages.filter((stage) => stage.start === null);

/** 没分过阶段的计划：界面上不提「阶段」，编辑计划就是编辑它 */
export const onlyStageOf = (plan: PlanSummary) =>
  plan.stages.length === 1 ? currentOf(plan.stages) : undefined;

/** 进行中的阶段学了几成；没有进行中的、没设时长的是 null */
export function progressOf(plan: PlanSummary) {
  const current = currentOf(plan.stages);
  return current?.estimateMinutes ? current.studiedSeconds / 60 / current.estimateMinutes : null;
}

/** 离结束日期还有几天，过了是负数；没设是 null */
export const daysLeft = (stage: StageSummary | undefined, today: string) =>
  stage?.dueDate ? diffDays(today, stage.dueDate) : null;

/** 最近 14 天平均每天学多少分钟 */
export const paceOf = ({ recentSeconds }: PlanSummary) =>
  recentSeconds.reduce((sum, value) => sum + value, 0) / Math.max(recentSeconds.length, 1) / 60;

/** 照每天这么多分钟的速度，哪天学完；没设时长、最近没怎么学时推不出来 */
export function expectedEnd(
  estimateMinutes: number | null,
  studiedSeconds: number,
  pace: number,
  today: string,
) {
  if (estimateMinutes === null || pace < 1) return null;
  const days = Math.ceil((estimateMinutes - studiedSeconds / 60) / pace);
  return addDays(today, Math.max(1, days) - 1);
}

/** 上一个做到这里，下一个从什么时候接上 */
export const nextStart = (end: StageEdge): StageEdge =>
  end.at === null ? { date: addDays(end.date, 1), at: null } : end;

export const sameEdge = (a: StageEdge, b: StageEdge) => a.date === b.date && a.at === b.at;

// ---------- 说法 ----------

export const hoursText = (seconds: number) => `${formatHours(seconds / 60)} 小时`;

/** 哪一天；当天换阶段的带上时刻 */
export function edgeText({ date, at }: StageEdge, today: string, timezone: string) {
  const day = formatShortDate(date, today);
  return at === null ? day : `${day} ${formatTimeOfDay(at, timezone)}`;
}

/** 实际是预估的几倍；没设预估时没有 */
export const ratioText = (stage: StageSummary, seconds = stage.studiedSeconds) => {
  const estimate = stage.firstEstimateMinutes ?? stage.estimateMinutes;
  return estimate ? `${(seconds / 60 / estimate).toFixed(1)} 倍` : null;
};

/** 填表时底部那一句：保存后每天多少 */
export function previewText(
  { studyDayCount, minDailyMinutes, maxDailyMinutes }: AllocationPreview,
  { estimateMinutes, dueDate }: { estimateMinutes: number | null; dueDate: string | null },
  today: string,
) {
  if (estimateMinutes === null || dueDate === null) return '';
  if (studyDayCount > 0) {
    const [min, max] = [formatMinutes(minDailyMinutes), formatMinutes(maxDailyMinutes)];
    return `共 ${studyDayCount} 个学习日，每天 ${min === max ? min : `${min} ~ ${max}`}`;
  }
  return dueDate < today
    ? '结束日期已经过了，不再有每日目标'
    : '已经学满，或者到那天没有学习日了，不会有每日目标';
}
