// 各套界面皮肤原型共用的演示数据和操作。字段名、规则照正式软件，内容是编的。
// 单位：时长 studied 是秒，target / estimate 是分钟；一天里的时刻是「当天第几分钟」；日期是 YYYY-MM-DD。
// 地址带 ?plans=1 是单计划（一个计划分几个阶段），不带是多计划。

const query = new URLSearchParams(globalThis.location?.search ?? '');
export const mode = query.get('plans') === '1' ? 'single' : 'multi';
export const TODAY = '2026-12-22'; // 星期二

// ---------- 日期 ----------
const utc = (date) => new Date(`${date}T00:00Z`);
const key = (d) => d.toISOString().slice(0, 10);
export const addDays = (date, n) => key(new Date(utc(date).getTime() + n * 864e5));
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
/** 0 = 周一 … 6 = 周日 */
export const weekdayOf = (date) => (utc(date).getUTCDay() + 6) % 7;
export const range = (from, to) =>
  Array.from({ length: Math.max(0, diffDays(from, to) + 1) }, (_, i) => addDays(from, i));

// ---------- 说法（和正式软件一致） ----------
const pad = (n) => String(n).padStart(2, '0');
const WEEK = '一二三四五六日';
export const fmt = {
  /** 秒 → 37:45 或 1:37:45 */
  clock(seconds) {
    const s = Math.floor(Math.abs(seconds));
    const tail = `${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
    return s >= 3600 ? `${Math.floor(s / 3600)}:${tail}` : tail;
  },
  /** 秒 → 01:37:45，位数固定 */
  clockFull: (seconds) =>
    `${pad(Math.floor(Math.abs(seconds) / 3600))}:${pad(Math.floor(Math.abs(seconds) / 60) % 60)}:${pad(Math.floor(Math.abs(seconds)) % 60)}`,
  /** 分钟 → 1 小时 52 分钟 */
  minutes(value) {
    const m = Math.floor(value + 0.001);
    if (m < 60) return `${m} 分钟`;
    return m % 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分钟` : `${m / 60} 小时`;
  },
  seconds: (value) => fmt.minutes(value / 60),
  /** 分钟 → 小时数，最多一位小数：2.5 */
  hours: (minutes) => String(Math.round((minutes / 60) * 10) / 10),
  /** 分钟 → 1:52 */
  hm: (minutes) => `${Math.floor(minutes / 60)}:${pad(Math.floor(minutes % 60))}`,
  /** 当天第几分钟 → 15:31 */
  time: (minute) => `${pad(Math.floor(minute / 60))}:${pad(Math.floor(minute % 60))}`,
  percent: (ratio) => `${Math.round(ratio * 100)}%`,
  weekday: (date) => `星期${WEEK[weekdayOf(date)]}`,
  weekdayShort: (date) => `周${WEEK[weekdayOf(date)]}`,
  /** 12月22日；不在今年的带上年份 */
  date(date) {
    const [y, m, d] = date.split('-').map(Number);
    return `${date.slice(0, 4) === TODAY.slice(0, 4) ? '' : `${y}年`}${m}月${d}日`;
  },
  /** 今天 / 昨天 / 明天，更远的写日期 */
  dayName: (date) =>
    ({ 0: '今天', 1: '明天', [-1]: '昨天' })[diffDays(TODAY, date)] ?? fmt.date(date),
  /** 每天 / 周一至周五 / 周二、周四、周六 */
  weekdays(list) {
    if (list.length === 7) return '每天';
    const run = list.every((v, i) => !i || v === list[i - 1] + 1);
    if (run && list.length > 2) return `周${WEEK[list[0]]}至周${WEEK[list.at(-1)]}`;
    return list.map((v) => `周${WEEK[v]}`).join('、');
  },
};

