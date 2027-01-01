// 从数据里算出来、几页都要用的东西。
import { TODAY, addDays, diffDays, fmt, store } from '../store.js';
import { desk } from './ui.jsx';

/** 每个计划顶面刷的颜色，只在有几个计划要分清时用；单计划就是白的 */
const DAY = {
  1: '#3d6bf2',
  2: '#ee6c4d',
  3: '#eab23a',
  4: '#3aa389',
  live: '#2f5ff0',
  more: '#b9ccff',
  white: '#fdfdfb',
};
/** 灯下颜色会发黑，刷浅一些 */
const LAMP = {
  1: '#6d90ff',
  2: '#f59a80',
  3: '#f2cd78',
  4: '#7fcdb8',
  live: '#7c9bff',
  more: '#8b98c4',
  white: '#d2ced0',
};
/** id 是计划，或者 live（正在计时的那一块）、more（超出目标多学的）、white（单计划学过的） */
export const paint = (id) => (desk.light?.night ? LAMP : DAY)[id];

/** 照最近 14 天的平均速度，还剩 left 分钟哪天学完 */
export function finishOf(plan, left, due) {
  const daily = plan.average / 60;
  if (!left || daily < 1) return null;
  const date = addDays(TODAY, Math.ceil(left / daily));
  const late = due ? diffDays(due, date) : null;
  return {
    date,
    late,
    text: late === null ? '' : late > 0 ? `晚 ${late} 天` : late < 0 ? `早 ${-late} 天` : '正好',
  };
}

/** 一个计划今天的第几分钟学习是在几点完成的；还没学到的按一直不停推算 */
export function clockOf(planId, day) {
  const mine = day.sessions.filter((s) => s.planId === planId);
  return (amount) => {
    let sum = 0;
    for (const s of mine) {
      if (amount <= sum + s.to - s.from + 0.01) return s.from + amount - sum;
      sum += s.to - s.from;
    }
    return null;
  };
}

/** 某天的光停在几点：今天是现在，过去是那天最后学完的时候，将来是早上 */
export function momentOf(date) {
  if (date === TODAY) return store.now().minute;
  if (date > TODAY) return 9 * 60;
  return Math.max(...store.day(date).sessions.map((s) => s.to), 0) || 12 * 60;
}

/** 正在计时的是哪个计划，没有是 null；它不一定是选中的那个 */
export function runningId() {
  const t = store.timer();
  return t.running ? t.planId : (t.otherRunning?.id ?? null);
}

export const hours = (seconds) => fmt.hours(seconds / 60);
/** 秒 → 1:52，不到一分钟的舍去 */
export const hm = (seconds) => fmt.hm(seconds / 60 + 0.001);
/** 正在做的阶段叫什么；只有一个阶段、或者下一个阶段明天才开始时是空的 */
export const stageName = (plan) =>
  plan.staged && plan.current && plan.current.start <= TODAY ? plan.current.name : '';
/** 刚完成一个阶段，下一个还没开始时说一句 */
export const comingUp = (plan) =>
  plan.staged && plan.current && plan.current.start > TODAY
    ? `${plan.current.name}${fmt.dayName(plan.current.start)}开始`
    : '';
