import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import type { PlanSummary } from '../../api/types';
import { ChevronRightIcon, PencilIcon } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { addDays, formatDateRange, formatShortDate } from '../../lib/dates';
import { formatHours, formatMinutes, formatPercent, formatSeconds } from '../../lib/format';
import { planColorVar } from '../../lib/planColors';
import {
  currentOf,
  daysLeft,
  onlyStageOf,
  progressOf,
  startedOf,
  upcomingOf,
} from '../../lib/stages';
import { describeWeekdays } from '../../lib/weekdays';
import type { StageTask } from '../stages/StageSheets';
import styles from './PlanCard.module.css';

interface PlanCardProps {
  plan: PlanSummary;
  today: string;
  onEdit: () => void;
  onTask: (task: StageTask) => void;
  onToggleArchive: () => void;
  onDelete: () => void;
}

/** 计划卡片，点进去看各阶段。没分过阶段的不提「阶段」；分了以后主要数字是进行中那个阶段的 */
export function PlanCard({
  plan,
  today,
  onEdit,
  onTask,
  onToggleArchive,
  onDelete,
}: PlanCardProps) {
  const color = planColorVar(plan.color);
  const single = onlyStageOf(plan);
  const current = currentOf(plan.stages);
  const progress = progressOf(plan);
  const expired = !plan.archived && (daysLeft(current, today) ?? 0) < 0;
  const goal = single ? single.goal : plan.goal;
  const total = `${formatHours(plan.studiedSeconds / 60)} 小时`;
  const open = (kind: StageTask['kind']) =>
    onTask({ kind, planId: plan.id, stageId: (current ?? upcomingOf(plan.stages).at(0))?.id });

  return (
    <article className={plan.archived ? `${styles.card} ${styles.archived}` : styles.card}>
      <div className={styles.top}>
        <div className={styles.heading}>
          <span className={styles.colorBar} style={{ background: color }} />
          <h3 className={styles.name}>
            {/* 整张卡片都能点，按钮浮在上面 */}
            <Link to={`/plans/${plan.id}`} className={styles.link}>
              {plan.name}
              <ChevronRightIcon />
            </Link>
          </h3>
          {!single && (
            <p className={styles.stage}>
              {current ? current.name : '没有进行中的阶段'}
              {current && <span>第 {startedOf(plan.stages).length} 个阶段</span>}
            </p>
          )}
          {goal && <p className={styles.goal}>{goal}</p>}
        </div>
        {progress !== null && (
          <ProgressRing
            progress={progress}
            size={72}
            stroke={8}
            color={color}
            label={`已完成 ${formatPercent(progress)}`}
          >
            <span className={styles.percent}>{formatPercent(progress)}</span>
          </ProgressRing>
        )}
      </div>

      <div className={styles.body}>
        {!plan.archived && (
          <RecentDays
            seconds={plan.recentSeconds}
            dailySeconds={plan.dailyMinutes * 60}
            today={today}
            color={color}
          />
        )}

        <dl className={styles.stats}>
          {current && (
            <>
              <div>
                <dt>{single ? '已学' : '这个阶段'}</dt>
                <dd>
                  {formatHours(current.studiedSeconds / 60)}
                  <span className={styles.of}>
                    {' '}
                    {current.estimateMinutes && `/ ${formatHours(current.estimateMinutes)} `}小时
                  </span>
                </dd>
              </div>
              <div>
                <dt>{expired ? '已到期' : '期限'}</dt>
                <dd>
                  {current.dueDate
                    ? formatDateRange(current.start.date, current.dueDate, today)
                    : '没设'}
                </dd>
              </div>
              <div>
                <dt>每天约</dt>
                <dd>{plan.dailyMinutes > 0 ? formatMinutes(plan.dailyMinutes) : '没有目标'}</dd>
              </div>
            </>
          )}
          <div>
            <dt>{single ? '学习日' : '累计'}</dt>
            <dd>{single ? describeWeekdays(plan.studyWeekdays) : total}</dd>
          </div>
        </dl>
      </div>

      <div className={styles.actions}>
        {!plan.archived && expired && (
          <>
            <Button size="sm" variant="primary" onClick={() => open('finish')}>
              完成，开始下一个
            </Button>
            <Button size="sm" onClick={() => open('extend')}>
              延长
            </Button>
          </>
        )}
        {!plan.archived && !expired && (single || current) && (
          <Button size="sm" onClick={single ? onEdit : () => open('edit')}>
            <PencilIcon />
            {single ? '编辑' : '编辑阶段'}
          </Button>
        )}
        {!plan.archived && !current && (
          <Button size="sm" onClick={() => open('start')}>
            开始下一个阶段
          </Button>
        )}
        <Button size="sm" variant="plain" onClick={onToggleArchive}>
          {plan.archived ? '恢复' : '归档'}
        </Button>
        <Button size="sm" variant="danger" onClick={onDelete}>
          删除
        </Button>
      </div>
    </article>
  );
}

/**
 * 最近 14 天每天学了多少，按计划颜色；没学的那天只留一小截灰。
 * 高度相对这几天里最多的一天（至少按每天的计划时长算，学得少时柱子也矮），鼠标停上去看日期和时长
 */
function RecentDays({
  seconds,
  dailySeconds,
  today,
  color,
}: {
  seconds: number[];
  dailySeconds: number;
  today: string;
  color: string;
}) {
  const max = Math.max(...seconds, dailySeconds, 1);
  const average = seconds.reduce((sum, value) => sum + value, 0) / seconds.length;
  return (
    <div className={styles.recentBox}>
      <div className={styles.recent} style={{ '--c': color } as CSSProperties}>
        {seconds.map((value, index) => (
          <i
            key={index}
            className={value > 0 ? undefined : styles.zero}
            style={{ height: `${Math.max(8, (value / max) * 100)}%` }}
            data-tip={[
              formatShortDate(addDays(today, index - seconds.length + 1), today),
              value > 0 ? formatSeconds(value) : '没学',
            ].join('\n')}
          />
        ))}
      </div>
      <p className={styles.recentNote}>
        最近 {seconds.length} 天，平均每天 {formatSeconds(average)}
      </p>
    </div>
  );
}