// ---------- 计划 ----------
/** 正式软件里计划的默认颜色；原型可以换成自己的配色，但要和 id 一一对应 */
const ae = {
  id: 1,
  name: 'After Effects',
  goal: '能独立做完一支产品短片',
  color: '#007aff',
  start: '2026-09-01',
  due: '2027-05-30',
  weekdays: [0, 1, 2, 3, 4, 5],
  daily: 150,
  stages: [
    {
      id: 11,
      name: '片头动画',
      goal: '做出 5 秒的开场',
      estimate: 90,
      start: '2026-09-01',
      end: '2026-10-20',
      due: '2026-10-10',
    },
    {
      id: 12,
      name: '产品短片',
      goal: '30 秒，从分镜做到成片',
      estimate: 210,
      start: '2026-10-21',
      end: null,
      due: '2027-01-31',
    },
    {
      id: 13,
      name: '角色动画',
      goal: '让一个角色走起来',
      estimate: 160,
      start: null,
      end: null,
      due: null,
    },
  ].map((s) => ({ ...s, estimate: s.estimate * 60 })),
};
const only = (id, plan) => ({
  ...plan,
  id,
  stages: [
    {
      id: id * 10 + 1,
      name: '第 1 阶段',
      goal: '',
      estimate: plan.estimate * 60,
      start: plan.start,
      end: null,
      due: plan.due,
    },
  ],
});
const others = [
  only(2, {
    name: '英语听力',
    goal: '不看字幕听懂播客',
    color: '#af52de',
    start: '2026-10-08',
    due: '2027-03-31',
    weekdays: [0, 1, 2, 3, 4],
    daily: 90,
    estimate: 187,
  }),
  only(3, {
    name: '数据结构与算法',
    goal: '',
    color: '#34c759',
    start: '2026-11-03',
    due: '2027-01-30',
    weekdays: [1, 3, 5],
    daily: 45,
    estimate: 29,
  }),
  only(4, {
    name: '素描',
    goal: '把手画对',
    color: '#ff9500',
    start: '2026-10-03',
    due: '2027-06-27',
    weekdays: [5, 6],
    daily: 60,
    estimate: 78,
  }),
];
const plans = mode === 'single' ? [ae] : [ae, ...others];

// ---------- 过去每天学了多少：固定的伪随机，刷新不变 ----------
const random = (seed) => {
  let v = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b);
  v = Math.imul(v ^ (v >>> 13), 0xc2b2ae35);
  return ((v ^ (v >>> 16)) >>> 0) / 2 ** 32;
};
const seedOf = (plan, date, n = 0) => plan.id * 7919 + diffDays('2026-01-01', date) * 31 + n;
const baseTarget = (plan, date) =>
  date >= plan.start && date <= plan.due && plan.weekdays.includes(weekdayOf(date))
    ? plan.daily
    : 0;

// 最近几天写死，让「没学够」列表和月历对得上：在 SHORT 里的才没学够，其余都学满了
const SHORT =
  mode === 'single' ? { '2026-12-21|1': 110 } : { '2026-12-21|1': 110, '2026-12-18|2': 65 };
const MET = { '2026-12-17|1': 156, '2026-12-17|2': 124, '2026-12-20|4': 62 };
function pastMinutes(plan, date) {
  const fixed = SHORT[`${date}|${plan.id}`] ?? MET[`${date}|${plan.id}`];
  if (fixed !== undefined) return fixed;
  const target = baseTarget(plan, date);
  const [a, b] = [random(seedOf(plan, date)), random(seedOf(plan, date, 7))];
  if (!target) return date >= plan.start && a < 0.12 ? Math.round(20 + b * 50) : 0;
  if (a < 0.07) return 0;
  return Math.round(target * (a < 0.3 ? 0.55 + b * 0.4 : 1 + Math.max(0, b - 0.6) * 0.5));
}

const at = (h, m) => h * 60 + m;
const todayScript =
  mode === 'single'
    ? [
        { planId: 1, from: at(9, 5), to: at(9, 50) },
        { planId: 1, from: at(14, 24), to: at(17, 5) },
        { planId: 1, from: at(20, 10), to: at(20, 45) },
      ]
    : [
        { planId: 1, from: at(9, 5), to: at(9, 50) },
        { planId: 2, from: at(10, 20), to: at(11, 5), note: '第 12 课' },
        { planId: 1, from: at(14, 24), to: at(16, 9) },
        { planId: 3, from: at(16, 30), to: at(17, 15) },
        { planId: 2, from: at(19, 30), to: at(20, 25) },
      ];

