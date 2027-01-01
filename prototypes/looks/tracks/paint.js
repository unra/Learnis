// 时间轴的画笔：颜色、字、各种片段的画法。两套轨道（单计划、多计划）共用
import { fmt, store } from '../store.js';
import { sourceOf, ui } from './ui.js';

const css = getComputedStyle(document.documentElement);
const token = (name) => css.getPropertyValue(`--${name}`).trim();
export const C = Object.fromEntries(
  ['panel', 'lane', 'rest', 'void', 'field', 'line', 'edge', 'ink', 'ink2', 'clip', 'accent'].map(
    (name) => [name, token(name)],
  ),
);

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  w: lerp(a.w, b.w, t),
  h: lerp(a.h, b.h, t),
});
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const inside = (r, x, y) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

export function fill(ctx, color, x, y, w, h) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}
/** 对齐到像素的竖线、横线 */
export const vline = (ctx, color, x, y, h, w = 1) => fill(ctx, color, Math.round(x), y, w, h);
export const hline = (ctx, color, x, y, w, h = 1) => fill(ctx, color, x, Math.round(y), w, h);

const width = new Map();
/** 写字；给了 max 就截断。返回宽度 */
export function text(ctx, value, x, y, options = {}) {
  const { size = 12, weight = 400, color = C.ink, align = 'left', max } = options;
  ctx.font = `${weight} ${size}px Bahnschrift, "HarmonyOS Sans SC"`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  let out = String(value);
  const measure = (s) => {
    const k = `${ctx.font}${s}`;
    if (!width.has(k)) width.set(k, ctx.measureText(s).width);
    return width.get(k);
  };
  if (max !== undefined && measure(out) > max) {
    while (out && measure(`${out}…`) > max) out = out.slice(0, -1);
    if (!out) return 0;
    out += '…';
  }
  ctx.fillStyle = color;
  ctx.fillText(out, Math.round(x), Math.round(y));
  return measure(out);
}

/** 写一行会压过竖线的字：先让线在这里断开 */
export function overLine(ctx, value, x, y, line, options) {
  ctx.font = `${options.weight ?? 400} ${options.size}px Bahnschrift, "HarmonyOS Sans SC"`;
  if (x < line && x + ctx.measureText(value).width > line - 4)
    fill(ctx, C.void, line - 1, y - 13, 2, 18);
  text(ctx, value, x, y, options);
}

