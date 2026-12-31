import { useState } from 'react';
import { useClock, useCreatePlan, usePlanPreview, useUpdatePlan } from '../../api/hooks';
import type { PlanColor, PlanInput, PlanSummary, StageInput } from '../../api/types';
import { DatePicker } from '../../components/ui/DatePicker';
import { Field } from '../../components/ui/Field';
import forms from '../../components/ui/forms.module.css';
import { Sheet } from '../../components/ui/Sheet';
import { SheetForm } from '../../components/ui/SheetForm';
import { useToast } from '../../components/ui/toast/ToastContext';
import { addDays, WEEKDAY_SHORT } from '../../lib/dates';
import { PLAN_COLORS, planColorVar } from '../../lib/planColors';
import { currentOf, onlyStageOf, previewText } from '../../lib/stages';
import { ALL_WEEKDAYS, hasWeekday, toggleWeekday } from '../../lib/weekdays';
import { ScopeFields } from '../stages/ScopeFields';
import styles from './PlanSheet.module.css';

interface PlanSheetProps {
  open: boolean;
  onClose: () => void;
  /** 传入则为编辑，否则为新建 */
  plan?: PlanSummary | null;
}

function initialInput(plan: PlanSummary | null | undefined, today: string): PlanInput {
  if (!plan) {
    const due = addDays(today, 29);
    return {
      name: '',
      goal: '',
      color: 'blue',
      totalMinutes: null,
      endDate: null,
      studyWeekdays: ALL_WEEKDAYS,
      stage: {
        name: '',
        goal: '',
        estimateMinutes: 100 * 60,
        dueDate: due,
        start: { date: today, at: null },
      },
    };
  }
  const { name, goal, color, totalMinutes, endDate, studyWeekdays } = plan;
  const stage = onlyStageOf(plan);
  return { name, goal, color, totalMinutes, endDate, studyWeekdays, ...(stage && { stage }) };
}

/**
 * 新建 / 编辑计划。没分过阶段的，总时长、期限、目标说明都是那一个阶段的，每日目标由它们决定；
 * 分了阶段以后改的是计划自己的，只用来看长期进度
 */
export function PlanSheet({ open, onClose, plan }: PlanSheetProps) {
  const { data: clock } = useClock();
  const staged = plan && !onlyStageOf(plan);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={plan ? '编辑计划' : '新建计划'}
      description={
        staged
          ? '总时长和期限只用来看长期进度，可以不设。每天学多少由进行中的阶段决定。'
          : '设定总时长和期限，Learnis 会把时长均分到期限内的每个学习日。'
      }
      width={560}
    >
      {open && clock && <PlanForm plan={plan} today={clock.today} onDone={onClose} />}
    </Sheet>
  );
}

function PlanForm({
  plan,
  today,
  onDone,
}: {
  plan?: PlanSummary | null;
  today: string;
  onDone: () => void;
}) {
  const [input, setInput] = useState<PlanInput>(() => initialInput(plan, today));
  const createPlan = useCreatePlan();
  const updatePlan = useUpdatePlan();
  const preview = usePlanPreview(plan?.id ?? null, input);
  const toast = useToast();

  const { stage } = input;
  const update = (change: Partial<PlanInput>) => setInput((now) => ({ ...now, ...change }));
  const updateStage = (change: Partial<StageInput>) =>
    setInput((now) => ({ ...now, ...(now.stage && { stage: { ...now.stage, ...change } }) }));

  const submit = () => {
    const options = {
      onSuccess: () => {
        toast.show(plan ? '计划已更新' : '计划已创建', 'success');
        onDone();
      },
      onError: (error: unknown) => toast.error(error),
    };
    if (plan) updatePlan.mutate({ id: plan.id, input }, options);
    else createPlan.mutate(input, options);
  };

  const scope = stage ?? (plan && currentOf(plan.stages));
  return (
    <SheetForm
      note={preview.data && scope ? previewText(preview.data, scope, today) : ''}
      error={preview.error?.message}
      submitLabel={plan ? '保存' : '创建计划'}
      disabled={input.name.trim() === '' || createPlan.isPending || updatePlan.isPending}
      onSubmit={submit}
      onCancel={onDone}
    >
      <Field label="计划名称">
        <input
          className={forms.input}
          value={input.name}
          maxLength={40}
          placeholder="例如：After Effects"
          autoFocus
          onChange={(event) => update({ name: event.target.value })}
        />
      </Field>

      <Field label="目标说明" hint="想达到什么水平，可选">
        <textarea
          className={forms.textarea}
          value={stage ? stage.goal : input.goal}
          maxLength={500}
          placeholder="例如：能独立完成商业级片头动画"
          onChange={({ target: { value: goal } }) => {
            if (stage) updateStage({ goal });
            else update({ goal });
          }}
        />
      </Field>

      {stage?.start && (
        <Field label="开始日期" as="div">
          <DatePicker
            ariaLabel="开始日期"
            value={stage.start.date}
            today={today}
            onChange={(date) => updateStage({ start: { date, at: null } })}
          />
        </Field>
      )}

      <ScopeFields
        minutesLabel="总时长"
        minutesOff="不设，一直累计"
        dueLabel="期限"
        dueOff={stage ? '不设，就没有每日目标' : '不设'}
        minutes={stage ? stage.estimateMinutes : input.totalMinutes}
        due={stage ? stage.dueDate : input.endDate}
        usualMinutes={(stage ? 100 : 1000) * 60}
        usualDue={addDays(today, stage ? 29 : 364)}
        today={today}
        minDue={stage?.start?.date ?? plan?.startDate ?? today}
        onMinutes={(minutes) => {
          if (stage) updateStage({ estimateMinutes: minutes });
          else update({ totalMinutes: minutes });
        }}
        onDue={(due) => {
          if (stage) updateStage({ dueDate: due });
          else update({ endDate: due });
        }}
      />

      <Field label="学习日" as="div" hint="不勾选的日子不分配时长">
        <div className={styles.weekdays} role="group" aria-label="学习日">
          {WEEKDAY_SHORT.map((label, index) => {
            const checked = hasWeekday(input.studyWeekdays, index);
            return (
              <button
                key={label}
                type="button"
                aria-pressed={checked}
                className={checked ? `${styles.weekday} ${styles.weekdayOn}` : styles.weekday}
                onClick={() => {
                  const next = toggleWeekday(input.studyWeekdays, index);
                  if (next !== 0) update({ studyWeekdays: next });
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </Field>

      <Field label="颜色" as="div">
        <div className={styles.colors} role="radiogroup" aria-label="颜色">
          {PLAN_COLORS.map((color) => (
            <button
              key={color.value}
              type="button"
              role="radio"
              aria-checked={input.color === color.value}
              aria-label={color.label}
              className={styles.swatch}
              style={{ background: planColorVar(color.value) }}
              onClick={() => update({ color: color.value as PlanColor })}
            />
          ))}
        </div>
      </Field>

      {plan && (
        <p className={styles.note}>
          {stage
            ? '修改总时长、日期或学习日后，今天及以后的每日目标会重新均分；已做的调整保持不变。'
            : '修改学习日后，今天及以后的每日目标会重新均分；已做的调整保持不变。'}
        </p>
      )}
    </SheetForm>
  );
}