/** 过去某天的学习记录：把那天的时长拆成一到三段，排在几个常见时间 */
function pastSessions(date) {
  const starts = [at(9, 0), at(14, 10), at(19, 20)];
  let slot = 0;
  let free = 0;
  return plans
    .flatMap((plan) => {
      const total = pastMinutes(plan, date);
      if (!total) return [];
      const parts =
        total > 100 ? [Math.round(total * 0.4), total - Math.round(total * 0.4)] : [total];
      return parts.map((length, n) => {
        const from = Math.max(
          free,
          starts[slot % 3] + Math.round(random(seedOf(plan, date, 20 + n)) * 40),
        );
        slot += 1;
        free = from + length + 12;
        return { planId: plan.id, from, to: from + length };
      });
    })
    .sort((a, b) => a.from - b.from);
}

// ---------- 会变的部分 ----------
let nextId = 1000;
const fresh = () => ({
  clock: at(15, 31) + 0.25, // 当天第几分钟，带小数
  running: true, // 今天的脚本里有正在进行的那段时，算不算在走
  selected: null, // 用户点选的计划；null 时跟着正在计时的
  sessions: todayScript.map((s) => ({ id: nextId++, date: TODAY, source: 'timer', ...s })),
  extra: [], // 补录到别的日子的
  removed: new Set(),
  corrections: [], // { id, planId, date, seconds } 在计时器上拖动记下的手动修正
  moved: {}, // 'date|planId' → 调入调出的分钟
  adjustments:
    mode === 'single'
      ? []
      : [
          {
            id: 901,
            planId: 2,
            from: '2026-12-16',
            mode: 'nextDay',
            items: [{ date: '2026-12-17', minutes: 30 }],
          },
        ],
  settled: new Set(['2026-12-16|2']),
  todos: [
    { id: 801, date: TODAY, planId: 1, title: '跟做关键帧缓动练习', done: true },
    {
      id: 802,
      date: TODAY,
      planId: mode === 'single' ? 1 : 2,
      title: mode === 'single' ? '整理镜头 3 的素材' : '整理第 12 课生词',
      done: false,
    },
    { id: 803, date: TODAY, planId: null, title: '买一块手写板', done: false },
    { id: 804, date: '2026-12-21', planId: 1, title: '看完表达式入门', done: true },
    { id: 805, date: '2026-12-23', planId: 1, title: '导出第一版给朋友看', done: false },
  ],
});
let state = fresh();
for (const { planId, from, items } of state.adjustments)
  for (const { date, minutes } of items) {
    state.moved[`${date}|${planId}`] = (state.moved[`${date}|${planId}`] ?? 0) + minutes;
    state.moved[`${from}|${planId}`] = (state.moved[`${from}|${planId}`] ?? 0) - minutes;
  }

const listeners = new Set();
let version = 0;
let cache = new Map();
/** 数据变了：清缓存、通知界面 */
function changed(reason) {
  version += 1;
  cache = new Map();
  for (const fn of listeners) fn(reason);
}
const cached = (name, make) => {
  if (!cache.has(name)) cache.set(name, make());
  return cache.get(name);
};

const planOf = (id) => plans.find((p) => p.id === id);
/** 今天已经发生的记录；正在计时的那段 open 为 true */
const todaySessions = () =>
  state.sessions
    .filter((s) => s.from <= state.clock)
    .map((s) => ({ ...s, open: state.clock < s.to, to: Math.min(s.to, state.clock) }));
const sessionsOf = (date) => {
  const list =
    date === TODAY
      ? todaySessions()
      : date < TODAY
        ? cached(`s${date}`, () =>
            pastSessions(date).map((s, i) => ({
              ...s,
              id: `${date}#${i}`,
              date,
              source: 'timer',
              open: false,
            })),
          )
        : [];
  return [...list, ...state.extra.filter((s) => s.date === date)]
    .filter((s) => !state.removed.has(s.id))
    .sort((a, b) => a.from - b.from);
};
const correctionOf = (planId, date) =>
  state.corrections.find((c) => c.planId === planId && c.date === date)?.seconds ?? 0;
/** 某天某个计划学了多少秒 */
const studiedOn = (planId, date, sessions = sessionsOf(date)) =>
  Math.max(
    0,
    sessions.filter((s) => s.planId === planId).reduce((sum, s) => sum + (s.to - s.from) * 60, 0) +
      correctionOf(planId, date),
  );
const targetOn = (plan, date) =>
  Math.max(0, baseTarget(plan, date) + (state.moved[`${date}|${plan.id}`] ?? 0));

