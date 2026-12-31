import type { ReactNode } from 'react';
import { Button } from './Button';
import styles from './SheetForm.module.css';

interface SheetFormProps {
  children: ReactNode;
  /** 底部左边的一句话，如保存后每天多少 */
  note?: string;
  /** 有错时换成它，标红 */
  error?: string;
  /** 底部左边放的次要按钮（代替那一句话） */
  extra?: ReactNode;
  submitLabel: string;
  disabled?: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}

/** 面板里的表单：上面是各项，取消、保存吸在面板底部 */
export function SheetForm({
  children,
  note = '',
  error,
  extra,
  submitLabel,
  disabled,
  onSubmit,
  onCancel,
}: SheetFormProps) {
  return (
    <form
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit();
      }}
    >
      {children}
      <div className={styles.footer}>
        {extra || <p className={error ? styles.error : styles.note}>{error ?? note}</p>}
        <div className={styles.actions}>
          <Button onClick={onCancel}>取消</Button>
          <Button type="submit" variant="primary" disabled={disabled}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
