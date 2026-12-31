import type { ReactNode } from 'react';
import forms from './forms.module.css';
import styles from './OptionalField.module.css';
import { Switch } from './Switch';

/** 可以不设的一项：标题右边一个开关，关掉时说明不设会怎样 */
export function OptionalField({
  label,
  off,
  on,
  onToggle,
  children,
}: {
  label: string;
  off: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <div className={styles.head}>
        <span className={forms.label}>{label}</span>
        <Switch label={`设置${label}`} checked={on} onChange={onToggle} />
      </div>
      {on ? children : <p className={styles.off}>{off}</p>}
    </div>
  );
}