/** 最近 7 天里没学够、还没安排的 */
const pendingList = () =>
  cached('pending', () =>
    range(addDays(TODAY, -5), addDays(TODAY, -1)).flatMap((date) =>
      plans.flatMap((plan) => {
        const minutes = targetOn(plan, date) - Math.floor(studiedOn(plan.id, date) / 60);
        return `${date}|${plan.id}` in SHORT &&
          minutes > 0 &&
          !state.settled.has(`${date}|${plan.id}`)
          ? [{ id: `${date}|${plan.id}`, planId: plan.id, planName: plan.name, date, minutes }]
          : [];
      }),
    ),
  );

function day(date) {
  const sessions = sessionsOf(date);
  const entries = plans
    .filter((plan) => date >= plan.start && date <= plan.due)
    .map((plan) => {
      const target = targetOn(plan, date);
      const studied = studiedOn(plan.id, date, sessions);
      const move = state.moved[`${date}|${plan.id}`] ?? 0;
      return {
        planId: plan.id,
        plan,
        isStudyDay: plan.weekdays.includes(weekdayOf(date)),
        target, // 分钟
        studied, // 秒
        left: Math.max(0, target * 60 - studied), // 秒
        extra: target ? Math.max(0, studied - target * 60) : 0, // 额外学习，秒
        incoming: Math.max(0, move),
        outgoing: Math.max(0, -move),
        pending: pendingList().find((p) => p.planId === plan.id && p.date === date)?.minutes ?? 0,
      };
    });
  const target = entries.reduce((sum, e) => sum + e.target, 0);
  const studied = entries.reduce((sum, e) => sum + e.studied, 0);
  const met = target > 0 && entries.every((e) => e.studied >= e.target * 60 - 30);
  const status = !target
    ? studied
      ? 'studied'
      : 'rest'
    : date > TODAY
      ? 'future'
      : studied >= target * 60 + 360
        ? 'overtime'
        : met
          ? 'done'
          : date === TODAY
            ? 'progress'
            : 'missed';
  return {
    date,
    target,
    studied,
    status, // rest 休息 / studied 没目标但学过 / future / progress / done 达标 / overtime 多学 / missed 没学够
    adjusted: entries.some((e) => e.incoming || e.outgoing),
    entries,
    sessions: sessions.map((s) => ({ ...s, plan: planOf(s.planId) })),
    corrections: state.corrections.filter((c) => c.date === date && c.seconds),
    todos: state.todos
      .filter((t) => t.date === date)
      .map((t) => ({ ...t, plan: planOf(t.planId) ?? null })),
    adjustments: state.adjustments.filter(
      (a) => a.from === date || a.items.some((i) => i.date === date),
    ),
  };
}

/** 过去的日子不变，算一次就够 */
const dayCached = (date) => (date === TODAY ? day(date) : cached(`d${date}`, () => day(date)));

function month(year, m) {
  const first = `${year}-${pad(m)}-01`;
  const days = range(
    first,
    addDays(m === 12 ? `${year + 1}-01-01` : `${year}-${pad(m + 1)}-01`, -1),
  ).map(dayCached);
  return {
    year,
    month: m,
    /** 6×7 或 5×7 的格子要补的空位：1 号前面空几格（周一开头） */
    offset: weekdayOf(first),
    days,
    target: days.reduce((sum, d) => sum + d.target, 0),
    studied: days.reduce((sum, d) => sum + d.studied, 0),
    /** 各计划本月合计 */
    plans: plans
      .map((plan) => ({
        plan,
        target: days.reduce(
          (sum, d) => sum + (d.entries.find((e) => e.planId === plan.id)?.target ?? 0),
          0,
        ),
        studied: days.reduce(
          (sum, d) => sum + (d.entries.find((e) => e.planId === plan.id)?.studied ?? 0),
          0,
        ),
      }))
      .filter((row) => row.target || row.studied),
  };
}

/** 从 from 到 to（含）每天学了多少秒 */
const dailyOf = (planId, from, to) =>
  range(from, to).map((date) => ({
    date,
    target: targetOn(planOf(planId), date),
    studied:
      date === TODAY
        ? studiedOn(planId, date)
        : cached(`h${planId}${date}`, () => studiedOn(planId, date)),
  }));

