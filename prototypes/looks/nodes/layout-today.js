// 「今天」的自动排版：学习记录排在上面，时间落下来拐弯，汇进右边的接口。
// 一股线 = 5 分钟。返回 { nodes, wires }，坐标是画布像素。
import { addDays, diffDays, store, TODAY } from '../store.js';
import { lanes, strand } from './cable.js';
import { COLORS, colorOf, nextStudyDays, PALE, single } from './ui.js';

export const UNIT = 5;
/** 股距 → 线宽，都落在整像素上 */
export const thick = (pitch) => (pitch >= 5 ? pitch - 2 : pitch >= 3 ? pitch - 1 : pitch * 0.6);
const MARGIN = 24;

/** 这一天、这个计划：每段记录占哪几股。正在走的那段只算满的，剩下不满的一股由界面每秒画长一点 */
function share(entry, day) {
  let sum = 0;
  const fix = day.corrections.find((c) => c.planId === entry.planId)?.seconds ?? 0;
  const cap = entry.studied / 60;
  const mine = day.sessions.filter((s) => s.planId === entry.planId);
  // 手动修正排在正在走的那段前面，最上面那股永远是正在长的
  if (fix > 0)
    mine.splice(mine.at(-1)?.open ? -1 : mine.length, 0, {
      id: `fix${entry.planId}`,
      from: 0,
      to: fix / 60,
      fix,
      plan: entry.plan,
    });
  return mine.map((s) => {
    const from = Math.min(Math.round(sum / UNIT), Math.round(cap / UNIT));
    sum += s.to - s.from;
    const end = Math.min(sum, cap) / UNIT;
    return { s, from, to: Math.max(from, s.open ? Math.floor(end) : Math.round(end)) };
  });
}

