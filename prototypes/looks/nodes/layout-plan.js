// 计划页的自动排版。
// 单计划是一条主干：每周的时间从上面落进来，主干越走越粗，穿过一个个阶段；暗着的是还没学的。
// 多计划是几条并行的支流，粗细就是总时长，右头是期限：照现在的速度赶不上的那几股接不到。
import { addDays, diffDays, store, TODAY, weekdayOf } from '../store.js';
import { lanes, strands } from './cable.js';
import { thick } from './layout-today.js';
import { COLORS, colorOf, forecast, PALE, single } from './ui.js';

const M = 24;
const sumOf = (list) => list.reduce((n, d) => n + d.studied, 0) / 60;

/** 按周一切开 */
function weeksOf(days) {
  const out = [];
  for (const d of days) {
    const monday = addDays(d.date, -weekdayOf(d.date));
    if (out.at(-1)?.monday !== monday) out.push({ monday, from: d.date, days: [] });
    const w = out.at(-1);
    w.days.push(d);
    w.to = d.date;
  }
  return out;
}

export function planGraph(date, W, H, folded) {
  return single ? trunk(store.plans()[0], W, H, folded) : streams(store.plans(), W, H);
}

/** 从上面落下来、向右汇进主干的一束 */
const fall = (x, y, laneY, from, to, end, pitch, r) =>
  strands(
    [
      [x + ((to - from - 1) * pitch) / 2, y],
      [x + ((to - from - 1) * pitch) / 2, laneY(to - 1)],
      [end, laneY(to - 1)],
    ],
    0,
    to - from,
    pitch,
    r,
  );