/** 一个计划的全貌：累计、各阶段、每天的时长、最近 14 天 */
function plan(id) {
  const it = planOf(id);
  const days = dailyOf(id, it.start, TODAY);
  const stages = it.stages.map((s) => {
    const inside = s.start
      ? days.filter((d) => d.date >= s.start && d.date <= (s.end ?? TODAY))
      : [];
    const studied = inside.reduce((sum, d) => sum + d.studied, 0);
    return {
      ...s, // estimate 分钟；start / end / due 日期，没有是 null
      studied, // 秒
      progress: studied / 60 / s.estimate,
      left: s.end ? 0 : Math.max(0, s.estimate - studied / 60), // 还要学几分钟，做完的是 0
      state: s.end ? 'done' : s.start ? 'current' : 'upcoming',
      daysLeft: s.due && !s.end ? diffDays(TODAY, s.due) : null,
    };
  });
  const recent = days.slice(-14);
  const estimate = stages.reduce((sum, s) => sum + s.estimate, 0);
  const studied = days.reduce((sum, d) => sum + d.studied, 0);
  return {
    ...it,
    studied, // 累计，秒
    estimate, // 各阶段预估合计，分钟
    progress: studied / 60 / estimate,
    left: stages.reduce((sum, s) => sum + s.left, 0), // 各阶段还剩的合计，分钟；做完的阶段多学了也不抵后面的
    stages,
    current: stages.find((s) => s.state === 'current') ?? null,
    /** 有两个及以上阶段时界面才提「阶段」 */
    staged: stages.length > 1,
    days, // 从开始到今天，每天 { date, target, studied }
    recent, // 最近 14 天
    average: recent.reduce((sum, d) => sum + d.studied, 0) / recent.length, // 秒
  };
}

/** 计时器：现在选中的计划、在不在走、今天学了多少、还剩多少 */
function timer() {
  const open = todaySessions().find((s) => s.open);
  const entries = day(TODAY).entries;
  const fallback = entries.find((e) => e.target * 60 - e.studied > 30) ?? entries[0];
  const runningId = state.running && open ? open.planId : null;
  const planId = state.selected ?? open?.planId ?? fallback.planId;
  const entry = entries.find((e) => e.planId === planId);
  return {
    ...entry, // planId, plan, target, studied, left, extra …
    running: runningId === planId,
    /** 另一个计划正在计时 */
    otherRunning: runningId !== null && runningId !== planId ? planOf(runningId) : null,
    /** 这一段从几点开始的 */
    since: open?.planId === planId ? open.from : null,
    progress: entry.target ? entry.studied / 60 / entry.target : null,
  };
}

function stop() {
  state.sessions = state.sessions
    .filter((s) => s.from <= state.clock)
    .map((s) => ({ ...s, to: Math.min(s.to, state.clock) }));
}

