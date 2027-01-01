// 多计划的两种排法和月历的格子。规则和流域一样：耕开的面积 = 学习时长。
import { addDays, diffDays, range, store, weekdayOf } from '../store.js';
import { bounds, clearing, hills, makeRow, random, scatter, tree } from './land.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const line = (from, to, step, at) =>
  Array.from({ length: Math.ceil((to - from) / step) + 1 }, (_, i) => at(from + i * step));
/** 沿一条线种一排树 */
const alley = (points, rnd, { every = 1, size = 5, keep = 0.6, spread = 3 }) =>
  points.flatMap((p, i) =>
    i % every || rnd() > keep
      ? []
      : [
          tree(
            [p[0] + (rnd() - 0.5) * spread * 2, p[1] + (rnd() - 0.5) * spread * 2],
            size * (0.7 + rnd() * 0.8),
            rnd,
          ),
        ],
  );

// ---------- 今天（多计划）：几片地并排，同一天在同一条线上 ----------
export const PITCH = 14; // 一天占的高
const WEEK = 6; // 周与周之间的田埂
const GAP = 30; // 两片地之间

export const dayY = (date) => {
  const n = diffDays(store.today, date);
  const week = Math.floor(diffDays(addDays(store.today, -weekdayOf(store.today)), date) / 7);
  return n * PITCH + week * WEEK;
};

export function beds(plans) {
  const rnd = random(plans.reduce((s, p) => s * 7 + p.id, 3));
  const warp = ([x, y]) => [
    x + 9 * Math.sin(y * 0.012 + 0.6) + 4 * Math.sin(y * 0.031 + 2),
    y + 3 * Math.sin(x * 0.021 + y * 0.004),
  ];
  const from = plans.reduce((d, p) => (p.start < d ? p.start : d), store.today);
  const to = plans.reduce((d, p) => (p.due > d ? p.due : d), store.today);
  let x = 0;
  const list = plans.map((plan, i) => {
    const bed = { plan, x, width: plan.daily * 1.2, tilt: [-0.055, 0.075, -0.1, 0.06][i % 4] };
    x += bed.width + GAP;
    return bed;
  });
  const total = x - GAP;
  const rows = list.flatMap((bed) => {
    const { plan, tilt } = bed;
    bed.point = (u, v) => warp([bed.x + u, v + (u - plan.daily / 2) * tilt]);
    return range(plan.start, plan.due).flatMap((date) => {
      const y = dayY(date);
      const row = makeRow(plan, date, (u, v) => bed.point(u, y + v), PITCH, false, rnd);
      // 休息日没有垄，长草；学过的例外
      return [Object.assign(row, { rest: !row.goal && !row.done })];
    });
  });
  const [top, bottom] = [dayY(from) - 160, dayY(to) + 160];
  const seam = (i) => list[i].x + list[i].width + GAP / 2 - 3;
  const strip = (at, wobble = 0) =>
    line(top - 200, bottom + 200, 16, (y) => warp([at + wobble * Math.sin(y * 0.019 + at), y]));
  const ribbons = list.slice(1).map((_, i) => ({
    points: strip(seam(i), i ? 0 : 3),
    half: i ? 4 : 9,
    kind: i ? 3 : 2,
  }));
  const wood = hills(rnd, 90);
  const box = [-260, top, total + 260, bottom];
  const sprites = [
    ...scatter({
      box,
      step: 14,
      rnd,
      forest: (a, b) => clamp((wood(a, b) - 0.3) * 4, 0.1, 0.95),
      blocked: ([a, b], r) =>
        a > -22 - r * 0.4 && a < total + 14 + r * 0.4 && b > top && b < bottom,
    }),
    ...list
      .slice(1)
      .flatMap((_, i) => [
        ...alley(strip(seam(i) - (i ? 9 : 14)), rnd, { size: 4.2, keep: 0.42 }),
        ...alley(strip(seam(i) + (i ? 9 : 14)), rnd, { size: 4.2, keep: 0.35 }),
      ]),
  ];
  // 休息日的草地上偶尔一棵树
  for (const r of rows)
    if (r.rest && rnd() > 0.62) {
      const plan = plans.find((p) => p.id === r.planId);
      sprites.push(
        tree(r.point(plan.daily * (0.15 + rnd() * 0.75), PITCH / 2), 3.4 + rnd() * 2.4, rnd),
      );
    }
  return {
    kind: 'beds',
    beds: list,
    rows: rows.filter((r) => !r.rest),
    rests: rows.filter((r) => r.rest),
    box: [-14, top, total + 14, bottom],
    wide: box,
    ribbons,
    sprites: sprites.filter(clearing(rows)),
  };
}