// ---------- 单计划：一条主干 ----------
function trunk(plan, W, H, folded) {
  const UNIT = 300;
  const small = W < 800 || H < 560;
  const PLATE = 14;
  const weekH = small ? 52 : 78;
  const top = 24;
  const cardH = small ? 150 : 186;
  const nodes = [];
  const wires = [];
  const head = [];

  // 各阶段到头时主干有几股
  let minutes = 0;
  let days = 0;
  const pace = plan.average / 60;
  const parts = plan.stages.map((stage) => {
    const weeks = stage.start
      ? weeksOf(plan.days.filter((d) => d.date >= stage.start && d.date <= (stage.end ?? TODAY)))
      : [];
    const done = minutes + stage.studied / 60;
    minutes = done + stage.left;
    days += stage.left && pace ? Math.ceil(stage.left / pace) : 0;
    return {
      stage,
      weeks,
      fold: folded[`st${stage.id}`] && weeks.length > 0,
      done: Math.round(done / UNIT),
      all: Math.round(minutes / UNIT),
      pace: forecast(
        plan,
        stage.left,
        stage.due,
        addDays(TODAY, days - Math.ceil(stage.left / pace)),
      ),
      span: stage.left && pace ? Math.max(1, Math.round(stage.left / pace / 7)) : 0,
    };
  });
  const most = parts.at(-1).all;
  const base0 = H - cardH - 34;
  const pitch = Math.max(2, Math.min(5, Math.floor((base0 - top - weekH - 22) / most)));
  const half = thick(pitch) % 2 ? 0.5 : 0;
  const base = Math.round(base0) + half;
  const laneY = (lane) => base - lane * pitch;

  // ---------- 横向：剩下的时间留固定的宽，其余分给每一周 ----------
  const before = parts.map((p, i) => (i ? parts[i - 1].all : 0));
  const zone = (p) =>
    p.stage.left ? (p.stage.state === 'current' ? (small ? 104 : 124) : small ? 124 : 150) : 0;
  const foldW = (p, i) => (p.fold ? Math.max(138, (p.done - before[i]) * pitch + 24) : 0);
  const fixed = parts.reduce((n, p, i) => n + zone(p) + foldW(p, i) + PLATE + 6, 0);
  const count = parts.reduce((n, p) => n + (p.fold ? 0 : p.weeks.length), 0);
  const column = Math.min(74, (W - M * 2 - fixed) / Math.max(1, count));
  const end = Math.min(W - M, M + fixed + column * count) - 12;

  let x = M;
  parts.forEach((p, i) => {
    const { stage, weeks } = p;
    const start = x;
    let lane = before[i];
    let sum = lane * UNIT;
    const drop = (at, w, n, live) => {
      if (n <= 0) return;
      wires.push({
        key: `k${stage.id}${at}`,
        cls: live && store.timer().running ? 'live' : '',
        color: live ? COLORS[1] : PALE,
        w: thick(pitch),
        d: fall(Math.round(at + w / 2) + half, top + weekH, laneY, lane, lane + n, end, pitch, 7),
      });
      lane += n;
    };
    if (p.fold) {
      const w = foldW(p, i) - 6;
      nodes.push({
        id: `f${stage.id}`,
        kind: 'bundle',
        x,
        y: top,
        w,
        h: weekH,
        stage,
        plan,
        weeks,
      });
      drop(x, w, p.done - lane);
      x += w + 6;
    } else {
      weeks.forEach((week, k) => {
        sum += sumOf(week.days);
        const w = Math.floor(column) - (column > 26 ? 4 : 2);
        const live = week.to === TODAY;
        nodes.push({ id: `w${week.from}`, kind: 'week', x, y: top, w, h: weekH, week, plan, live });
        const first =
          week.days.find((d) => d.date.endsWith('-01')) ?? (i + k === 0 ? week.days[0] : null);
        if (first) head.push({ text: `${Number(first.date.slice(5, 7))}月`, x });
        const last = k === weeks.length - 1 ? p.done : Math.min(p.done, Math.round(sum / UNIT));
        drop(x, w, last - lane, live);
        x += column;
      });
    }
    // 还没学的：照现在的速度要几周，就分几束落下来
    if (stage.left) {
      const w = zone(p) - 8;
      nodes.push({
        id: `g${stage.id}`,
        kind: 'guess',
        x: x + 2,
        y: top,
        w,
        h: weekH,
        stage,
        plan,
        pace: p.pace,
      });
      const step = (w - 16) / p.span;
      let d = '';
      let at = lane;
      for (let k = 0; k < p.span; k += 1) {
        const to = Math.round(lane + ((p.all - lane) * (k + 1)) / p.span);
        if (to > at)
          d += fall(
            Math.round(x + 10 + step * (k + 0.5)) + half,
            top + weekH,
            laneY,
            at,
            to,
            end,
            pitch,
            7,
          );
        at = to;
      }
      wires.push({ key: `g${stage.id}`, cls: 'ghost', w: thick(pitch), d });
      x += w + 8;
    }
    // 阶段节点：右边一块插板立在主干上，下面是这个阶段的内容
    const plateY = laneY(p.all) - 6;
    const cardY = Math.round(base + 18);
    x = Math.round(x);
    nodes.push({
      id: `gate${stage.id}`,
      kind: 'gate',
      x,
      y: plateY,
      w: PLATE,
      h: cardY + 8 - plateY,
      stage,
      plan,
      pinList: Array.from({ length: p.all }, (_, n) => laneY(n) - plateY),
      used:
        p.stage.state === 'upcoming' ? (parts.findLast((q) => q.stage.studied)?.done ?? 0) : p.done,
      pitch,
    });
    x += PLATE;
    nodes.push({
      id: `st${stage.id}`,
      kind: 'card',
      x: start,
      y: cardY,
      w: x - start,
      h: H - cardY - 16,
      stage,
      plan,
      pace: p.pace,
      fold: p.fold,
      weeks,
    });
    x += 6;
  });
  return { nodes, wires, head, unit: '一股 5 小时' };
}

