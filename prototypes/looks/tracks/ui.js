// 界面自己的状态：看哪一天、选中什么、正在拖什么；以及对学习记录的修改和撤销
import { useSyncExternalStore } from 'react';
import { TODAY, addDays, diffDays, store } from '../store.js';

export const single = store.mode === 'single';
/** 时间轴的零点：最早开始的计划那天 */
export const BASE = store
  .plans()
  .map((p) => p.start)
  .sort()[0];
export const END = store
  .plans()
  .map((p) => p.due)
  .sort()
  .at(-1);
export const DAY = 1440;
export const dayNo = (date) => diffDays(BASE, date);
export const dateOf = (n) => addDays(BASE, n);

export const ui = {
  level: 'day', // day 今天 / month 月历 / plan 计划：时间轴停在哪一档
  zoom: 0.22, // 缩放尺上的位置，0–1
  date: TODAY,
  month: TODAY.slice(0, 7),
  sel: { type: 'day' }, // day / session / plan / stage / form
  draft: null, // 正在拖的片段 { id?, date, planId, from, to }
  order: [], // 多计划：今天先学哪个
  lost: false, // 单计划：今天那一行滚到看不见的地方了
  countdown: true, // 计时器显示剩余还是已学
  said: null, // 时间轴上方的一句话 { text, undo }
};

let version = 0;
let ticks = 0;
const subs = new Set();
const bump = () => {
  version += 1;
  for (const fn of subs) fn();
};
export const subscribe = (fn) => {
  subs.add(fn);
  return () => subs.delete(fn);
};
export function set(patch) {
  Object.assign(ui, patch);
  bump();
}
store.on((reason) => {
  ticks += 1;
  if (reason === 'data') bump();
});
/** 数据或界面状态变了就重画 */
export const useUI = () => useSyncExternalStore(subscribe, () => version);
/** 每秒重画一次，只给显示读数的小组件用 */
export const useTick = () =>
  useSyncExternalStore(
    (fn) => store.on(fn),
    () => ticks,
  );

// ---------- 今天的先后（多计划） ----------
/** 今天还没学完的计划，按用户排的先后；正在学的总在最前 */
export function queue() {
  const { entries } = store.day(TODAY);
  const running = store.timer().running ? store.timer().planId : store.timer().otherRunning?.id;
  const rank = (id) => {
    const i = ui.order.indexOf(id);
    return id === running ? -1 : i < 0 ? 99 : i;
  };
  return entries.filter((e) => e.left > 30).sort((a, b) => rank(a.planId) - rank(b.planId));
}
ui.order = [
  store.timer().planId,
  ...store
    .plans()
    .map((p) => p.id)
    .filter((id) => id !== store.timer().planId),
];
export function start(planId) {
  ui.order = [planId, ...ui.order.filter((id) => id !== planId)];
  store.start(planId);
}
export function toggle(planId = store.timer().planId) {
  const t = store.timer();
  if (t.running && t.planId === planId) store.pause();
  else start(planId);
}

// ---------- 学习记录：改起止、补录、删除，都能撤销 ----------
const origins = new Map(); // 改过起止的记录会换 id，这里记住它原来是计时还是补录
export const sourceOf = (s) => origins.get(s.id) ?? s.source;

/** 这一天里还能放片段的空当：同一时间只能学一件事，也不能放到以后 */
export function gaps(date, exceptId) {
  const limit = date === TODAY ? store.now().minute : date < TODAY ? DAY : 0;
  const out = [];
  let free = 0;
  for (const s of store.day(date).sessions) {
    if (s.id === exceptId) continue;
    if (s.from - free > 1) out.push([free, s.from]);
    free = Math.max(free, s.to);
  }
  if (limit - free > 1) out.push([free, limit]);
  return out;
}

const history = [];
export function say(text, undo) {
  if (undo) history.push(undo);
  set({ said: { text, undo: !!undo, at: performance.now() } });
}
export function undo() {
  const fn = history.pop();
  if (!fn) return;
  fn();
  set({ said: null, sel: { type: 'day' } });
}

/** 放进一段记录，返回它的 id */
function put({ date, planId, from, to, note }, source) {
  store.addSession(date, planId, Math.round(from), Math.round(to), note ?? '');
  const id = Math.max(
    ...store
      .day(date)
      .sessions.map((s) => s.id)
      .filter(Number.isFinite),
  );
  origins.set(id, source);
  return id;
}
const brief = (s) => ({ ...s, plan: undefined });

export function addManual(date, planId, from, to) {
  const id = put({ date, planId, from, to }, 'manual');
  ui.sel = { type: 'session', id, date };
  say('已补录', () => store.removeSession(id));
}
/** store 没有改起止的接口：删掉旧的，按新的起止再放一段 */
export function editSession(s, patch) {
  const old = brief(s);
  const source = sourceOf(s);
  store.removeSession(s.id);
  const id = put({ ...old, ...patch }, source);
  ui.sel = { type: 'session', id, date: patch.date ?? s.date };
  say('记录已修改', () => {
    store.removeSession(id);
    put(old, source);
  });
}
export function removeSession(s) {
  const old = brief(s);
  const source = sourceOf(s);
  store.removeSession(s.id);
  ui.sel = { type: 'day' };
  say('记录已删除', () => put(old, source));
}
export const findSession = (sel) => store.day(sel.date).sessions.find((s) => s.id === sel.id);

