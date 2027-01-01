// 界面自己的状态：在哪一页、看哪一天、选中了什么、开着什么浮层。学习数据全在 ../store.js。
import { useEffect, useReducer, useSyncExternalStore } from 'react';
import { addDays, diffDays, fmt, store, TODAY } from '../store.js';

export const single = store.mode === 'single';

/** 计划的颜色，验过色盲区分和对比度；单计划时其余的线都用灰白，黄色只留给正在走的那根 */
export const COLORS = { 1: '#e6ec3f', 2: '#b08cf5', 3: '#3fbfae', 4: '#f2825c' };
export const PALE = '#d6d5ca';
export const colorOf = (planId) => (single ? PALE : COLORS[planId]);

let state = {
  page: 'today',
  date: TODAY,
  month: [2026, 12],
  selected: [], // 选中的节点
  folded: {}, // 收起来的节点
  elapsed: false, // 计时读数：false 剩余，true 已学
  panel: 264, // 右边属性栏的宽
  menu: null,
  form: null,
  toast: null,
  split: null, // 正在拆分的那条：{ id, items: { 日期: 分钟 } }
};
const listeners = new Set();
export const ui = {
  get: () => state,
  set(patch) {
    state = { ...state, ...patch };
    for (const fn of listeners) fn();
  },
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  go(page, more) {
    ui.set({ page, menu: null, form: null, split: null, selected: [], ...more });
  },
  open(date) {
    ui.go('today', { date });
  },
  shiftDay: (n) => ui.set({ date: addDays(state.date, n), selected: [], menu: null, split: null }),
  shiftMonth(n) {
    const at = state.month[0] * 12 + state.month[1] - 1 + n;
    ui.set({ month: [Math.floor(at / 12), (at % 12) + 1], selected: [], menu: null });
  },
  toast(text, undo) {
    clearTimeout(ui.timer);
    ui.set({ toast: { text, undo } });
    ui.timer = setTimeout(() => ui.set({ toast: null }), 5000);
  },
};
export const useUI = () => useSyncExternalStore(ui.on, ui.get);

/** 数据变了、或者过了一分钟才重画；每秒的变化由各个读数自己改 */
export function useData() {
  const [version, bump] = useReducer((n) => n + 1, 0);
  useEffect(() => {
    let minute = Math.floor(store.now().minute);
    return store.on((reason) => {
      const now = Math.floor(store.now().minute);
      if (reason === 'tick' && now === minute) return;
      minute = now;
      bump();
    });
  }, []);
  return version;
}

/** 每秒叫一次 fn，数据变了也叫；组件重画后用新的 fn */
export function useTick(fn) {
  useEffect(() => {
    fn();
    return store.on(fn);
  });
}

/** 一年以内的日子不写年份，节点里地方小 */
export const near = (date) =>
  Math.abs(diffDays(TODAY, date)) < 330 ? fmt.date(date).replace(/^\d+年/, '') : fmt.date(date);

/** 照最近 14 天的速度，还剩 left 分钟要到哪天；晚于期限几天（早是负数） */
export function forecast(plan, left, due, from = TODAY) {
  const pace = plan.average / 60;
  if (!left || pace < 1) return null;
  const date = addDays(from, Math.ceil(left / pace));
  const late = due ? diffDays(due, date) : null;
  const gap = late > 0 ? `，晚 ${late} 天` : late < 0 ? `，早 ${-late} 天` : '';
  return {
    date,
    late,
    short: near(date) + gap,
    text: `${near(date)}做完${gap}`,
  };
}

/** 没学够的安排好，并给一个撤销 */
export function arrange(item, how) {
  store.arrange(item.id, how);
  const { adjustments } = store.day(item.date);
  const made = adjustments.at(-1);
  ui.set({ split: null, menu: null });
  const text =
    how === 'spread'
      ? `${item.minutes} 分钟均分到后面 5 个学习日`
      : how === 'nextDay'
        ? `${item.minutes} 分钟顺延到${fmt.dayName(made.items[0].date)}`
        : `${item.minutes} 分钟接到 ${how.map((i) => fmt.dayName(i.date)).join('、')}`;
  ui.toast(text, () => store.undoAdjustment(made.id));
}

/** 从明天起的 n 个学习日（单看这个计划） */
export function nextStudyDays(planId, n) {
  const out = [];
  for (let i = 1; out.length < n && i < 40; i += 1) {
    const date = addDays(TODAY, i);
    const entry = store.day(date).entries.find((e) => e.planId === planId);
    if (entry?.isStudyDay) out.push(date);
  }
  return out;
}