/** 斜线：额外学习 */
function hatch(ctx, r, color) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  for (let x = r.x - r.h; x < r.x + r.w; x += 5) {
    ctx.moveTo(x, r.y + r.h);
    ctx.lineTo(x + r.h, r.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** 虚线框：还差的时长 */
export function hollow(ctx, r, { color = C.ink2, dash = [4, 3], fillColor } = {}) {
  if (r.w < 1 || r.h < 1) return;
  if (fillColor) fill(ctx, fillColor, r.x, r.y, r.w, r.h);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash(dash);
  ctx.strokeRect(
    Math.round(r.x) + 0.5,
    Math.round(r.y) + 0.5,
    Math.max(1, Math.round(r.w) - 1),
    Math.max(1, Math.round(r.h) - 1),
  );
  ctx.restore();
}

/**
 * 一段学过的时间。
 * live 正在计时（实心黑），manual 补录（浅底实线框），其余是灰底；extra 加斜线。
 * minutes 给了就在下沿画刻度，每 5 分钟一格。
 */
export function clip(ctx, r, { live, manual, extra, minutes, selected }) {
  const box = { x: r.x, y: r.y, w: Math.max(1, r.w), h: Math.max(1, r.h) };
  fill(ctx, live ? C.ink : manual ? C.field : C.clip, box.x, box.y, box.w, box.h);
  // 缩到只剩两三个像素宽时画不出斜线，改用深一点的灰
  if (extra && box.w < 6) fill(ctx, live ? '#5d605f' : '#7f8281', box.x, box.y, box.w, box.h);
  else if (extra) hatch(ctx, box, live ? '#7d807f' : manual ? '#9b9e9d' : '#6a6d6c');
  if (manual && box.w > 3) {
    ctx.strokeStyle = C.ink2;
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x + 0.5, box.y + 0.5, box.w - 1, box.h - 1);
  }
  const step = minutes ? (box.w / minutes) * 5 : 0;
  if (step >= 3.4 && box.h > 26) {
    const color = live ? '#8f9291' : '#5d605f';
    for (let i = 1; i * step < box.w - 1; i += 1)
      vline(
        ctx,
        color,
        box.x + i * step,
        box.y + box.h - (i % 12 ? (i % 3 ? 3 : 6) : 10),
        i % 12 ? (i % 3 ? 3 : 6) : 10,
      );
  }
  if (selected) {
    ctx.strokeStyle = C.lane;
    ctx.lineWidth = 1;
    ctx.strokeRect(box.x + 2.5, box.y + 2.5, Math.max(1, box.w - 5), Math.max(1, box.h - 5));
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(box.x + 1, box.y + 1, Math.max(1, box.w - 2), Math.max(1, box.h - 2));
  }
}

/** 一条时长刻度：虚线框是目标，实心是已学，斜线是超出目标的 */
export function gauge(ctx, x, y, w, h, { target, studied, max, live }) {
  const px = (minutes) => Math.min(w, (minutes / max) * w);
  const done = Math.min(studied / 60, target || Infinity);
  if (target) hollow(ctx, { x, y, w: px(target), h }, { dash: [2, 2], color: '#6b6e6d' });
  if (studied) fill(ctx, live ? C.ink : '#6b6e6d', x, y, Math.max(1, px(done)), h);
  if (target && studied / 60 > target + 0.5)
    clip(ctx, { x: x + px(target) + 1, y, w: px(studied / 60) - px(target), h }, { extra: true });
}

/** 现在：时间轴上唯一有颜色的东西 */
export function playhead(ctx, x, top, bottom, label, day) {
  const at = Math.round(x);
  fill(ctx, C.accent, at - 1, top, 2, bottom - top);
  if (!label) return;
  // 月历里：旗子盖住今天那一格的日期，线落在今天的右边——左边是过去的，右边是还没到的
  if (day) {
    fill(ctx, C.accent, at - day + 1, top - 20, day, 20);
    text(ctx, label, at - day / 2 + 1, top - 7, { weight: 600, color: '#fff', align: 'center' });
    return;
  }
  ctx.font = '600 12px Bahnschrift, "HarmonyOS Sans SC"';
  const half = Math.ceil(ctx.measureText(label.replace(/\d/g, '0')).width / 2) + 6;
  ctx.fillStyle = C.accent;
  ctx.beginPath();
  ctx.moveTo(at - half, top - 17);
  ctx.lineTo(at + half, top - 17);
  ctx.lineTo(at + half, top - 4);
  ctx.lineTo(at + 1, top + 4);
  ctx.lineTo(at - 1, top + 4);
  ctx.lineTo(at - half, top - 4);
  ctx.fill();
  text(ctx, label, at, top - 5, { weight: 600, color: '#fff', align: 'center' });
}

/** 把某天某个计划的记录切成片段：过了目标的部分单独一段（额外学习） */
export function pieces(day, planId) {
  const entry = day.entries.find((e) => e.planId === planId);
  const goal = entry?.target || Infinity;
  let sum = (day.corrections.find((c) => c.planId === planId)?.seconds ?? 0) / 60;
  const { draft, sel } = ui;
  const list = day.sessions
    .filter((s) => s.planId === planId)
    .map((s) => (draft?.id === s.id ? { ...s, from: draft.from, to: draft.to } : s));
  if (draft && !draft.id && draft.date === day.date && draft.planId === planId)
    list.push({ ...draft, id: 'draft', source: 'manual' });
  return list
    .sort((a, b) => a.from - b.from)
    .flatMap((s) => {
      const length = s.to - s.from;
      const cut = clamp(goal - sum, 0, length);
      const base = {
        session: s,
        live: s.open && store.timer().since !== null ? true : s.open,
        manual: sourceOf(s) === 'manual',
        selected: sel.type === 'session' && sel.id === s.id,
      };
      const parts = [];
      if (cut > 0.01) parts.push({ ...base, from: s.from, to: s.from + cut, at: sum });
      if (length - cut > 0.01)
        parts.push({ ...base, from: s.from + cut, to: s.to, at: sum + cut, extra: true });
      sum += length;
      return parts;
    });
}

/** 片段里的字：起止、时长、备注，放得下多少写多少 */
export function words(ctx, r, p, left) {
  const x = Math.max(r.x, left) + 7;
  const max = r.x + r.w - x - 5;
  if (max < 20) return;
  const s = p.session;
  const color = p.live ? '#fff' : C.ink;
  const middle = r.y + r.h / 2 + 4;
  const low = r.h < 30;
  const length = p.to - p.from;
  if (p.extra) {
    // 斜线上的字垫一块底
    const long = `额外 ${lengthText(length)}`;
    const label =
      !low && fits(ctx, long, max) ? long : fits(ctx, fmt.hm(length), max) ? fmt.hm(length) : '';
    if (!label) return;
    const y = low ? middle : r.y + 17;
    fill(ctx, p.live ? C.ink : C.clip, x - 3, y - 12, ctx.measureText(label).width + 6, 16);
    text(ctx, label, x, y, { color });
  } else if (low) text(ctx, fmt.hm(length), x, middle, { size: 11.5, color, max });
  else {
    const range = `${fmt.time(s.from)}–${fmt.time(s.to)}`;
    const wide = fits(ctx, range, max + 2, 600);
    text(ctx, wide ? range : fmt.hm(s.to - s.from), x, r.y + 17, {
      weight: 600,
      color,
      max: max + 2,
    });
    if (!wide) return;
    const total = s.to - s.from;
    const full = lengthText(total);
    if (r.h > 34)
      text(ctx, fits(ctx, full, max) ? full : fmt.hm(total), x, r.y + 33, { color, max });
    if (r.h > 62 && s.note) text(ctx, s.note, x, r.y + 49, { color, max });
  }
}
export function fits(ctx, value, max, weight = 400) {
  ctx.font = `${weight} 12px Bahnschrift, "HarmonyOS Sans SC"`;
  return ctx.measureText(value).width <= max;
}

/** 还差的时长：虚线框。框太窄就把字写在后面，那里本来就是空的 */
export function remaining(ctx, r, minutes, options = {}) {
  hollow(ctx, r, options);
  const value = lengthText(minutes);
  const [a, b] = [r.y + 17, r.y + 33];
  const inside = r.h < 34 ? fits(ctx, `还差 ${value}`, r.w - 14) : fits(ctx, value, r.w - 14, 600);
  if (r.h < 34)
    return void text(ctx, `还差 ${value}`, inside ? r.x + 8 : r.x + r.w + 7, r.y + r.h / 2 + 4);
  const x = inside ? r.x + 8 : r.x + r.w + 7;
  if (!inside && options.fillColor) fill(ctx, C.lane, x - 3, a - 12, 76, 32);
  text(ctx, '还差', x, a, { color: C.ink2 });
  text(ctx, value, x, b, { weight: 600 });
}

export const md = (date) => {
  const [, m, d] = date.split('-').map(Number);
  return `${m}月${d}日`;
};
/** 比期限早还是晚 */
export const lateText = (days) =>
  days > 0 ? `晚 ${days} 天` : days < 0 ? `早 ${-days} 天` : '刚好在期限';

/** 刻度尺用的时间间隔：分钟 */
const STEPS = [1, 5, 10, 15, 30, 60, 120, 180, 360];
/** 每格至少 min 像素时，该隔多少分钟写一个数 */
export const stepFor = (ppm, min = 52) => STEPS.find((s) => s * ppm >= min) ?? 720;

export const lengthText = (minutes) => fmt.minutes(Math.max(0, minutes));

/** 左边一列里的一格：名称、时长刻度、已学 / 目标。两套轨道一个样子 */
export function headCard(ctx, { y, h, head }, row) {
  const { title, sub, studied, target, max, note, live, hours, titleMax } = row;
  const right = head - 12;
  const top = y + (h < 62 ? 17 : 20);
  const bar = y + (h < 62 ? 23 : 31);
  const named = text(ctx, title, 14, top, {
    size: 13,
    weight: 600,
    max: titleMax ?? right - 14,
  });
  if (sub && h >= 50)
    text(ctx, sub, 14 + named + 8, top, { color: C.ink2, max: right - named - 22 });
  if (h < 50) return void text(ctx, note ?? sub ?? '', 14 + named + 10, top, { color: C.ink2 });
  if (!target && !studied) return void text(ctx, note ?? '', 14, y + 40, { color: C.ink2 });
  if (target) gauge(ctx, 14, bar, head - 28, 6, { studied, target, max, live });
  const show = (minutes) => (hours ? fmt.hours(minutes) : fmt.hm(minutes));
  const line = Math.min(y + 54, y + h - 7);
  const x = 14 + text(ctx, show(studied / 60), 14, line, { size: 13, weight: 600 });
  text(ctx, ` / ${show(target)}${hours ? ' 小时' : ''}`, x, line, { color: C.ink2 });
  if (note) text(ctx, note, right, line, { align: 'right' });
}
/** 这一天算学得怎么样，写给左边一列 */
export function verdict(entry, date) {
  if (!entry?.target) return '休息日';
  if (entry.extra > 30) return `额外 ${lengthText(entry.extra / 60)}`;
  if (entry.left <= 30) return '达标';
  return date > store.today ? '' : `差 ${lengthText(entry.left / 60)}`;
}