// ---------- 计划（多计划）：每片地的面积就是总时长 ----------
export function farm(plans, details, aspect) {
  const rnd = random(plans.reduce((s, p) => s * 5 + p.id, 11));
  const AREA = 13; // 一分钟占多少地
  const size = details.map((d) => Math.max(d.studied / 60 + d.left, 60) * AREA);
  const all = size.reduce((a, b) => a + b, 0);
  const W = Math.sqrt(all * aspect * 1.1);
  const H = (all * 1.1) / W;
  // 对半切：大的占左边，剩下的继续切，缝里走河和路
  const tracts = [];
  const seams = [];
  const cut = (ids, [x, y, w, h], level) => {
    if (ids.length === 1) return void tracts.push({ i: ids[0], rect: [x, y, w, h] });
    const sum = (l) => l.reduce((a, i) => a + size[i], 0);
    const [head, tail] = [ids.slice(0, 1), ids.slice(1)];
    const part = sum(head) / sum(ids);
    const gap = level ? 15 : 34;
    if (w > h) {
      const at = (w - gap) * part;
      seams.push({
        level,
        from: [x + at + gap / 2, y - (level ? 0 : 400)],
        to: [x + at + gap / 2, y + h + (level ? 0 : 400)],
      });
      cut(head, [x, y, at, h], level + 1);
      cut(tail, [x + at + gap, y, w - at - gap, h], level + 1);
    } else {
      const at = (h - gap) * part;
      seams.push({ level, from: [x - 6, y + at + gap / 2], to: [x + w + 320, y + at + gap / 2] });
      cut(head, [x, y, w, at], level + 1);
      cut(tail, [x, y + at + gap, w, h - at - gap], level + 1);
    }
  };
  const order = plans.map((_, i) => i).sort((a, b) => size[b] - size[a]);
  cut(order, [0, 0, W, H], 0);
  const warp = ([x, y]) => [
    x + 15 * Math.sin(y * 0.0085 + 0.5) + 6 * Math.sin(y * 0.023 + 1),
    y + 13 * Math.sin(x * 0.0065 + 2) + 5 * Math.sin(x * 0.019),
  ];
  const rows = [];
  for (const tract of tracts) {
    const { rect, i } = tract;
    const [plan, d] = [plans[i], details[i]];
    const [x0, y0, w, h] = rect;
    tract.plan = plan;
    const across = i % 2 === 1; // 隔一片换个方向
    const [side, length] = across ? [h, w] : [w, h];
    const beds = Math.max(2, Math.round(side / 108));
    const width = side / beds;
    // 每天一垄：过去的按学了多少，后面的按每天目标，排到剩下的时长用完
    const days = d.days
      .filter((v) => v.studied > 0 || v.date === store.today)
      .map((v) => ({ date: v.date, minutes: v.studied / 60, past: true }));
    const today = days.at(-1);
    const e = store.day(store.today).entries.find((v) => v.planId === plan.id);
    if (today?.date === store.today) today.minutes = Math.max(today.minutes, e?.target ?? 0);
    let left = d.left - Math.max(0, (e?.left ?? 0) / 60);
    for (
      let date = addDays(store.today, 1);
      left > 0.5 && days.length < 900;
      date = addDays(date, 1)
    ) {
      const target = plan.weekdays.includes(weekdayOf(date)) ? plan.daily : 0;
      if (!target) continue;
      days.push({ date, minutes: Math.min(left, target) });
      left -= target;
    }
    const pack = (scale) => {
      let [bed, at] = [0, 0];
      const out = [];
      for (const [k, v] of days.entries()) {
        const t = v.minutes * scale;
        if (t <= 0) continue;
        if (k && weekdayOf(v.date) < weekdayOf(days[k - 1].date)) at += 2.5;
        if (at + t > length + 0.5) [bed, at] = [bed + 1, 0];
        if (bed >= beds) return null;
        out.push({ ...v, bed, at, t });
        at += t;
      }
      return out;
    };
    let scale = (length * beds) / days.reduce((s, v) => s + v.minutes, 0);
    let placed = null;
    while (!(placed = pack(scale))) scale *= 0.985;
    for (const v of placed) {
      const point = (u, s) => {
        const [a, b] = [v.bed * width + u + 2.5, v.at + s];
        return warp(across ? [x0 + b, y0 + a] : [x0 + a, y0 + b]);
      };
      const row = makeRow(plan, v.date, point, v.t, false, rnd);
      const full = width - 5;
      if (v.past && v.date !== store.today)
        Object.assign(row, { goal: full, done: full, state: row.state === 3 ? 3 : 2 });
      else
        Object.assign(row, {
          done: row.goal ? (row.done / Math.max(row.goal, row.done)) * full : 0,
          goal: full,
        });
      rows.push(Object.assign(row, { full }));
    }
  }
  const wood = hills(rnd, 120);
  const pad = 30;
  const path = ({ from, to }) => {
    const n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 14);
    return Array.from({ length: n + 1 }, (_, i) =>
      warp([from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]),
    );
  };
  const ribbons = seams.map((s) => ({
    points: path(s),
    half: s.level ? 4.4 : 11,
    kind: s.level ? 3 : 2,
  }));
  ribbons.sort((a, b) => a.kind - b.kind);
  const wide = [-360, -300, W + 360, H + 300];
  const wet = ribbons.flatMap((r) => r.points);
  const sprites = scatter({
    box: wide,
    step: 15,
    rnd,
    forest: (a, b) => clamp((wood(a, b) - 0.36) * 6, 0.08, 0.96),
    blocked: ([a, b], r) =>
      (a > -pad + 10 && a < W + pad && b > -pad + 8 && b < H + pad) ||
      wet.some((p) => Math.hypot(p[0] - a, p[1] - b) < 12 + r),
  });
  for (const r of ribbons)
    sprites.push(
      ...alley(
        r.points.map((p) => [p[0] + (r.kind === 2 ? 13 : 7), p[1] + (r.kind === 2 ? 0 : 7)]),
        rnd,
        { size: 4.6, keep: 0.5 },
      ),
    );
  return {
    kind: 'farm',
    tracts: tracts.map((t) => ({ ...t, warp })),
    rows,
    box: bounds(
      [
        [0, 0],
        [W, H],
      ],
      22,
    ),
    wide,
    ribbons,
    sprites,
  };
}

