// 把计划换算成一本书：有多少页、每页写了多少、每一天的「正文」。只读 store，不存东西。
import { addDays, diffDays, fmt, range, store, TODAY, weekdayOf } from '../store.js';

/** 每本书的颜色。cover 封面和染过的书口，deep 学超了的那几页，mark 纸上的底色，accent 纸上的字，on 封面上的字 */
export const LOOK = {
  1: { cover: '#ffd21f', deep: '#f0b400', mark: '#ffe57a', accent: '#17212f', on: '#17212f' },
  2: { cover: '#3f56d8', deep: '#2c3fb4', mark: '#d3daff', accent: '#2c3fb4', on: '#ffffff' },
  3: { cover: '#116753', deep: '#0a4a3b', mark: '#c5e5da', accent: '#0d5a48', on: '#ffffff' },
  4: { cover: '#f59fae', deep: '#e27b8e', mark: '#ffdbe1', accent: '#9c2f49', on: '#17212f' },
  5: { cover: '#b7a2ea', deep: '#9c84db', mark: '#e5dcfb', accent: '#5b3fa8', on: '#17212f' },
};
export const lookVars = (id) =>
  Object.fromEntries(Object.entries(LOOK[id]).map(([name, value]) => [`--${name}`, value]));

const DIGITS = '〇一二三四五六七八九';
/** 1–99 的中文数字 */
export const cn = (n) => {
  const tens = Math.floor(n / 10);
  return `${tens > 1 ? DIGITS[tens] : ''}${tens ? '十' : ''}${n % 10 ? DIGITS[n % 10] : ''}`;
};
/** 十二月二十二日 */
export const cnDate = (date) => `${cn(Number(date.slice(5, 7)))}月${cn(Number(date.slice(8)))}日`;
export const dayOfMonth = (date) => Number(date.slice(8));
/** 不出一年的日子不写年份，免得每处都挤着「2027年」 */
export const near = (date) =>
  Math.abs(diffDays(TODAY, date)) < 330
    ? `${Number(date.slice(5, 7))}月${dayOfMonth(date)}日`
    : fmt.date(date);
export const mondayOf = (date) => addDays(date, -weekdayOf(date));

// ---------- 书页：一个学习日一页，休息日学了也算一页 ----------
let cache = new Map();
store.on((reason) => reason === 'data' && (cache = new Map()));
const cached = (key, make) => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
};

/** 还没开始的阶段没有日期，按上一个阶段的期限往后接 */
export function stageStart(plan, index) {
  const stage = plan.stages[index];
  if (stage.start) return stage.start;
  const before = plan.stages[index - 1];
  return before?.due ? addDays(before.end ?? before.due, 1) : null;
}

/** 这本书的所有页，按日期排：{ date, studied 秒, target 分钟, ratio, stage 第几个阶段 } */
export const pagesOf = (planId) =>
  cached(`${planId}@${Math.floor(store.now().minute)}`, () => {
    const plan = store.plan(planId);
    const known = new Map(plan.days.map((d) => [d.date, d]));
    const starts = plan.stages.map((_, i) => stageStart(plan, i));
    return range(plan.start, plan.due)
      .map((date) => {
        const day = known.get(date);
        const target = day?.target ?? (plan.weekdays.includes(weekdayOf(date)) ? plan.daily : 0);
        const studied = day?.studied ?? 0;
        return {
          date,
          target,
          studied,
          ratio: studied / 60 / (target || plan.daily),
          stage: starts.findLastIndex((s) => s && s <= date),
        };
      })
      .filter((p) => plan.weekdays.includes(weekdayOf(p.date)) || p.studied || p.target);
  });

/** 某一天是第几页（从 0 数）；休息日没有页，own 是 false，index 是它前面有几页 */
export function placeOf(planId, date) {
  const pages = pagesOf(planId);
  const at = pages.findIndex((p) => p.date >= date);
  const index = at < 0 ? pages.length : at;
  return { index, own: pages[index]?.date === date, total: pages.length };
}

/** 照最近 14 天的速度，剩下的 minutes 分钟哪天学完 */
export function finishDate(plan, minutes) {
  const perDay = plan.average / 60;
  if (minutes <= 0) return TODAY;
  return perDay > 1 ? addDays(TODAY, Math.ceil(minutes / perDay)) : null;
}
/** 比期限早 / 晚几天 */
export function against(due, date) {
  if (!due || !date) return '';
  const days = diffDays(date, due);
  return days === 0 ? '正好赶上期限' : days > 0 ? `比期限早 ${days} 天` : `比期限晚 ${-days} 天`;
}

// ---------- 正文：学过的每一分钟是一个字 ----------
export const PER_LINE = 15; // 一行一刻钟

/** 某天某个计划的正文。words 每项是一分钟；rest 是离目标还差几个字；partial 是正在写的那个字写了多少 */
export function wordsOf(day, planId) {
  const entry = day.entries.find((e) => e.planId === planId);
  const words = [];
  let total = 0;
  const sessions = day.sessions.filter((s) => s.planId === planId);
  for (const s of sessions) {
    const before = Math.floor(total + 1e-6);
    total += s.to - s.from;
    for (let j = 0; j < Math.floor(total + 1e-6) - before; j++) {
      const minute = Math.floor(s.from + j) % 60;
      words.push({
        text: String(minute).padStart(2, '0'),
        kind: j === 0 ? 'first' : minute === 0 ? 'oclock' : '',
        session: s.id,
      });
    }
  }
  const written = words.length;
  // 手动修正：加的写成「＋」，减的从末尾划掉
  const minutes = (entry?.studied ?? 0) / 60;
  const change = Math.floor(minutes + 1e-6) - written;
  for (let i = 0; i < change; i++) words.push({ text: '+', kind: 'added' });
  for (let i = 0; i < -change; i++) words[written - 1 - i].cut = true;
  const target = entry?.target ?? 0;
  let count = 0;
  for (const w of words) if (!w.cut) w.extra = ++count > target;
  const partial = minutes - Math.floor(minutes + 1e-6);
  const next = sessions.at(-1);
  return {
    words,
    sessions,
    partial: partial > 0.004 ? partial : 0,
    nextText: next ? String(Math.floor(next.to) % 60).padStart(2, '0') : '',
    rest: Math.max(0, target - count),
    target,
  };
}

/** 学习时长，短写：2:15 */
export const hm = (seconds) => fmt.hm(Math.floor(seconds / 60 + 0.001));
