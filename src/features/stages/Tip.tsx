import type { ReactNode } from 'react';
import styles from './Tip.module.css';

/** 面板里灰底的一段提示 */
export const Tip = ({ children }: { children: ReactNode }) => (
  <div className={styles.tip}>{children}</div>
);
