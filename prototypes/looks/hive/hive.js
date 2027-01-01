// 一天放大以后的样子：计时器里一小格一分钟，月历里一圈三十小格是一天的目标。
// 小格平顶朝上（比地图上的格子转了 30 度），拼起来正好又是一个尖角朝上的大格。
import { spiral, steps, xOf, yOf } from './hex.js';

/** 平顶六边形，size 是对边的距离 */
function traceFlat(ctx, x, y, size) {
  const [half, tip] = [size / 2, size / Math.sqrt(3)];
  ctx.moveTo(x - tip, y);
  ctx.lineTo(x - tip / 2, y - half);
  ctx.lineTo(x + tip / 2, y - half);
  ctx.lineTo(x + tip, y);
  ctx.lineTo(x + tip / 2, y + half);
  ctx.lineTo(x - tip / 2, y + half);
  ctx.closePath();
}
/** 横竖对调就成了平顶的排法 */
const flat = ([q, r]) => ({ x: yOf(r), y: xOf(q, r), ring: steps(q, r) });
const SPOTS = spiral(1000).map(flat);

function paint(ctx, cells, cx, cy, unit, size, style, stroke) {
  if (!cells.length) return;
  ctx.beginPath();
  for (const c of cells) traceFlat(ctx, cx + c.x * unit, cy + c.y * unit, size);
  if (stroke) {
    ctx.strokeStyle = style;
    ctx.lineWidth = stroke;
    ctx.stroke();
  } else {
    ctx.fillStyle = style;
    ctx.fill();
  }
}

/**
 * 今天这一格：从中心往外一圈圈填，一小格一分钟。
 * parts 是每段学习的分钟数（依次换两种深浅），current 表示最外面那格正在填。
 */
export function drawMinutes(ctx, ink, { cx, cy, unit, studied, target, parts, running }) {
  const done = Math.floor(studied / 60);
  const size = unit - Math.max(1, unit * 0.1);
  const goal = SPOTS.slice(0, target || 60); // 没有目标时先空出一小时的位置
  paint(ctx, goal.slice(done), cx, cy, unit, size, ink.blank);
  paint(ctx, goal.slice(done), cx, cy, unit, size, ink.line, 0.75);
  let from = 0;
  const tones = [ink.level[4], ink.level[3]];
  const edges = [];
  parts.forEach((minutes, i) => {
    const to = Math.min(done, Math.round(from + minutes));
    edges.push([Math.round(from), to, tones[i % 2]]);
    from += minutes;
  });
  if (from < done) edges.push([Math.round(from), done, ink.level[2]]);
  for (const [a, b, tone] of edges) {
    paint(ctx, SPOTS.slice(a, Math.min(b, target || b)), cx, cy, unit, size, tone);
    // 超过目标的长到外面去，用最深的颜色
    if (b > target && target)
      paint(ctx, SPOTS.slice(Math.max(a, target), b), cx, cy, unit, size, ink.level[5]);
  }
  if (!running) return;
  // 正在学的这一分钟：按秒从下往上填
  const spot = SPOTS[done];
  if (!spot) return;
  const [x, y, k] = [cx + spot.x * unit, cy + spot.y * unit, (studied % 60) / 60];
  paint(ctx, [spot], cx, cy, unit, size, ink.blank);
  ctx.save();
  ctx.beginPath();
  traceFlat(ctx, x, y, size);
  ctx.clip();
  ctx.fillStyle = ink.now;
  ctx.fillRect(x - unit, y + size / 2 - size * k, unit * 2, size);
  ctx.restore();
  paint(ctx, [spot], cx, cy, unit, size, ink.now, 1.5);
}

/** 放得下 count 小格的大格有多高多宽（单位是小格） */
export function extent(count) {
  const ring = SPOTS[Math.min(SPOTS.length, Math.max(1, count)) - 1].ring;
  return { ring, width: ring * 2 * 0.866 + 1.16, height: ring * 2 + 1 };
}

// ---------- 月历里的一天 ----------
/** 中间七格留给日期，外面两圈 12 + 18 = 30 格是当天的目标 */
const WREATH = SPOTS.filter((c) => c.ring === 2 || c.ring === 3).map((c) => ({
  ...c,
  angle: (Math.atan2(c.x, -c.y) / Math.PI / 2 + 1) % 1,
}));
const inner = WREATH.filter((c) => c.ring === 2).sort((a, b) => a.angle - b.angle);
const outer = WREATH.filter((c) => c.ring === 3).sort((a, b) => a.angle - b.angle);
const around = [...WREATH].sort((a, b) => a.angle - b.angle || a.ring - b.ring);

/**
 * 每个计划固定占一段弧，长短按平时每天的量分，位置每天都一样，所以看位置就知道是谁。
 * 只有一个计划时整圈都是它的：先里圈后外圈。
 */
export function sectors(plans) {
  if (plans.length === 1) return new Map([[plans[0].id, [...inner, ...outer]]]);
  const all = plans.reduce((sum, p) => sum + p.daily, 0);
  let [used, from] = [0, 0];
  const start = Math.round(around.length / 2);
  return new Map(
    plans.map((p) => {
      used += p.daily;
      const to = Math.round((used / all) * around.length);
      const list = [];
      for (let i = from; i < to; i++) list.push(around[(start + i) % around.length]);
      from = to;
      // 同一段里先填里圈
      return [p.id, list.sort((a, b) => a.ring - b.ring)];
    }),
  );
}

/** 一天的一圈：rows 是 [{ planId, target（分钟）, studied（秒）, tone, faded }] */
export function drawWreath(ctx, ink, spots, rows, { x, y, size, faded, today, ahead }) {
  const unit = size * 0.149;
  const small = unit - Math.max(0.8, unit * 0.1);
  for (const row of rows) {
    const cells = spots.get(row.planId);
    if (!cells || (!row.target && !row.studied)) continue;
    const ratio = row.studied / 60 / (row.target || 150);
    const fill = Math.min(cells.length, Math.round(ratio * cells.length));
    const more = Math.min(cells.length, Math.round((ratio - 1) * cells.length));
    ctx.globalAlpha = faded || row.faded ? 0.28 : 1;
    if (row.target && fill < cells.length) {
      if (!ahead) paint(ctx, cells.slice(fill), x, y, unit, small, ink.sea);
      paint(ctx, cells.slice(fill), x, y, unit, small, ink.line, 0.75);
    }
    paint(ctx, cells.slice(0, fill), x, y, unit, small, today ? ink.now : row.tone);
    if (more > 0) paint(ctx, cells.slice(0, more), x, y, unit, small, ink.level[5]);
  }
  ctx.globalAlpha = 1;
}
