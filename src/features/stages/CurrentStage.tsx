import { useSaveStage } from '../../api/hooks';
import type { Clock, PlanSummary } from '../../api/types';
import { CheckIcon, PencilIcon } from '../../components/icons';
import { Button } from '../../components/ui/Button';
import { ProgressRing } from '../../components/ui/ProgressRing';
import { useToast } from '../../components/ui/toast/ToastContext';
import { diffDays, formatShortDate } from '../../lib/dates';
import { formatHours, formatMinutes, formatPercent } from '../../lib/format';
import { planColorVar } from '../../lib/planColors';
import { daysLeft, edgeText, paceOf, progressOf, type Started } from '../../lib/stages';
import blocks from '../../styles/blocks.module.css';
import cards from './card.module.css';
import styles from './CurrentStage.module.css';
import { DueSuggestion } from './DueSuggestion';
import type { StageTask } from './StageSheets';

/** 进行中的阶段：计划详情里最大的一张卡片 */
export function CurrentStage({
  plan,
  stage,
  clock,
  onTask,
}: {
  plan: PlanSummary;
  stage: Started;
  clock: Clock;
  onTask: (task: StageTask) => void;
}) {
  const { today, timezone } = clock;
  const save = useSaveStage();
  const toast = useToast();
  const progress = progressOf(plan);
  const minutes = stage.studiedSeconds / 60;
  const left = daysLeft(stage, today);
  const expired = left !== null && left < 0;
  const passed = Math.max(1, diffDays(stage.start.date, today) + 1);
  const open = (kind: StageTask['kind']) => onTask({ kind, planId: plan.id, stageId: stage.id });

  return (
    <article className={cards.card}>
      <div className={styles.top}>
        <div className={styles.heading}>
          <span className={`${blocks.badge} ${expired ? styles.due : styles.on}`}>
            {expired ? `已到期 ${-left} 天` : stage.start.date > today ? '还没到开始' : '进行中'}
          </span>
          <h2 className={styles.name}>{stage.name}</h2>
          {stage.goal && <p className={styles.goal}>{stage.goal}</p>}
        </div>
        {progress !== null && (
          <ProgressRing
            progress={progress}
            size={84}
            stroke={9}
            color={planColorVar(plan.color)}
            label={`已完成 ${formatPercent(progress)}`}
          >
            <span className={styles.percent}>{formatPercent(progress)}</span>
          </ProgressRing>
        )}
      </div>

      <dl className={styles.stats}>
        <div>
          <dt>已学</dt>
          <dd>
            {formatHours(minutes)}
            <span> {stage.estimateMinutes && `/ ${formatHours(stage.estimateMinutes)} `}小时</span>
          </dd>
        </div>
        <div>
          <dt>{expired ? '期限' : '还剩'}</dt>
          <dd>
            {stage.dueDate === null || left === null ? (
              '没设日期'
            ) : expired ? (
              formatShortDate(stage.dueDate, today)
            ) : (
              <>
                {left} 天<span>，到 {formatShortDate(stage.dueDate, today)}</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>每天的目标</dt>
          <dd>{plan.dailyMinutes > 0 ? formatMinutes(plan.dailyMinutes) : '没有'}</dd>
        </div>
        <div>
          <dt>实际平均每天</dt>
          <dd>{formatMinutes(minutes / passed)}</dd>
        </div>
      </dl>

      {expired && (
        <p className={cards.note}>先放着也可以：时间照常算进这个阶段，只是没有每日目标。</p>
      )}
      {stage.dueDate === null && (
        <p className={cards.note}>
          <DueSuggestion
            estimateMinutes={stage.estimateMinutes}
            studiedSeconds={stage.studiedSeconds}
            pace={paceOf(plan)}
            today={today}
            onPick={(dueDate) =>
              save.mutate(
                { planId: plan.id, id: stage.id, input: { ...stage, dueDate } },
                { onError: toast.error },
              )
            }
          />
        </p>
      )}

      <div className={cards.actions}>
        {!plan.archived && (
          <>
            <Button variant={expired ? 'primary' : 'secondary'} onClick={() => open('finish')}>
              <CheckIcon />
              {expired ? '完成，开始下一个' : '完成'}
            </Button>
            <Button onClick={() => open('extend')}>延长</Button>
            <Button variant="plain" onClick={() => open('edit')}>
              <PencilIcon />
              编辑
            </Button>
          </>
        )}
        <span className={cards.spacer} />
        <span className={styles.since}>{edgeText(stage.start, today, timezone)} 开始</span>
      </div>
    </article>
  );
}