/** 今天的图 */
export function todayGraph(date, W, H, folded, split) {
  const day = store.day(date);
  const small = W < 800;
  const entries = day.entries;
  const rows = entries.map((e) => {
    const parts = share(e, day);
    const used = Math.max(0, ...parts.map((p) => p.to + (p.s.open ? 1 : 0)));
    const pins = Math.ceil(e.target / UNIT);
    return { e, parts, pins, used, total: Math.max(pins, used) + (used > pins && pins ? 2 : 0) };
  });
  const sources = [
    ...day.sessions.filter((s) => s.open || s.to - s.from >= 1), // 不到 1 分钟的不画
    ...rows.flatMap((r) => r.parts.filter((p) => p.s.fix).map((p) => p.s)),
  ];
  const patch = patchSources(date, day);
  const patchH = patch.length ? patch.length * (single ? 50 : 32) + 66 : 0;

  // ---------- 横向：右边的节点多宽，左边留给记录 ----------
  const stageW = small ? 204 : 252;
  const dayW = single ? (small ? 150 : 176) : small ? 232 : 264;
  const gap = small ? 30 : 52;
  const staged = single && entries[0]?.plan.stages.length > 1;
  const nodeX = W - MARGIN - dayW - (staged ? stageW + gap : 0);
  const room = nodeX - MARGIN - 18;

  // ---------- 纵向：股距能多宽就多宽 ----------
  const top = small ? 10 : 18;
  const sourceH = 42;
  const first = top + sourceH + (small ? 12 : 30);
  const bottom = H - patchH - (small ? 10 : 20);
  const lowest = small || H < 560 ? 62 : 84;
  const gapY = small ? 8 : 14;
  const height = (r, p) =>
    r.pins || r.used
      ? Math.max(r.total * p + (single ? 76 : 18), single ? 150 : lowest)
      : single
        ? 96
        : 30;
  const sourceW = (count, p, least) => Math.max(least, count * p + 14);
  const counts = sources.map((s) => {
    const part = rows.flatMap((r) => r.parts).find((p) => p.s.id === s.id);
    return part ? part.to - part.from + (s.open ? 1 : 0) : 0;
  });
  let pitch = single ? Math.max(7, Math.round(H / 90)) : Math.max(4, Math.floor(H / 140));
  let least = 96;
  const fits = () =>
    first + rows.reduce((sum, r) => sum + height(r, pitch) + gapY, -gapY) <= bottom &&
    counts.reduce((sum, c) => sum + sourceW(c, pitch, least) + 10, -10) <= room;
  while (!fits() && pitch > 2) {
    if (least > 52) least -= 11;
    else {
      pitch -= 1;
      least = 96;
    }
  }

  const nodes = [];
  const wires = [];
  const half = thick(pitch) % 2 ? 0.5 : 0;

  // ---------- 上面一排：学习记录 ----------
  const spare = room - counts.reduce((sum, c) => sum + sourceW(c, pitch, least), 0);
  const space = Math.min(single ? 40 : 30, Math.max(6, spare / Math.max(1, sources.length)));
  const at = new Map();
  let x = MARGIN;
  sources.forEach((s, i) => {
    const w = sourceW(counts[i], pitch, least);
    nodes.push({ id: `s${s.id}`, kind: s.fix ? 'fix' : 'session', x, y: top, w, h: sourceH, s });
    at.set(s.id, x + w / 2);
    x += w + space;
  });

  // ---------- 每个计划一行：接口、暗着的股、接进来的股 ----------
  const all = rows.reduce((sum, r) => sum + height(r, pitch) + gapY, -gapY);
  let y = first + Math.max(0, Math.min((bottom - first - all) / 2, single ? 60 : 26));
  for (const row of rows) {
    const { e, parts, pins, used, total } = row;
    const h = height(row, pitch);
    const base =
      Math.round(single ? y + h - 38 : y + h / 2 + (total * pitch) / 2 - pitch / 2) + half;
    /** 第几股在哪个高度；超出目标的往上让开两股 */
    const laneY = (lane) => base - (lane + (pins && lane >= pins ? 2 : 0)) * pitch;
    const color = colorOf(e.planId);
    const sockets = { pins, used, pitch, top: laneY(total ? Math.max(pins, used) - 1 : 0) - y };
    const pinList = Array.from({ length: Math.max(pins, used) }, (_, i) => laneY(i) - y);
    nodes.push({
      id: single ? 'day' : `p${e.planId}`,
      kind: single ? 'day' : 'plan',
      x: nodeX,
      y,
      w: dayW,
      h,
      e,
      day,
      sockets,
      pinList,
      color,
      marks: single && marks(e, day, pinList, pins, used, h),
    });
    if (pins)
      wires.push({
        key: `g${e.planId}`,
        cls: 'ghost',
        w: thick(pitch),
        d: lanes(MARGIN, nodeX, base, 0, pins, pitch),
      });
    for (const { s, from, to } of parts) {
      const last = to + (s.open ? 1 : 0);
      if (last === from || !at.has(s.id)) continue;
      const topLane = last - 1;
      const right = Math.round(at.get(s.id) + ((last - from) * pitch) / 2 - pitch / 2) + half;
      const points = [
        [right, top + sourceH],
        [right, laneY(topLane)],
        [nodeX, laneY(topLane)],
      ];
      const r = single ? 18 : 10;
      const offset = (lane) => laneY(lane) - laneY(topLane);
      const one = (lane) => strand(points, offset(lane), r);
      const live = s.open && date === TODAY;
      const tint = live && single ? COLORS[1] : color;
      wires.push({
        key: `h${s.id}`,
        cls: 'halo',
        w: offset(from) + pitch + 4,
        d: strand(points, offset(from) / 2, r),
      });
      wires.push({
        key: `c${s.id}`,
        node: `s${s.id}`,
        cls: live ? 'live' : '',
        color: tint,
        w: thick(pitch),
        d: Array.from({ length: to - from }, (_, i) => one(from + i)).join(''),
      });
      // 正在长的那一股：画到头就是又学满 5 分钟
      if (s.open) {
        wires.push({ key: `b${s.id}`, cls: 'seed', color: tint, w: thick(pitch), d: one(to) });
        wires.push({
          key: `n${s.id}`,
          cls: 'grow',
          color: tint,
          w: thick(pitch),
          d: one(to),
          plan: e.planId,
        });
      }
    }

    // ---------- 单计划：今天的时间接着流进阶段 ----------
    if (staged) {
      const sx = nodeX + dayW + gap;
      if (used)
        wires.push({
          key: 'out',
          color: PALE,
          w: thick(pitch),
          d: Array.from({ length: used }, (_, i) =>
            lanes(nodeX + dayW, sx, laneY(i), 0, 1, 1),
          ).join(''),
        });
      stages(nodes, wires, date, sx, stageW, {
        y,
        h,
        top,
        bottom: patch.length ? H - (small ? 62 : 74) : H - (small ? 10 : 20),
        pinList: Array.from({ length: used }, (_, i) => laneY(i) - y),
        pitch,
        folded,
      });
    }
    y += h + gapY;
  }
  if (patch.length) patchRow(nodes, wires, patch, date, W, H, split);
  return { nodes, wires, unit: '一股 5 分钟' };
}

