import { DatePicker } from '../../components/ui/DatePicker';
import { DurationInput } from '../../components/ui/DurationInput';
import forms from '../../components/ui/forms.module.css';
import { OptionalField } from '../../components/ui/OptionalField';
import { MAX_MINUTES } from '../../lib/stages';

interface ScopeFieldsProps {
  /** 两项各叫什么、不设时会怎样 */
  minutesLabel: string;
  minutesOff: string;
  dueLabel: string;
  dueOff: string;
  minutes: number | null;
  due: string | null;
  /** 打开开关时先填上的值 */
  usualMinutes: number;
  usualDue: string;
  today: string;
  /** 最早能选到哪天 */
  minDue: string;
  onMinutes: (minutes: number | null) => void;
  onDue: (due: string | null) => void;
}

/** 多少时长、到哪天为止：计划和阶段都有这两项，都可以不设 */
export function ScopeFields(props: ScopeFieldsProps) {
  const { minutesLabel, dueLabel, minutes, due, onMinutes, onDue } = props;
  return (
    <div className={forms.row}>
      <OptionalField
        label={minutesLabel}
        off={props.minutesOff}
        on={minutes !== null}
        onToggle={(on) => onMinutes(on ? props.usualMinutes : null)}
      >
        <DurationInput
          ariaLabel={minutesLabel}
          minutes={minutes ?? 0}
          max={MAX_MINUTES}
          onChange={onMinutes}
        />
      </OptionalField>
      <OptionalField
        label={dueLabel}
        off={props.dueOff}
        on={due !== null}
        onToggle={(on) => onDue(on ? props.usualDue : null)}
      >
        <DatePicker
          ariaLabel={dueLabel}
          value={due}
          today={props.today}
          min={props.minDue}
          onChange={onDue}
        />
      </OptionalField>
    </div>
  );
}