// ---------- 月历：同一片地按周重新规整成格子 ----------
/** cell：一格的宽高（地面单位） */
export function grid(plans, month, [cw, ch], band) {
  const rnd = random(month.year * 12 + month.month);
  const weeks = Math.ceil((month.offset + month.days.length) / 7);
  const rows = [];
  const cells = month.days.map((day, i) => {
    const [col, line] = [(i + month.offset) % 7, Math.floor((i + month.offset) / 7)];
    return { date: day.date, x: col * cw, y: line * ch, day };
  });
  const single = plans.length === 1;
  const most = plans.reduce((s, p) => s + p.daily, 0) * (single ? 1.2 : 1);
  const full = cw - 9;
  const room = ch - band - 3;
  for (const c of cells) {
    let y = c.y + band;
    for (const plan of plans) {
      const e = c.day.entries.find((v) => v.planId === plan.id);
      const height = single ? room / 6 : (plan.daily / most) * (room - (plans.length - 1) * 1.2);
      const base = { crop: 0, seed: 0 };
      if (e && (e.target || e.studied) && single) {
        // 单计划一格画得细：半小时一垄，第六垄是额外学的
        const whole = makeRow(plan, c.date, null, height, true, rnd);
        for (
          let k = 0;
          k < Math.max(Math.ceil(whole.goal / 30), Math.min(6, Math.ceil(whole.done / 30 - 0.05)));
          k++
        ) {
          const part = (v) => clamp((v - k * 30) / 30, 0, 1) * full;
          const top = y + k * height;
          const row = {
            ...base,
            ...whole,
            seed: rnd(),
            point: (u, v) => [c.x + 4.5 + u, top + v],
            goal: part(whole.goal),
            done: part(whole.done),
            straight: true,
          };
          if (row.state === 3 || row.state === 4) row.state = row.done ? row.state : 1;
          rows.push(row);
        }
      } else if (e && (e.target || e.studied)) {
        const top = y;
        const row = makeRow(plan, c.date, (u, v) => [c.x + 4.5 + u, top + v], height, false, rnd);
        const k = (full * 0.84) / plan.daily;
        rows.push(
          Object.assign(row, {
            goal: row.goal * k,
            done: Math.min(row.done * k, full + 2),
            straight: true,
          }),
        );
      }
      y += height + 1.2;
    }
  }
  const [W, H] = [cw * 7, ch * weeks];
  const ribbons = Array.from({ length: weeks }, (_, i) => ({
    points: line(-200, W + 200, 30, (x) => [x, i * ch + band / 2 - 0.5]),
    half: band / 2 + 1,
    kind: 3,
  }));
  const sprites = [];
  const used = new Set(
    cells.filter((c) => c.day.target || c.day.studied).map((c) => `${c.x}|${c.y}`),
  );
  for (let i = 0; i < weeks * 7; i++) {
    const [x, y] = [(i % 7) * cw, Math.floor(i / 7) * ch];
    if (used.has(`${x}|${y}`)) continue;
    const inMonth = cells.some((c) => c.x === x && c.y === y);
    for (let k = 0; k < (inMonth ? 3 : 46); k++) {
      const r = 3.5 + rnd() * 4;
      sprites.push(
        tree([x + r + rnd() * (cw - 2 * r), y + band + r + rnd() * (ch - band - 2 * r)], r, rnd),
      );
    }
  }
  // 两块田之间、路边上零星几棵
  for (let i = 0; i < weeks * 6; i++)
    for (const y of [0.18, 0.6])
      if (rnd() > 0.55)
        sprites.push(
          tree(
            [
              ((i % 6) + 1) * cw + (rnd() - 0.5) * 3,
              Math.floor(i / 6) * ch + band + (ch - band) * (y + rnd() * 0.3),
            ],
            2.6 + rnd() * 1.6,
            rnd,
          ),
        );
  return {
    kind: 'grid',
    cells,
    weeks,
    rows,
    rests: [],
    box: [0, 0, W, H],
    wide: [0, 0, W, H],
    ribbons,
    sprites,
  };
}
