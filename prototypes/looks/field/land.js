// 把计划排成地。所有页面共用一条规则：耕开的面积 = 学习时长。
// 长度单位是「一分钟的垄长」。地形只由计划编号和数据决定，同一个计划每次都一样。
import { addDays, fmt, range, store, weekdayOf } from '../store.js';
import { cropOf } from './crops.js';

export const random = (seed) => {
  let v = (seed * 2654435761) >>> 0;
  return () => {
    v = (v + 0x6d2b79f5) | 0;
    let t = Math.imul(v ^ (v >>> 15), 1 | v);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const entryOf = (planId, date) => store.day(date).entries.find((e) => e.planId === planId);
const same = (p) => p;

/** 一垄现在的样子：耕到第几分钟、目标几分钟、状态（1 没耕 2 长了庄稼 3 耕了没学够 4 今天正在耕） */
export function rowState(planId, date, ripen) {
  const e = entryOf(planId, date);
  const [goal, done] = [e?.target ?? 0, (e?.studied ?? 0) / 60];
  const age = clamp((Date.parse(store.today) - Date.parse(date)) / 864e5, 0, 99);
  const met = done > 0 && done >= goal - 0.5;
  const state = met ? 2 : date === store.today ? 4 : done > 0 ? 3 : 1;
  // 单计划时颜色空出来了，用来表示多久以前学的：新苗是绿的，越往前越黄
  const green = ripen ? clamp(1 - (age - 4) / 45, 0, 0.99) : 0;
  return { goal, done, state, grow: clamp(0.12 + age / 9, 0, 1), crop: cropOf(planId) + green };
}

/** 一块地的坐标系：原点、沿垄方向、横向，加一点弯。warp 是整片地共同的起伏 */
function frame(o, a, b, { bend = 0, phase = 0, span = 150, warp = same } = {}) {
  return (x, y) => {
    const k = y + bend * Math.sin((x / span) * 3.1 + phase);
    return warp([o[0] + a[0] * x + b[0] * k, o[1] + a[1] * x + b[1] * k]);
  };
}
const shift = (point, y0) => (x, y) => point(x, y + y0);

const ROW = 13; // 一垄宽
const REST = 3.5; // 休息日留一条草埂
const HEAD = 1.2; // 地头：目标之外再留两成，给额外学习

// ---------- 树、草捆 ----------
export function scatter({ box, step, forest, blocked, rnd }) {
  const list = [];
  for (let y = box[1]; y < box[3]; y += step)
    for (let x = box[0]; x < box[2]; x += step) {
      const p = [x + (rnd() - 0.5) * step * 1.3, y + (rnd() - 0.5) * step * 1.3];
      const dense = forest(...p);
      const [pick, size] = [rnd(), rnd()];
      if (pick > dense) continue;
      const r = step * (0.42 + size * size * 0.5);
      if (!blocked(p, r)) list.push(tree(p, r, rnd));
    }
  return list;
}
export const tree = ([x, y], r, rnd) => {
  const warm = rnd();
  return { x, y, r, tint: warm > 0.86 ? 0.9 : warm * 0.35, seed: rnd(), kind: 4 - 0.6 };
};
/** 平滑的随机起伏，用几个正弦叠出来，0–1 */
export const hills = (rnd, scale) => {
  const w = Array.from({ length: 5 }, () => [(rnd() - 0.5) * 2, (rnd() - 0.5) * 2, rnd() * 6.3]);
  return (x, y) =>
    w.reduce((s, [a, b, c], i) => s + Math.sin(((x * a + y * b) / scale) * (1 + i * 0.5) + c), 0) /
      10 +
    0.5;
};

// ---------- 单计划：一条河，从上游到下游就是从开始到期限 ----------
/** 每个阶段占哪些日子 */
export function stageSpans(plan) {
  const last = plan.due > store.today ? plan.due : store.today;
  const open = plan.stages.filter((s) => !s.end && !s.due);
  const need = open.reduce((sum, s) => sum + s.estimate, 0);
  let from = plan.start;
  return plan.stages.map((stage, i) => {
    const start = stage.start && stage.start > from ? stage.start : from;
    let end = stage.end ?? (stage.due > store.today ? stage.due : null);
    if (!end || i === plan.stages.length - 1) {
      // 没定期限的几个阶段按预估时长分剩下的日子
      const days = range(start, last).length;
      const rest = open.slice(open.indexOf(stage)).reduce((sum, s) => sum + s.estimate, 0) || need;
      end = open.includes(stage)
        ? addDays(start, Math.max(6, Math.round((days * stage.estimate) / rest)) - 1)
        : last;
    }
    if (end < start) end = start;
    from = addDays(end, 1);
    return { stage, start, end };
  });
}

/** 一块四边形的地：近河的边 p→q，远处的边 r→s；沿垄的长度按分钟 */
function quadFrame([p, q, r, s], depth, height, bend = 0, phase = 0) {
  return (x, y) => {
    const t = x / depth;
    const k = (y + bend * Math.sin(t * 3.1 + phase) * (y / height) * (1 - y / height) * 4) / height;
    const near = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    const far = [r[0] + (s[0] - r[0]) * k, r[1] + (s[1] - r[1]) * k];
    const l = depth / (Math.hypot(far[0] - near[0], far[1] - near[1]) || 1); // 垄长按分钟算，不随地块走样
    return [near[0] + (far[0] - near[0]) * t * l, near[1] + (far[1] - near[1]) * t * l];
  };
}
const inPolygon = (list, [x, y]) => {
  let hit = false;
  for (let i = 0, j = list.length - 1; i < list.length; j = i++) {
    const [[a, b], [c, d]] = [list[i], list[j]];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) hit = !hit;
  }
  return hit;
};

export function basin(plan) {
  const rnd = random(plan.id * 97 + 5);
  const depth = plan.daily * HEAD;
  const half = 10;
  // 每周一块地，跨阶段的那周拆成两块
  const weeks = stageSpans(plan).flatMap(({ stage, start, end }) => {
    const list = [];
    for (const date of range(start, end)) {
      if (!list.length || weekdayOf(date) === 0)
        list.push({ stage, dates: [], first: !list.length });
      list.at(-1).dates.push(date);
    }
    return list;
  });
  // 河：方向角按正弦摆，就是真实河流的弯法
  const lambda = 1120 + rnd() * 260;
  const swing = 0.5 + rnd() * 0.1;
  const phase = rnd() * 6.3;
  const lead = 46; // 两头各多画一截，河从画面外流进来
  const river = [];
  let p = [0, 0];
  for (let i = 0; i < weeks.length * 4.6 + lead * 2 + 40; i++) {
    const t = swing * Math.cos((i * 10 * 2 * Math.PI) / lambda + phase) + 0.07 * Math.sin(i * 0.19);
    river.push([...p, t]);
    p = [p[0] + Math.cos(t) * 10, p[1] + Math.sin(t) * 10];
  }
  /** 河上第 s 个点、离河 d 的地方；lean 让边线歪一点 */
  const beside = (s, d, lean = 0) => {
    const i = Math.min(river.length - 2, Math.floor(s));
    const [f, [x, y, t], [x1, y1]] = [s - i, river[i], river[i + 1]];
    return [x + (x1 - x) * f - Math.sin(t + lean) * d, y + (y1 - y) * f + Math.cos(t + lean) * d];
  };
  // 两岸轮着放：哪边靠上游就放哪边，时间一路往下游走
  const free = { 1: lead, [-1]: lead };
  const lean = { 1: 0, [-1]: 0 };
  const crossings = [];
  const fields = weeks.map((week, i) => {
    if (week.first && i) {
      const s = Math.max(free[1], free[-1]) + 1.4;
      free[1] = free[-1] = s + 1.4;
      lean[1] = lean[-1] = 0;
      crossings.push(s);
    }
    const side = free[1] <= free[-1] ? 1 : -1;
    const widths = week.dates.map((d) => {
      const e = entryOf(plan.id, d);
      return e?.target || e?.studied ? ROW : REST;
    });
    const height = widths.reduce((x, y) => x + y, 0);
    const [from, to] = [free[side], free[side] + height / 10];
    const near = side * (half + 11 + rnd() * 5);
    const next = (rnd() - 0.5) * 0.14;
    const quad = [
      beside(from, near),
      beside(to, near),
      beside(from, near + side * depth, lean[side]),
      beside(to, near + side * depth, next),
    ];
    lean[side] = next;
    free[side] = to + 0.45 + rnd() * 0.25;
    return {
      ...week,
      widths,
      height,
      side,
      quad,
      edge: [quad[0], quad[1], quad[3], quad[2]],
      s: (from + to) / 2,
    };
  });
  const rows = fields.flatMap((f) => {
    f.point = quadFrame(f.quad, depth, f.height, (rnd() - 0.5) * 12, rnd() * 3);
    let y = 0;
    return f.dates.map((date, i) => {
      // 拉近看时垄总是从左往右，两岸都让周一在上面
      const at = f.side > 0 ? f.height - y - f.widths[i] : y;
      const row = makeRow(plan, date, shift(f.point, at), f.widths[i], true, rnd);
      y += f.widths[i];
      return Object.assign(row, { stage: f.stage, field: f });
    });
  });
  const box = bounds(
    fields.flatMap((f) => f.edge),
    24,
  );
  const roads = crossings.map((s) =>
    Array.from({ length: 45 }, (_, i) => {
      const d = (i - 22) * 26;
      const far = Math.max(0, Math.abs(d) - depth - 30);
      return beside(s + Math.sin(d / 110 + s) * far * 0.03, d);
    }),
  );
  const wood = hills(rnd, 130);
  const paths = roads.flat();
  const blocked = (q, r) =>
    fields.some((f) => near2(f.edge, q, r * 0.5)) ||
    river.some((w) => Math.hypot(w[0] - q[0], w[1] - q[1]) < half + 5 + r * 0.3) ||
    paths.some((w) => Math.hypot(w[0] - q[0], w[1] - q[1]) < 13 + r * 0.5);
  const wide = [box[0] - 420, box[1] - 260, box[2] + 420, box[3] + 260];
  const sprites = [
    ...scatter({
      box: wide,
      step: 15,
      rnd,
      blocked,
      forest: (x, y) => clamp((wood(x, y) - 0.4) * 6, 0.05, 0.96),
    }),
    ...hedges(fields, rnd),
    ...bales(rows, rnd),
  ].filter(clearing(rows));
  return {
    kind: 'basin',
    rows,
    fields,
    box,
    wide,
    crossings: crossings.map((s) => beside(s, 0)),
    ribbons: [
      { points: river.map(([x, y]) => [x, y]), half, kind: 2 },
      ...roads.map((points) => ({ points, half: 4.6, kind: 3 })),
    ],
    sprites,
  };
}
/** 今天那一垄往外一截不留树：额外学习时犁要开过去 */
export const clearing = (rows) => {
  const lanes = rows
    .filter((r) => r.live && r.goal)
    .map((r) => [
      r.point(0, -3),
      r.point(r.goal * 1.7, -3),
      r.point(r.goal * 1.7, r.width + 3),
      r.point(0, r.width + 3),
    ]);
  return (s) => !lanes.some((lane) => inPolygon(lane, [s.x, s.y]));
};
/** 离多边形不到 pad 也算碰到 */
const near2 = (edge, q, pad) =>
  inPolygon(edge, q) ||
  [-pad, pad].some((d) => inPolygon(edge, [q[0] + d, q[1]]) || inPolygon(edge, [q[0], q[1] + d]));

/** 田头的树篱：地块远处的边上零星几棵 */
function hedges(fields, rnd) {
  return fields.flatMap((f) => {
    const [, , r, s] = f.quad;
    return Array.from({ length: 7 }, (_, i) => {
      const t = (i + rnd()) / 7;
      const size = 4 + rnd() * 4.5;
      const c = [(f.quad[0][0] + f.quad[1][0]) / 2, (f.quad[0][1] + f.quad[1][1]) / 2];
      const q = [r[0] + (s[0] - r[0]) * t, r[1] + (s[1] - r[1]) * t];
      const l = Math.hypot(q[0] - c[0], q[1] - c[1]);
      return tree(
        [q[0] + ((q[0] - c[0]) / l) * size, q[1] + ((q[1] - c[1]) / l) * size],
        size,
        rnd,
      );
    }).filter(() => rnd() > 0.35);
  });
}

export function makeRow(plan, date, point, width, ripen, rnd) {
  return {
    planId: plan.id,
    date,
    point,
    width,
    seed: rnd(),
    live: date === store.today,
    ripen,
    ...rowState(plan.id, date, ripen),
  };
}

/** 做完的阶段已经收过：留几捆草 */
function bales(rows, rnd) {
  return rows
    .filter((r) => r.stage?.end && r.state === 2)
    .flatMap((r) => {
      if (rnd() > 0.55) return [];
      const [x, y] = r.point(20 + rnd() * (r.goal - 40), r.width / 2);
      return [{ x, y, r: 3.4, tint: 0, seed: rnd(), kind: 5, long: 0.9 }];
    });
}

export const bounds = (points, pad = 0) => [
  Math.min(...points.map((p) => p[0])) - pad,
  Math.min(...points.map((p) => p[1])) - pad,
  Math.max(...points.map((p) => p[0])) + pad,
  Math.max(...points.map((p) => p[1])) + pad,
];
export const rowTitle = (r) => `${fmt.date(r.date)} ${fmt.weekday(r.date)}`;
