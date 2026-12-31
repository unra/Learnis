import { useState } from 'react';
import { useSaveStage, useStagePreview } from '../../api/hooks';
import type { PlanSummary } from '../../api/types';
import { DatePicker } from '../../components/ui/DatePicker';
import { DurationInput } from '../../components/ui/DurationInput';
import { Field } from '../../components/ui/Field';
import forms from '../../components/ui/forms.module.css';
import { Sheet } from '../../components/ui/Sheet';
import { SheetForm } from '../../components/ui/SheetForm';
import { useToast } from '../../components/ui/toast/ToastContext';
import { addDays, diffDays } from '../../lib/dates';
import { formatHours } from '../../lib/format';
import { hoursText, MAX_MINUTES, previewText, type Started } from '../../lib/stages';
import { Tip } from './Tip';

interface ExtendSheetProps {
  plan: PlanSummary;
  stage: Started;
  today: string;
  onClose: () => void;
}

/** 延长：只问延到哪天、还想学多少，每天多少由程序算 */
export function ExtendSheet(props: ExtendSheetProps) {
  const { stage, onClose } = props;
  return (
    <Sheet open onClose={onClose} title={`延长「${stage.name}」`} width={520}>
      <ExtendForm {...props} />
    </Sheet>
  );
}

function ExtendForm({ plan, stage, today, onClose }: ExtendSheetProps) {
  const { studiedSeconds } = stage;
  const first = stage.firstEstimateMinutes ?? stage.estimateMinutes;
  // 没到期时从期限往后延，到期了从今天算起
  const [due, setDue] = useState(() =>
    addDays(stage.dueDate && stage.dueDate > today ? stage.dueDate : today, 29),
  );
  // 先按最初每天的量填，凑成 5 小时的整倍数
  const [more, setMore] = useState(() => {
    const days = stage.dueDate ? diffDays(stage.start.date, stage.dueDate) + 1 : 30;
    const daily = (first ?? 30 * 60) / days;
    return Math.max(1, Math.round((daily * (diffDays(today, due) + 1)) / 300) * 5) * 60;
  });
  const input = { ...stage, dueDate: due, extendMinutes: more };
  const preview = useStagePreview(plan.id, stage.id, input);
  const save = useSaveStage();
  const toast = useToast();

  const submit = () =>
    save.mutate(
      { planId: plan.id, id: stage.id, input },
      {
        onSuccess: () => {
          toast.show('已延长，每天又有目标了', 'success');
          onClose();
        },
        onError: toast.error,
      },
    );

  return (
    <SheetForm
      note={
        preview.data && previewText(preview.data, { estimateMinutes: more, dueDate: due }, today)
      }
      error={preview.error?.message}
      submitLabel="延长"
      disabled={more <= 0 || save.isPending}
      onSubmit={submit}
      onCancel={onClose}
    >
      <div className={forms.row}>
        <Field label="延到哪天" as="div">
          <DatePicker
            ariaLabel="延到哪天"
            value={due}
            today={today}
            min={today}
            onChange={setDue}
          />
        </Field>
        <Field label="还想学多少" as="div">
          <DurationInput
            ariaLabel="还想学多少"
            minutes={more}
            max={MAX_MINUTES}
            onChange={setMore}
          />
        </Field>
      </div>
      <Tip>
        已经学了 {hoursText(studiedSeconds)}，延长后一共 {formatHours(studiedSeconds / 60 + more)}{' '}
        小时。
        {first && `最初预估的 ${formatHours(first)} 小时会留着，做完时拿来对比。`}
      </Tip>
    </SheetForm>
  );
}
