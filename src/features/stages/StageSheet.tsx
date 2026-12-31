import { useState } from 'react';
import { useSaveStage, useStagePreview } from '../../api/hooks';
import type { Clock, PlanSummary, StageInput, StageSummary } from '../../api/types';
import { DatePicker } from '../../components/ui/DatePicker';
import { Field } from '../../components/ui/Field';
import forms from '../../components/ui/forms.module.css';
import { Sheet } from '../../components/ui/Sheet';
import { SheetForm } from '../../components/ui/SheetForm';
import { useToast } from '../../components/ui/toast/ToastContext';
import { addDays, diffDays } from '../../lib/dates';
import {
  hoursText,
  nextStart,
  paceOf,
  previewText,
  ratioText,
  type Started,
  startedOf,
} from '../../lib/stages';
import { DueSuggestion } from './DueSuggestion';
import { ScopeFields } from './ScopeFields';
import { Tip } from './Tip';

interface StageSheetProps {
  /** 开始一个阶段（stage 是排好的那个）、先排着、改一个已有的 */
  kind: 'start' | 'plan' | 'edit';
  plan: PlanSummary;
  stage?: StageSummary;
  clock: Clock;
  onClose: () => void;
}

const TITLES = { start: '开始下一个阶段', plan: '先排一个阶段', edit: '编辑阶段' };
const SUBMITS = { start: '开始', plan: '排上', edit: '保存' };
const DONE = { start: '新阶段开始了', plan: '排好了', edit: '已保存' };

export function StageSheet(props: StageSheetProps) {
  return (
    <Sheet open onClose={props.onClose} title={TITLES[props.kind]} width={560}>
      <StageForm {...props} />
    </Sheet>
  );
}

/** 新阶段先按上个阶段的实际填：用了多久、花了几天，从它做完的时候接上 */
function initial(
  kind: StageSheetProps['kind'],
  today: string,
  previous: Started,
  stage?: StageSummary,
): StageInput {
  if (kind === 'edit' && stage) return stage;
  const hours = Math.max(1, Math.round(previous.studiedSeconds / 3600 / 5) * 5);
  const start = kind === 'start' && previous.end ? nextStart(previous.end) : null;
  // 当天做完的也至少给到第二天：今天学过上个阶段的，目标从明天才开始排
  const span = Math.max(1, diffDays(previous.start.date, previous.end?.date ?? today));
  const from = start && start.date > today ? start.date : today;
  return {
    name: stage?.name ?? '',
    goal: stage?.goal ?? '',
    estimateMinutes: stage ? stage.estimateMinutes : hours * 60,
    dueDate: start && addDays(from, span),
    start,
  };
}

function StageForm({ kind, plan, stage, clock, onClose }: StageSheetProps) {
  const { today } = clock;
  const started = startedOf(plan.stages);
  const [input, setInput] = useState(() =>
    initial(kind, today, started[started.length - 1], stage),
  );
  const update = (change: Partial<StageInput>) => setInput((now) => ({ ...now, ...change }));
  const save = useSaveStage();
  const toast = useToast();

  const id = kind === 'plan' ? null : (stage?.id ?? null);
  const finished = stage?.end != null;
  const preview = useStagePreview(plan.id, id, input, input.start !== null && !finished);

  /** 上一个做完的，拿来对比 */
  const last = kind === 'edit' ? undefined : started.filter((item) => item.end !== null).at(-1);
  const times = last && ratioText(last);
  /** 接着上一个做完的时候，最早只能从这里开始 */
  const earliest = kind === 'start' && last?.end ? nextStart(last.end) : undefined;
  const first = kind === 'edit' && stage?.id === started[0].id;

  const submit = () =>
    save.mutate(
      { planId: plan.id, id, input },
      {
        onSuccess: () => {
          toast.show(DONE[kind], 'success');
          onClose();
        },
        onError: toast.error,
      },
    );

  const note = () => {
    if (finished) return '';
    if (!input.start) return '轮到它时再排每日目标';
    return preview.data && previewText(preview.data, input, today);
  };
  return (
    <SheetForm
      note={note()}
      error={preview.error?.message}
      submitLabel={SUBMITS[kind]}
      disabled={input.name.trim() === '' || save.isPending}
      onSubmit={submit}
      onCancel={onClose}
    >
      {last && (
        <Tip>
          「{last.name}」实际用了 {hoursText(last.studiedSeconds)}
          {times && `，是预估的 ${times}`}。{!stage && '下面先按它的实际时长填好，可以改。'}
        </Tip>
      )}

      <Field label="这个阶段要做到什么">
        <input
          className={forms.input}
          value={input.name}
          maxLength={40}
          placeholder="例如：第三个短片"
          autoFocus
          onChange={(event) => update({ name: event.target.value })}
        />
      </Field>
      <Field label="说明" hint="可选">
        <textarea
          className={forms.textarea}
          value={input.goal}
          maxLength={500}
          onChange={(event) => update({ goal: event.target.value })}
        />
      </Field>

      {/* 别的阶段从哪天开始，在时间线上调整划分 */}
      {input.start && (earliest || first) && (
        <Field label="从哪天开始" as="div">
          <DatePicker
            ariaLabel="从哪天开始"
            value={input.start.date}
            today={today}
            min={earliest?.date}
            max={earliest && earliest.date < today ? today : (earliest?.date ?? stage?.end?.date)}
            onChange={(date) =>
              update({ start: date === earliest?.date ? earliest : { date, at: null } })
            }
          />
        </Field>
      )}

      <ScopeFields
        minutesLabel="预估时长"
        minutesOff="不设，做到哪算哪"
        dueLabel="结束日期"
        dueOff="不设，就没有每日目标"
        minutes={input.estimateMinutes}
        due={input.dueDate}
        usualMinutes={40 * 60}
        usualDue={addDays(today, 29)}
        today={today}
        minDue={input.start?.date ?? today}
        onMinutes={(estimateMinutes) => update({ estimateMinutes })}
        onDue={(dueDate) => update({ dueDate })}
      />

      {!finished && input.dueDate === null && (
        <Tip>
          <DueSuggestion
            estimateMinutes={input.estimateMinutes}
            studiedSeconds={stage?.studiedSeconds ?? 0}
            pace={paceOf(plan)}
            today={today}
            onPick={(dueDate) => update({ dueDate })}
          />
        </Tip>
      )}
    </SheetForm>
  );
}
