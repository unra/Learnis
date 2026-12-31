import { type CSSProperties, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { useClock, useDeleteStage, usePlans, useReopenStage } from '../api/hooks';
import { CheckIcon, ChevronLeftIcon, PlusIcon } from '../components/icons';
import { Button } from '../components/ui/Button';
import { useToast } from '../components/ui/toast/ToastContext';
import { PlanSheet } from '../features/plans/PlanSheet';
import { Arrange } from '../features/stages/Arrange';
import { CurrentStage } from '../features/stages/CurrentStage';
import { StageSheets, type StageTask } from '../features/stages/StageSheets';
import { formatShortDate } from '../lib/dates';
import { formatHours } from '../lib/format';
import { planColorVar } from '../lib/planColors';
import {
  currentOf,
  edgeText,
  hoursText,
  onlyStageOf,
  ratioText,
  startedOf,
  upcomingOf,
} from '../lib/stages';
import blocks from '../styles/blocks.module.css';
import page from '../styles/page.module.css';
import styles from './PlanPage.module.css';
import dock from './PlansPage.module.css';

/** 点进一个计划：累计、时间线、进行中的阶段、接下来的、已完成的 */
export function PlanPage() {
  const id = Number(useParams().id);
  const { data: plans } = usePlans(true);
  const { data: clock } = useClock();
  const reopen = useReopenStage();
  const remove = useDeleteStage();
  const toast = useToast();
  const [task, setTask] = useState<StageTask | null>(null);
  const [editing, setEditing] = useState(false);

  if (!plans || !clock) return <div className={page.page} />;
  const plan = plans.find((item) => item.id === id);
  if (!plan) return <Navigate to="/plans" replace />;

  const { today, timezone } = clock;
  const current = currentOf(plan.stages);
  const upcoming = upcomingOf(plan.stages);
  const finished = startedOf(plan.stages)
    .filter((stage) => stage.end !== null)
    .reverse();
  const staged = !onlyStageOf(plan);
  const open = (kind: StageTask['kind'], stageId?: number) =>
    setTask({ kind, planId: plan.id, stageId });

  return (
    <>
      <div className={page.page}>
        <header className={`${page.header} ${page.headerWithActions}`}>
          <div className={page.headerText}>
            <Link to="/plans" className={styles.back}>
              <ChevronLeftIcon />
              计划
            </Link>
            <h1 className={page.title}>{plan.name}</h1>
            {plan.goal && <p className={page.subtitle}>{plan.goal}</p>}
            <p className={page.subtitle}>
              累计 {formatHours(plan.studiedSeconds / 60)}
              {staged && plan.totalMinutes && ` / ${formatHours(plan.totalMinutes)}`} 小时，
              {formatShortDate(plan.startDate, today)}开始
              {staged && plan.endDate && `，到 ${formatShortDate(plan.endDate, today)}`}
            </p>
          </div>
          {!plan.archived && (
            <div className={page.headerActions}>
              <Button onClick={() => setEditing(true)}>编辑计划</Button>
            </div>
          )}
        </header>

        <div className={styles.stack} style={{ '--c': planColorVar(plan.color) } as CSSProperties}>
          <Arrange key={plan.id} plan={plan} clock={clock} />

          {current ? (
            <CurrentStage plan={plan} stage={current} clock={clock} onTask={setTask} />
          ) : (
            <section className={blocks.empty}>
              <h2 className={blocks.emptyTitle}>现在没有进行中的阶段</h2>
              <p>照样可以计时，时间算进计划的累计。</p>
              {!plan.archived && (
                <Button
                  variant="primary"
                  className={dock.emptyButton}
                  onClick={() => open('start', upcoming.at(0)?.id)}
                >
                  开始{upcoming.length > 0 ? `「${upcoming[0].name}」` : '下一个阶段'}
                </Button>
              )}
            </section>
          )}

          {upcoming.length > 0 && (
            <section>
              <h2 className={`${blocks.sectionTitle} ${styles.listTitle}`}>接下来</h2>
              <ul className={`${blocks.list} ${styles.later}`}>
                {upcoming.map((stage) => (
                  <li key={stage.id} className={blocks.row}>
                    <span className={blocks.rowMain}>
                      <span className={blocks.rowTitle}>{stage.name}</span>
                      <span className={blocks.rowMeta}>
                        {stage.estimateMinutes
                          ? `预估 ${formatHours(stage.estimateMinutes)} 小时`
                          : '没设时长'}
                      </span>
                    </span>
                    {!plan.archived && (
                      <span className={blocks.rowActions}>
                        <Button size="sm" variant="plain" onClick={() => open('edit', stage.id)}>
                          编辑
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={remove.isPending}
                          onClick={() => remove.mutate(stage.id, { onError: toast.error })}
                        >
                          删除
                        </Button>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {finished.length > 0 && (
            <section>
              <h2 className={`${blocks.sectionTitle} ${styles.listTitle}`}>已完成</h2>
              <ul className={blocks.list}>
                {finished.map((stage, index) => {
                  const estimate = stage.firstEstimateMinutes ?? stage.estimateMinutes;
                  return (
                    <li key={stage.id} className={blocks.row}>
                      <span className={styles.check}>
                        <CheckIcon />
                      </span>
                      <span className={blocks.rowMain}>
                        <span className={blocks.rowTitle}>{stage.name}</span>
                        <span className={blocks.rowMeta}>
                          {edgeText(stage.start, today, timezone)} –{' '}
                          {stage.end && edgeText(stage.end, stage.start.date, timezone)}
                        </span>
                      </span>
                      <span className={styles.spent}>
                        <b>{hoursText(stage.studiedSeconds)}</b>
                        <span className={blocks.rowMeta}>
                          {estimate
                            ? `预估 ${formatHours(estimate)}，${ratioText(stage)}`
                            : '没设预估'}
                        </span>
                      </span>
                      {!plan.archived && (
                        <span className={blocks.rowActions}>
                          {index === 0 && !current && (
                            <Button
                              size="sm"
                              variant="plain"
                              disabled={reopen.isPending}
                              onClick={() => reopen.mutate(stage.id, { onError: toast.error })}
                            >
                              还没做完
                            </Button>
                          )}
                          <Button size="sm" variant="plain" onClick={() => open('edit', stage.id)}>
                            编辑
                          </Button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>

        <StageSheets task={task} onTask={setTask} />
        <PlanSheet open={editing} plan={plan} onClose={() => setEditing(false)} />
      </div>

      {!plan.archived && (
        <div className={dock.dock}>
          <Button
            variant="primary"
            className={dock.dockButton}
            onClick={() => open(current ? 'plan' : 'start')}
          >
            <PlusIcon />
            {current ? '先排一个阶段' : '开始新阶段'}
          </Button>
        </div>
      )}
    </>
  );
}
