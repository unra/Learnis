import { useClock, usePlans } from '../../api/hooks';
import { startedOf, upcomingOf } from '../../lib/stages';
import { ExtendSheet } from './ExtendSheet';
import { FinishSheet } from './FinishSheet';
import { StageSheet } from './StageSheet';

/** 要做什么：完成、延长、编辑一个阶段，开始一个（可以是排好的），先排着一个 */
export interface StageTask {
  kind: 'finish' | 'extend' | 'edit' | 'start' | 'plan';
  planId: number;
  stageId?: number;
}

/** 阶段的几个面板。计划页、计划详情、月历共用：完成之后可以直接接着开始下一个 */
export function StageSheets({
  task,
  onTask,
}: {
  task: StageTask | null;
  onTask: (task: StageTask | null) => void;
}) {
  const { data: clock } = useClock();
  const { data: plans } = usePlans(true);
  // 完成之后各阶段的起止都变了，要用刷新过的
  const plan = plans?.find((item) => item.id === task?.planId);
  if (!task || !clock || !plan) return null;

  const stage = plan.stages.find((item) => item.id === task.stageId);
  const started = startedOf(plan.stages).find((item) => item.id === task.stageId);
  const onClose = () => onTask(null);
  if (task.kind === 'finish' && started)
    return (
      <FinishSheet
        plan={plan}
        stage={started}
        clock={clock}
        onClose={onClose}
        onNext={() =>
          onTask({ kind: 'start', planId: plan.id, stageId: upcomingOf(plan.stages)[0]?.id })
        }
      />
    );
  if (task.kind === 'extend' && started)
    return <ExtendSheet plan={plan} stage={started} today={clock.today} onClose={onClose} />;
  if (task.kind === 'edit' || task.kind === 'start' || task.kind === 'plan')
    return (
      <StageSheet
        key={task.kind}
        kind={task.kind}
        plan={plan}
        stage={stage}
        clock={clock}
        onClose={onClose}
      />
    );
  return null;
}