export const store = {
  mode,
  today: TODAY,
  /** 现在：minute 是当天第几分钟（带小数） */
  now: () => ({ date: TODAY, minute: state.clock, text: fmt.time(state.clock) }),
  plans: () => plans.map((p) => cached(`p${p.id}${Math.floor(state.clock)}`, () => plan(p.id))),
  plan,
  day: dayCached,
  month,
  timer,
  pending: pendingList,

  /** 每秒一次（reason = 'tick'），数据变了马上一次（reason = 'data'）。返回取消函数 */
  on(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  // ---------- 计时 ----------
  select(planId) {
    state.selected = planId;
    changed('data');
  },
  start(planId = timer().planId) {
    stop();
    state.sessions.push({
      id: nextId++,
      date: TODAY,
      source: 'timer',
      planId,
      from: state.clock,
      to: 24 * 60,
    });
    state.selected = null;
    state.running = true;
    changed('data');
  },
  pause() {
    const { planId } = timer();
    stop();
    state.selected = planId;
    changed('data');
  },
  toggle: () => (timer().running ? store.pause() : store.start()),
  /** 在计时器上拖动：今天多学（正）或少学（负）几秒，记成手动修正 */
  correct(planId, seconds) {
    const old = state.corrections.find((c) => c.planId === planId && c.date === TODAY);
    if (old) old.seconds += seconds;
    else state.corrections.push({ id: nextId++, planId, date: TODAY, seconds });
    changed('data');
  },
  removeCorrection(id) {
    state.corrections = state.corrections.filter((c) => c.id !== id);
    changed('data');
  },

  // ---------- 学习记录 ----------
  /** 补录：from / to 是当天第几分钟 */
  addSession(date, planId, from, to, note = '') {
    state.extra.push({ id: nextId++, date, planId, from, to, note, source: 'manual', open: false });
    changed('data');
  },
  removeSession(id) {
    state.removed.add(id);
    state.sessions = state.sessions.filter((s) => s.id !== id);
    changed('data');
  },

  // ---------- 待办 ----------
  addTodo(date, title, planId = null) {
    state.todos.push({ id: nextId++, date, title, planId, done: false });
    changed('data');
  },
  updateTodo(id, patch) {
    state.todos = state.todos.map((t) => (t.id === id ? { ...t, ...patch } : t));
    changed('data');
  },
  removeTodo(id) {
    state.todos = state.todos.filter((t) => t.id !== id);
    changed('data');
  },

  // ---------- 没学够的 ----------
  /** how：'spread' 均分到后面 5 个学习日，'nextDay' 加到下一个学习日；或直接给 [{ date, minutes }]（拆分） */
  arrange(pendingId, how) {
    const item = pendingList().find((p) => p.id === pendingId);
    if (!item) return;
    const next = range(addDays(TODAY, 1), addDays(TODAY, 21)).filter((d) =>
      baseTarget(planOf(item.planId), d),
    );
    const items = Array.isArray(how)
      ? how
      : how === 'nextDay'
        ? [{ date: next[0], minutes: item.minutes }]
        : next.slice(0, 5).map((date, i) => ({
            date,
            minutes: Math.floor(item.minutes / 5) + (i < item.minutes % 5 ? 1 : 0),
          }));
    for (const { date, minutes } of items) {
      const k = `${date}|${item.planId}`;
      state.moved[k] = (state.moved[k] ?? 0) + minutes;
    }
    state.settled.add(item.id);
    state.moved[item.id] = (state.moved[item.id] ?? 0) - item.minutes;
    state.adjustments.push({
      id: nextId++,
      planId: item.planId,
      from: item.date,
      mode: Array.isArray(how) ? 'split' : how,
      items,
    });
    changed('data');
  },
  undoAdjustment(id) {
    const it = state.adjustments.find((a) => a.id === id);
    if (!it) return;
    for (const { date, minutes } of it.items) {
      state.moved[`${date}|${it.planId}`] -= minutes;
      state.moved[`${it.from}|${it.planId}`] += minutes;
    }
    state.settled.delete(`${it.from}|${it.planId}`);
    state.adjustments = state.adjustments.filter((a) => a !== it);
    changed('data');
  },

  // ---------- 阶段 ----------
  /** 完成当前阶段，开始下一个 */
  finishStage(planId) {
    const { stages } = planOf(planId);
    const i = stages.findIndex((s) => s.start && !s.end);
    if (i < 0) return;
    stages[i].end = TODAY;
    if (stages[i + 1]) stages[i + 1].start = addDays(TODAY, 1);
    changed('data');
  },
  /** 延长当前阶段：再加多少分钟、到哪天 */
  extendStage(planId, minutes, due) {
    const stage = planOf(planId).stages.find((s) => s.start && !s.end);
    if (!stage) return;
    stage.estimate += minutes;
    if (due) stage.due = due;
    changed('data');
  },

  /** 跳到今天的某个时刻（外壳的滑块用），今天的操作会还原 */
  setNow(minute) {
    const { todos, adjustments, moved, settled } = state;
    state = { ...fresh(), todos, adjustments, moved, settled, clock: minute };
    changed('data');
  },
};

// ---------- 时钟：只有在计时才往前走 ----------
let last = performance.now();
setInterval(() => {
  const t = performance.now();
  const before = Math.floor(state.clock * 60);
  if (state.running && todaySessions().some((s) => s.open)) state.clock += (t - last) / 6e4;
  last = t;
  if (Math.floor(state.clock * 60) !== before) for (const fn of listeners) fn('tick');
}, 100);

// 外壳发来的消息：{ now: 分钟 }
globalThis.addEventListener?.('message', (e) => {
  if (typeof e.data?.now === 'number') store.setNow(e.data.now);
});
if (query.has('now')) store.setNow(Number(query.get('now')));
