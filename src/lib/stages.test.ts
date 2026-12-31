import { describe, expect, it } from 'vitest';
import type { StageSummary } from '../api/types';
import {
  currentOf,
  edgeText,
  expectedEnd,
  nextStart,
  previewText,
  ratioText,
  upcomingOf,
} from './stages';

const TODAY = '2026-12-22';
const stage = (more: Partial<StageSummary>): StageSummary => ({
  id: 1,
  planId: 1,
  name: '第 1 阶段',
  goal: '',
  estimateMinutes: 600,
  firstEstimateMinutes: null,
  dueDate: null,
  start: { date: '2026-12-01', at: null },
  end: null,
  studiedSeconds: 0,
  ...more,
});

describe('阶段', () => {
  it('进行中的是开始了、还没做完的那个', () => {
    const done = stage({ end: { date: '2026-12-10', at: null } });
    const current = stage({ id: 2 });
    const later = stage({ id: 3, start: null });
    expect(currentOf([done, current, later])).toBe(current);
    expect(currentOf([done, later])).toBeUndefined();
    expect(upcomingOf([done, current, later])).toEqual([later]);
  });

  it('下一个从上一个做完的时候接上', () => {
    expect(nextStart({ date: '2026-12-31', at: null })).toEqual({ date: '2027-01-01', at: null });
    expect(nextStart({ date: '2026-12-31', at: 5 })).toEqual({ date: '2026-12-31', at: 5 });
  });

  it('当天换阶段的带上时刻', () => {
    const at = Date.UTC(2026, 11, 20, 6);
    expect(edgeText({ date: '2026-12-20', at: null }, TODAY, 'UTC')).toBe('12月20日');
    expect(edgeText({ date: '2026-12-20', at }, TODAY, 'UTC')).toBe('12月20日 06:00');
  });

  it('实际和最初的预估比', () => {
    expect(ratioText(stage({ studiedSeconds: 54_000 }))).toBe('1.5 倍');
    expect(ratioText(stage({ studiedSeconds: 54_000, firstEstimateMinutes: 300 }))).toBe('3.0 倍');
    expect(ratioText(stage({ estimateMinutes: null }))).toBeNull();
  });

  it('按最近的速度推算哪天学完', () => {
    expect(expectedEnd(600, 0, 60, TODAY)).toBe('2026-12-31');
    // 已经学满的就是今天
    expect(expectedEnd(600, 40_000, 60, TODAY)).toBe(TODAY);
    expect(expectedEnd(600, 0, 0, TODAY)).toBeNull();
    expect(expectedEnd(null, 0, 60, TODAY)).toBeNull();
  });

  it('说清楚保存后每天多少，没有目标时为什么没有', () => {
    const days = (studyDayCount: number, minDailyMinutes: number, maxDailyMinutes: number) => ({
      studyDayCount,
      minDailyMinutes,
      maxDailyMinutes,
    });
    const input = { estimateMinutes: 600, dueDate: '2026-12-31' };
    expect(previewText(days(10, 60, 60), input, TODAY)).toBe('共 10 个学习日，每天 1 小时');
    expect(previewText(days(9, 66, 67), input, TODAY)).toContain('~');
    expect(previewText(days(0, 0, 0), input, TODAY)).toContain('学满');
    expect(previewText(days(0, 0, 0), { ...input, dueDate: '2026-12-01' }, TODAY)).toContain(
      '过了',
    );
    expect(previewText(days(0, 0, 0), { ...input, dueDate: null }, TODAY)).toBe('');
  });
});