/** 「今天」这一档看几点到几点：按最近 14 天的作息和今天要排的，前后各留一小时，至少 14 小时 */
export function dayView() {
  const now = store.now().minute;
  const { entries } = store.day(TODAY);
  const spans = [[now, now + entries.reduce((sum, e) => sum + e.left, 0) / 60]];
  for (let i = -13; i <= 0; i += 1)
    for (const s of store.day(addDays(TODAY, i)).sessions) spans.push([s.from, s.to]);
  const from = Math.floor(Math.min(...spans.map(([a]) => a)) / 60) - 1;
  const to = Math.max(Math.ceil(Math.max(...spans.map(([, b]) => b)) / 60) + 1, from + 14);
  const end = Math.min(24, to);
  return [Math.max(0, Math.min(from, end - 14)) * 60, end * 60];
}

/** 照最近 14 天的速度，还要几天做完 minutes 分钟 */
export const daysNeeded = (plan, minutes) =>
  plan.average > 0 ? Math.max(0, Math.ceil((minutes * 60) / plan.average)) : null;

// ---------- 摆弄片段：吸附、不重叠 ----------
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** 吸到旁边片段的边上，否则吸到 5 分钟；放得很大时按 1 分钟 */
export function snap(minute, edges, pxPerMinute) {
  const near = edges.find((e) => Math.abs(e - minute) * pxPerMinute < 7);
  if (near !== undefined) return near;
  const step = pxPerMinute > 5 ? 1 : 5;
  return Math.round(minute / step) * step;
}
/** 拖边：不越过旁边的片段，最短 1 分钟 */
export function trim(s, side, minute) {
  const [lo, hi] = gaps(s.date, s.id).find(([a, b]) => s.from >= a - 1 && s.from < b) ?? [
    s.from,
    s.to,
  ];
  return side === 'from'
    ? { from: clamp(minute, lo, s.to - 1), to: s.to }
    : { from: s.from, to: clamp(minute, s.from + 1, hi) };
}
/** 整段挪动：放进离得最近、放得下的空当；哪里都放不下就返回 null */
export function fit(s, date, from) {
  const length = s.to - s.from;
  const spots = gaps(date, s.id)
    .filter(([a, b]) => b - a >= length - 0.01)
    .map(([a, b]) => clamp(from, a, b - length))
    .sort((a, b) => Math.abs(a - from) - Math.abs(b - from));
  return spots.length ? { from: spots[0], to: spots[0] + length } : null;
}
/** 在某天的 minute 附近补录 30 分钟；空当不够就填满空当 */
export function addNear(date, planId, minute) {
  const spots = gaps(date).filter(([a, b]) => b - a >= 5);
  if (!spots.length) return say('这天没有空当了');
  const spot = spots.find(([a, b]) => minute >= a && minute < b) ?? spots.at(-1);
  const length = Math.min(30, spot[1] - spot[0]);
  const from = clamp(snap(minute, spot, 1), spot[0], spot[1] - length);
  addManual(date, planId, from, from + length);
}

// ---------- 翻页：就是把时间轴拉远拉近 ----------
/** 到了这一档，属性区先看什么 */
export function selFor(level, planId = store.timer().planId) {
  if (level !== 'plan') return { type: 'day' };
  const stage = single && store.plan(planId).current;
  return stage ? { type: 'stage', id: stage.id } : { type: 'plan', id: planId };
}
export function go(level, patch = {}) {
  const date = patch.date ?? ui.date;
  set({
    level,
    date,
    month:
      level === 'month' && patch.month === undefined ? date.slice(0, 7) : (patch.month ?? ui.month),
    sel: selFor(level, patch.planId),
  });
  ui.engine.goto(level);
}
export function goDate(date) {
  if (date < BASE || date > END) return;
  const month = date.slice(0, 7);
  const turn = month !== ui.month;
  set({ date, month, sel: { type: 'day' } });
  if (ui.level === 'day') ui.engine.show(date);
  else if (turn) ui.engine.goto('month');
}
export function goMonth(step) {
  const [y, m] = ui.month.split('-').map(Number);
  const month = new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
  if (month < BASE.slice(0, 7) || month > END.slice(0, 7)) return;
  set({ month });
  if (ui.engine.showMonth) ui.engine.showMonth(true);
  else ui.engine.goto('month');
}
export const goStep = (step) =>
  ui.level === 'month' ? goMonth(step) : goDate(addDays(ui.date, step));

/** 右键菜单和悬停提示挂在这里 */
export const openMenu = (x, y, items) => set({ menu: { x, y, items } });
export const later = () => say('原型里没做');