/** 单计划：已学、还差、额外学习写在各自那几股的旁边 */
function marks(e, day, list, pins, used, h) {
  const mid = (a, b) => (list[a] + list[b - 1]) / 2;
  const out = [];
  if (used > pins && pins) out.push({ name: '额外学习', value: e.extra / 60, y: mid(pins, used) });
  if (used < pins)
    out.push({
      name: day.date < TODAY ? '差' : day.date > TODAY ? '安排' : '还差',
      value: Math.ceil(e.target - e.studied / 60),
      y: mid(used, pins),
    });
  if (used || !pins)
    out.push({
      name: '已学',
      value: e.studied / 60,
      y: used ? mid(0, used) : h / 2 + 12,
      big: true,
    });
  // 靠得太近就往两边让开，不出节点
  out.forEach((m, i) => (m.y = Math.max(m.y, i ? out[i - 1].y + 36 : 46)));
  for (let i = out.length - 1; i >= 0; i -= 1)
    out[i].y = Math.min(out[i].y, i < out.length - 1 ? out[i + 1].y - 36 : h - 54);
  return out;
}

/** 右边一列阶段：做完的在上，正在做的接着今天的线，后面的在下 */
function stages(nodes, wires, date, x, w, { y, h, top, bottom, pinList, pitch, folded }) {
  const plan = store.plans()[0];
  const list = plan.stages;
  const i = Math.max(
    0,
    list.findLastIndex((s) => s.start && s.start <= date),
  );
  const mini = 42;
  const open = Math.max(h, Math.min(262, bottom - y - mini - 20));
  const put = (stage, at, height, more) =>
    nodes.push({
      id: `st${stage.id}`,
      kind: 'stage',
      x,
      y: at,
      w,
      h: height,
      stage,
      plan,
      ...more,
    });
  const link = (a, b, cls) =>
    wires.push({
      key: `l${a}`,
      cls,
      color: PALE,
      w: 2,
      d: `M${x + 26} ${a}V${b}M${x + 30} ${a}V${b}M${x + 34} ${a}V${b}`,
    });
  put(list[i], y, open, { main: true, pinList, pitch });
  if (list[i - 1]) {
    put(list[i - 1], top, mini);
    link(top + mini, y, '');
  }
  if (list[i + 1]) {
    const at = y + open + 20;
    put(list[i + 1], at, mini);
    link(y + open, at, 'ghost');
  }
}

/** 这一天要在下面那排接线的：没学够的，和已经安排到别处去的 */
function patchSources(date, day) {
  const pending = store.pending().filter((p) => date === TODAY || p.date === date);
  const settled = [];
  const seen = new Set();
  const look = date === TODAY ? [-5, -4, -3, -2, -1].map((n) => addDays(TODAY, n)) : [date];
  for (const d of look)
    for (const a of (d === date ? day : store.day(d)).adjustments)
      if (!seen.has(a.id) && (date !== TODAY || a.items.some((i) => i.date > TODAY))) {
        seen.add(a.id);
        settled.push({ adjustment: a, planId: a.planId, date: a.from });
      }
  return [
    ...pending.map((item) => ({ item, planId: item.planId, date: item.date })),
    ...settled,
  ].slice(0, 3);
}

