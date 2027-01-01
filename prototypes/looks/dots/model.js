// 把 store 的数据换算成点。一个点 = 15 分钟，全软件只有这一种点。
import { addDays, diffDays, fmt, range, store, TODAY, weekdayOf } from '../store.js';

export const QUARTER = 15;
const SEC = QUARTER * 60;

export const mondayOf = (date) => addDays(date, -weekdayOf(date));

/** 秒数能铺成几个点：返回每个点填了多少（最后一个可能不满） */
export function fills(seconds) {
  const n = Math.ceil(seconds / SEC - 0.02);
  return Array.from({ length: Math.max(0, n) }, (_, i) => Math.min(1, seconds / SEC - i));
}
/** 目标分钟数要几个点 */
export const need = (minutes) => Math.ceil(minutes / QUARTER - 0.02);

/** 某天某计划学的第 a 到 b 分钟，落在钟表上的哪几段 */
export function clockOf(planId, date, a, b) {
  const parts = [];
  let done = 0;
  for (const s of store.day(date).sessions) {
    if (s.planId !== planId) continue;
    const [from, to] = [Math.max(a, done), Math.min(b, done + s.to - s.from)];
    if (to - from > 0.3) parts.push([s.from + from - done, s.from + to - done]);
    done += s.to - s.from;
  }
  return parts;
}

/** 把一段日子的学习量按 15 分钟连续数过去：每个点是哪天的第几个，最后一个填了多少 */
export function sequence(days) {
  const list = [];
  let total = 0;
  for (const day of days) {
    const next = total + day.studied;
    while (list.length * SEC < next - 1) {
      const inside = list.length * SEC - total;
      list.push({ date: day.date, i: Math.max(0, Math.floor((inside + 2) / SEC)), f: 1 });
    }
    total = next;
  }
  if (list.length) list.at(-1).f = total / SEC - list.length + 1;
  return list;
}

/** 照最近 14 天的平均速度，还要多久 */
export function forecast(plan) {
  const pace = plan.average / 60; // 平均每天几分钟
  let left = 0;
  const stages = plan.stages.map((stage) => {
    if (stage.state === 'done') return { id: stage.id, end: stage.end, left: 0 };
    const own = Math.max(0, stage.estimate - stage.studied / 60);
    left += own;
    return { id: stage.id, left: own, end: pace ? addDays(TODAY, Math.ceil(left / pace)) : null };
  });
  const end = pace ? addDays(TODAY, Math.ceil(left / pace)) : null;
  return { pace, left, end, stages, late: end ? diffDays(plan.due, end) : 0 };
}

/** 照现在的速度 4月15日做完，比期限早 45 天 */
export function forecastText(end, due) {
  if (!end) return '最近没学，算不出哪天做完';
  const gap = due ? diffDays(due, end) : 0;
  const tail = !due || !gap ? '' : gap > 0 ? `，比期限晚 ${gap} 天` : `，比期限早 ${-gap} 天`;
  return `照现在的速度 ${fmt.date(end)}做完${tail}`;
}

/**
 * 还要学的点排到以后的日子里：今天先排满目标，之后每个学习日按现在的速度排。
 * 返回 [{ date, stageId, n }]，n 是这天排几个点
 */
export function ahead(plan) {
  const { pace } = forecast(plan);
  if (!pace) return [];
  const perDay = (pace * 7) / plan.weekdays.length;
  const today = store.day(TODAY).entries.find((e) => e.planId === plan.id);
  const out = [];
  let date = TODAY;
  let room = Math.max(0, need(today.target) - Math.ceil(today.studied / SEC));
  let owed = 0;
  for (const stage of plan.stages) {
    if (stage.state === 'done') continue;
    let left = Math.max(
      0,
      stage.state === 'current'
        ? Math.ceil(stage.estimate / QUARTER) - Math.ceil(stage.studied / SEC)
        : Math.ceil(stage.estimate / QUARTER),
    );
    // 还没到开始那天的阶段，今天排不进去
    if (date === TODAY && !(stage.start <= TODAY)) room = 0;
    while (left > 0 && out.length < 1500) {
      if (room <= 0) {
        do date = addDays(date, 1);
        while (!plan.weekdays.includes(weekdayOf(date)));
        owed += perDay / QUARTER;
        room = Math.floor(owed);
        owed -= room;
        continue;
      }
      const n = Math.min(left, room);
      out.push({ date, stageId: stage.id, n });
      left -= n;
      room -= n;
    }
    room = 0; // 下一个阶段从新的一天开始
  }
  return out;
}