// ---------- 多计划：并行的支流 ----------
function streams(plans, W, H) {
  const UNIT = 600;
  const small = W < 800;
  const nodeW = small ? 208 : 236;
  const dueW = small ? 142 : 168;
  const feed = Math.round((W - M * 2 - nodeW - dueW) * 0.62);
  const nodeX = M + feed;
  const dueX = W - M - dueW;
  const gap = H < 560 ? 10 : 16;
  const least = H < 560 ? 88 : 106;
  const rows = plans.map((plan) => ({
    plan,
    all: Math.max(1, Math.round((plan.studied / 60 + plan.left) / UNIT)),
    done: Math.round(plan.studied / 60 / UNIT),
  }));
  const height = (r, p) => Math.max(least, r.all * p + 16);
  let pitch = 5;
  const total = () => rows.reduce((n, r) => n + height(r, pitch) + gap, -gap);
  while (pitch > 2 && total() > H - 32) pitch -= 1;
  const half = thick(pitch) % 2 ? 0.5 : 0;
  const first = plans.reduce((a, p) => (p.start < a ? p.start : a), TODAY);
  const origin = addDays(first, -weekdayOf(first));
  const column = (feed - 20) / (diffDays(origin, TODAY) / 7 + 1);
  const nodes = [];
  const wires = [];
  let y = Math.round(Math.max(12, Math.min(28, (H - total()) / 2)));
  for (const { plan, all, done } of rows) {
    const h = height({ all }, pitch);
    const base = Math.round(y + h / 2 + ((all - 1) * pitch) / 2) + half;
    const laneY = (lane) => base - lane * pitch;
    const t = store.timer();
    let sum = 0;
    let lane = 0;
    let caps = '';
    for (const week of weeksOf(plan.days)) {
      sum += sumOf(week.days);
      const to = Math.min(done, Math.round(sum / UNIT));
      const x = Math.round(M + (diffDays(origin, week.monday) / 7 + 0.5) * column) + half;
      const live = week.to === TODAY && t.running && t.planId === plan.id;
      if (to > lane) {
        caps += `M${x - 4} ${y + 2}h${(to - lane - 1) * pitch + 8}`;
        wires.push({
          key: `${plan.id}${week.from}`,
          cls: live ? 'live' : '',
          color: colorOf(plan.id),
          w: thick(pitch),
          d: fall(x + ((to - lane - 1) * pitch) / 2, y + 2, laneY, lane, to, dueX, pitch, 5),
        });
        lane = to;
      }
    }
    wires.push({ key: `c${plan.id}`, color: colorOf(plan.id), w: 4, d: caps });
    // 剩下的：照现在的速度，期限前学得完的接到右头，学不完的接不上
    const pace = forecast(plan, plan.left, plan.due);
    const reach = pace?.late > 0 ? diffDays(TODAY, plan.due) / diffDays(TODAY, pace.date) : 1;
    const ok = lane + Math.round((all - lane) * reach);
    const from = nodeX + nodeW;
    wires.push({
      key: `g${plan.id}`,
      cls: 'ghost',
      w: thick(pitch),
      d: lanes(from, dueX, base, lane, ok, pitch),
    });
    if (ok < all) {
      const to = Math.round(from + (dueX - from) * 0.45);
      const h = Math.max(10, (all - ok) * pitch + 4);
      wires.push({
        key: `o${plan.id}`,
        color: PALE,
        w: thick(pitch),
        d: lanes(from, to, base, ok, all, pitch),
        end: { x: to, y: (laneY(ok) + laneY(all - 1)) / 2 - h / 2, h },
      });
    }
    const pinList = Array.from({ length: all }, (_, n) => laneY(n) - y);
    nodes.push({
      id: `p${plan.id}`,
      kind: 'stream',
      x: nodeX,
      y,
      w: nodeW,
      h,
      plan,
      planId: plan.id,
      pinList,
      used: lane,
      pitch,
    });
    nodes.push({
      id: `e${plan.id}`,
      kind: 'due',
      x: dueX,
      y: y + Math.max(0, (h - 106) / 2),
      w: dueW,
      h: Math.min(h, 106),
      plan,
      planId: plan.id,
      pace,
      late: ok < all ? plan.left * (1 - reach) : 0,
    });
    y += h + gap;
  }
  return { nodes, wires, unit: '一股 10 小时' };
}