/** 最下面一排：左边是悬着的线头，右边是后面的日子，接上就是调入 */
function patchRow(nodes, wires, patch, date, W, H, split) {
  const PITCH = 3;
  const rowH = single ? 50 : 32;
  const bottom = H - (W < 800 ? 10 : 18);
  const dayY = bottom - 40;
  const startY = dayY - 20 - patch.length * rowH;
  const sourceW = single ? 290 : 366;
  const right = W - MARGIN;
  const dates = new Set();
  for (const p of patch)
    if (p.item || date === TODAY) nextStudyDays(p.planId, 5).forEach((d) => dates.add(d));
    else p.adjustment.items.forEach((i) => dates.add(i.date));
  const columns = [...dates].sort().slice(0, W < 800 ? 5 : 6);
  const from = MARGIN + sourceW + (single ? 30 : 44);
  const step = Math.min(112, (right - from + 8) / columns.length);
  const slot = new Map(columns.map((d) => [d, 0]));
  columns.forEach((date, i) =>
    nodes.push({
      id: `d${date}`,
      kind: 'target',
      x: from + i * step,
      y: dayY,
      w: step - 8,
      h: 40,
      date,
    }),
  );
  patch.forEach((p, n) => {
    const y = startY + n * rowH;
    const h = rowH - (single ? 8 : 6);
    const minutes = p.item?.minutes ?? p.adjustment.items.reduce((sum, i) => sum + i.minutes, 0);
    const count = Math.ceil(minutes / UNIT);
    const id = p.item ? `m${p.item.id}` : `a${p.adjustment.id}`;
    nodes.push({ id, kind: 'loose', x: MARGIN, y, w: sourceW, h, ...p, minutes, count });
    const draft = p.item && split?.id === p.item.id ? split.items : null;
    const items = draft
      ? Object.entries(draft).map(([date, m]) => ({ date, minutes: m }))
      : (p.adjustment?.items ?? []);
    const low = Math.round(y + h / 2 + ((count - 1) * PITCH) / 2);
    const color = single ? PALE : COLORS[p.planId];
    let lane = 0;
    for (const { date, minutes: m } of [...items].sort((a, b) => diffDays(b.date, a.date))) {
      const node = nodes.find((it) => it.id === `d${date}`);
      const need = Math.max(1, Math.round(m / UNIT));
      if (!node || !m) continue;
      const x = Math.round(node.x + 14 + slot.get(date) * PITCH);
      slot.set(date, slot.get(date) + need + 2);
      const points = [
        [MARGIN + sourceW, low - lane * PITCH],
        [x, low - lane * PITCH],
        [x, dayY],
      ];
      wires.push({
        key: `w${id}${date}`,
        cls: 'halo',
        w: need * PITCH + 4,
        d: strand(points, (-(need - 1) * PITCH) / 2, 8),
      });
      wires.push({
        key: `v${id}${date}`,
        color,
        w: 2,
        d: Array.from({ length: need }, (_, i) => strand(points, -i * PITCH, 8)).join(''),
      });
      lane += need;
    }
    const loose = draft
      ? minutes - items.reduce((sum, i) => sum + i.minutes, 0)
      : p.item
        ? minutes
        : 0;
    if (loose > 0) {
      const left = Math.max(1, Math.round(loose / UNIT));
      wires.push({
        key: `o${id}`,
        cls: 'loose',
        color,
        w: 2,
        d: lanes(MARGIN + sourceW, MARGIN + sourceW + 22, low - lane * PITCH, 0, left, PITCH),
        plug: {
          item: p.item,
          x: MARGIN + sourceW + 20,
          y: low - (lane + left - 1) * PITCH - 4,
          h: left * PITCH + 6,
          from: [MARGIN + sourceW, low - lane * PITCH],
          count: left,
          color,
        },
      });
    }
  });
}
