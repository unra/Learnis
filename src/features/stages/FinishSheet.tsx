import { useState } from 'react';
import { useFinishPreview, useFinishStage, useTimeline } from '../../api/hooks';
import type { Clock, PlanSummary, StageEdge } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { DatePicker } from '../../components/ui/DatePicker';
import { Field } from '../../components/ui/Field';
import forms from '../../components/ui/forms.module.css';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Sheet } from '../../components/ui/Sheet';
import { SheetForm } from '../../components/ui/SheetForm';
import { useToast } from '../../components/ui/toast/ToastContext';
import { formatShortDate, formatTimeOfDay } from '../../lib/dates';
import { formatHours, formatSeconds } from '../../lib/format';
import { hoursText, ratioText, type Started, upcomingOf } from '../../lib/stages';
import styles from './FinishSheet.module.css';
import { Tip } from './Tip';

interface FinishSheetProps {
  plan: PlanSummary;
  stage: Started;
  clock: Clock;
  onClose: () => void;
  onNext: () => void;
}

type Until = 'due' | 'now' | 'date';

/** 完成一个阶段：做到什么时候，看一眼结果，再选要不要接着开始下一个 */
export function FinishSheet(props: FinishSheetProps) {
  const { stage, onClose } = props;
  return (
    <Sheet open onClose={onClose} title={`完成「${stage.name}」`} width={520}>
      <FinishForm {...props} />
    </Sheet>
  );
}

function FinishForm({ plan, stage, clock, onClose, onNext }: FinishSheetProps) {
  const { today, timezone } = clock;
  const toast = useToast();
  const finish = useFinishStage();
  const expired = stage.dueDate !== null && stage.dueDate < today ? stage.dueDate : null;
  const [until, setUntil] = useState<Until>(expired ? 'due' : 'now');
  /** 「选一天」选的：at 是那天从哪条记录起不算，null 是整天都算 */
  const [picked, setPicked] = useState<StageEdge>({ date: expired ?? today, at: null });
  const end = { due: { date: expired ?? today, at: null }, now: null, date: picked }[until];

  const { data: result, error } = useFinishPreview(stage.id, end);
  const { data: timeline } = useTimeline(plan.id, null, until === 'date');
  const cuts = timeline?.days.find((day) => day.date === picked.date)?.cuts ?? [];

  const estimate = stage.firstEstimateMinutes ?? stage.estimateMinutes;
  const next = upcomingOf(plan.stages)[0];
  const submit = (goOn: boolean) =>
    finish.mutate(
      { id: stage.id, end },
      {
        onSuccess: () => {
          toast.show(`完成了「${stage.name}」`, 'success');
          if (goOn) onNext();
          else onClose();
        },
        onError: toast.error,
      },
    );

  return (
    <SheetForm
      error={error?.message}
      extra={
        !error && (
          <Button variant="plain" disabled={finish.isPending} onClick={() => submit(false)}>
            只标记完成
          </Button>
        )
      }
      submitLabel={next ? `完成，开始「${next.name}」` : '完成，开始下一个'}
      disabled={!result || finish.isPending}
      onSubmit={() => submit(true)}
      onCancel={onClose}
    >
      <Field label="做到什么时候" as="div">
        <SegmentedControl<Until>
          block
          ariaLabel="做到什么时候"
          value={until}
          onChange={setUntil}
          options={[
            ...(expired
              ? [{ value: 'due' as const, label: `${formatShortDate(expired)}（期限）` }]
              : []),
            { value: 'now', label: '到现在' },
            { value: 'date', label: '选一天' },
          ]}
        />
      </Field>
      {until === 'date' && (
        <div className={forms.row}>
          <DatePicker
            ariaLabel="做到哪天"
            value={picked.date}
            today={today}
            min={stage.start.date}
            max={today}
            onChange={(date) => setPicked({ date, at: null })}
          />
          <select
            className={forms.select}
            aria-label="那天算到什么时候"
            value={picked.at ?? ''}
            onChange={({ target: { value } }) =>
              setPicked({ ...picked, at: value ? Number(value) : null })
            }
          >
            <option value="">整天都算</option>
            {cuts.map((at) => (
              <option key={at} value={at}>
                算到 {formatTimeOfDay(at, timezone)} 之前
              </option>
            ))}
          </select>
        </div>
      )}

      {result && (
        <>
          <dl className={styles.result}>
            <div>
              <dt>实际用了</dt>
              <dd>{hoursText(result.studiedSeconds)}</dd>
            </div>
            <div>
              <dt>{stage.firstEstimateMinutes ? '最初预估' : '预估'}</dt>
              <dd>
                {estimate ? `${formatHours(estimate)} 小时` : '没设'}
                {estimate && <small>实际是它的 {ratioText(stage, result.studiedSeconds)}</small>}
              </dd>
            </div>
            <div>
              <dt>前后</dt>
              <dd>{result.days} 天</dd>
            </div>
          </dl>
          {result.afterSeconds >= 60 && (
            <Tip>在这之后又学了 {formatSeconds(result.afterSeconds)}，会算进下一个阶段。</Tip>
          )}
        </>
      )}
    </SheetForm>
  );
}