/** 悬停在一个点上时说什么：[第一行, 第二行] */
export function describe(m) {
  const plan = m.planId ? store.plans().find((p) => p.id === m.planId) : null;
  const who = store.mode === 'multi' && plan ? plan.name : '';
  const day = m.date ? `${fmt.date(m.date)} ${fmt.weekdayShort(m.date)}` : '';
  const span = ([a, b]) => `${fmt.time(a)}–${fmt.time(b)}`;
  if (m.kind === 'studied') {
    const entry = store.day(m.date).entries.find((e) => e.planId === m.planId);
    const from = m.i * QUARTER;
    const parts = clockOf(m.planId, m.date, from, Math.min(from + QUARTER, entry.studied / 60));
    const when = parts.length ? parts.map(span).join('、') : '手动修正';
    return [`${day}　${when}`, [who, `这天学了 ${fmt.seconds(entry.studied)}`]];
  }
  if (m.kind === 'missed') {
    const entry = store.day(m.date).entries.find((e) => e.planId === m.planId);
    return [day, [who, `少学 ${fmt.seconds(entry.target * 60 - entry.studied)}`]];
  }
  if (m.kind === 'today') return ['今天还要学的', [who, `还剩 ${fmt.minutes(m.left)}`]];
  if (m.kind === 'target') return [day, [who, `要学 ${fmt.minutes(m.minutes)}`]];
  if (m.kind === 'move') return [day, [who, `调入 ${fmt.minutes(m.minutes)}`]];
  if (m.kind === 'ahead') return [`预计 ${day}`, [who, m.stage]];
  if (m.kind === 'late') return [`预计 ${day}`, [who, '过了期限']];
  if (m.kind === 'spare') return [day, [who, '期限前空出来的']];
  if (m.kind === 'slot') {
    const s = m.session;
    if (!s) return [`${m.row ?? ''}${fmt.time(m.at)}–${fmt.time(m.at + QUARTER)}`, []];
    return [
      `${m.row ?? ''}${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}`,
      [who, fmt.minutes(s.to - s.from), s.note, s.source === 'manual' ? '补录' : ''],
    ];
  }
  return [m.text ?? day, []];
}

/** 时刻带从几点画起：平时 7 点，有更早的记录就提前 */
export const firstHour = (dates) =>
  Math.floor(
    Math.min(7 * 60, ...dates.flatMap((d) => store.day(d).sessions.map((s) => s.from))) / 60,
  );

/** 一刻钟的格子里学了多少（0–1）、属于哪条记录 */
export function slots(sessions, hour) {
  return Array.from({ length: (24 - hour) * 4 }, (_, i) => {
    const at = hour * 60 + i * QUARTER;
    let fill = 0;
    let session = null;
    for (const s of sessions) {
      const part = Math.min(s.to, at + QUARTER) - Math.max(s.from, at);
      // 刚开始的那一刻还没有长度，也算在走
      if (part <= 0 && !(s.open && s.to >= at && s.to < at + QUARTER)) continue;
      fill += Math.max(0, part) / QUARTER;
      session = s.open || !session ? s : session;
    }
    return { at, fill: Math.min(1, fill), session };
  });
}

export const recentDays = (date, n) => range(addDays(date, 1 - n), date);
