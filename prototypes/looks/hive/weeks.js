// 月历：同一种格子按周重排，一行一周，隔行错开半格，能一直往上往下滚。
// 没有要学的日子是水面，两个月之间是一条界线。
import { addDays, diffDays, fmt, store, weekdayOf } from '../store.js';
import { NUMBER, sizeCanvas } from './chart.js';
import { drawWreath } from './hive.js';
import { AROUND, cellAt, EDGES, ROW, TIP, trace } from './hex.js';

const monthOf = (date) => date.slice(0, 7);
const ORIGIN = addDays('2026-01-01', -weekdayOf('2026-01-01')); // 第 0 行的周一
const rowOf = (date) => Math.floor(diffDays(ORIGIN, date) / 7);
const dateAt = (col, row) => addDays(ORIGIN, row * 7 + col);

export function createWeeks(canvas, ink) {
  const view = { y: 0, width: 0, height: 0, s: 100, left: 0 };
  const head = 26;
  let look = {};
  let queued = 0;
  let moving = 0;
  const px = (col, row) => view.left + (col + (row & 1 ? 1 : 0.5)) * view.s;
  const py = (row) => head + (view.height - head) / 2 + (row * ROW - view.y) * view.s;

  const landOf = (date) => {
    const day = store.day(date);
    return day.target || day.studied ? day : null;
  };

  function draw() {
    const { width, height, s } = view;
    const ctx = sizeCanvas(canvas, width, height);
    ctx.fillStyle = ink.sea;
    ctx.fillRect(0, 0, width, height);
    const rows = [];
    const reach = (height - head) / 2 / s / ROW + 1;
    for (let r = Math.floor(view.y / ROW - reach); r <= view.y / ROW + reach; r++) rows.push(r);
    const days = rows.flatMap((row) =>
      Array.from({ length: 7 }, (_, col) => {
        const date = dateAt(col, row);
        return { date, col, row, x: px(col, row), y: py(row), day: landOf(date) };
      }),
    );
    const land = days.filter((d) => d.day);
    const near = new Map(days.map((d) => [d.row * 8 + d.col, d]));
    const neighbor = (d, [a, b]) => {
      // 轴坐标转回「第几列」：隔行错半格
      const shift = b === 0 ? a : d.row & 1 ? a + (b > 0 ? 1 : 0) : a + (b > 0 ? 0 : -1);
      const col = d.col + shift;
      return col < 0 || col > 6 ? null : near.get((d.row + b) * 8 + col);
    };
    // 浅水
    for (const [grow, style] of [
      [0.5, ink.shore[2]],
      [0.26, ink.shore[1]],
    ]) {
      ctx.beginPath();
      for (const d of land) trace(ctx, d.x, d.y, s * (1 + grow));
      ctx.fillStyle = style;
      ctx.fill();
    }
    const size = s - Math.max(2, s * 0.03);
    for (const other of [true, false]) {
      ctx.beginPath();
      for (const d of land)
        if ((monthOf(d.date) !== look.month) === other) trace(ctx, d.x, d.y, size);
      ctx.fillStyle = other ? ink.shore[2] : ink.blank;
      ctx.fill();
      ctx.strokeStyle = ink.line;
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const d of days) drawDay(ctx, d);
    // 月界
    ctx.beginPath();
    for (const d of days)
      AROUND.forEach((step, i) => {
        const o = neighbor(d, step);
        if (!o || monthOf(o.date) <= monthOf(d.date)) return;
        const [x0, y0, x1, y1] = EDGES[i];
        ctx.moveTo(d.x + x0 * s, d.y + y0 * s);
        ctx.lineTo(d.x + x1 * s, d.y + y1 * s);
      });
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = ink.sea;
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = ink.text;
    ctx.lineWidth = 2;
    ctx.stroke();
    for (const [date, line] of [
      [look.hover, 1],
      [look.date, 2.25],
    ]) {
      const d = days.find((it) => it.date === date);
      if (!d) continue;
      ctx.beginPath();
      trace(ctx, d.x, d.y, size + 1);
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = line;
      ctx.stroke();
    }
    drawMargin(ctx, rows);
    if (flight) drawFlight(ctx);
  }

  /** 刚从地图切过来：格子从领地上飞到各自的星期，到位后月历显出来 */
  let flight = null;
  function drawFlight(ctx) {
    const k = Math.min(1, (performance.now() - flight.start) / 340);
    const e = 1 - (1 - k) ** 3;
    ctx.fillStyle = ink.sea;
    ctx.globalAlpha = 1 - k ** 2;
    ctx.fillRect(0, 0, view.width, view.height);
    ctx.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
    const many = look.spots.size > 1;
    for (const c of flight.cells) {
      const to = api.spot(c.date);
      const end = view.s * (many ? 0.4 : 0.97);
      ctx.beginPath();
      trace(ctx, c.x + (to.x - c.x) * e, c.y + (to.y - c.y) * e, c.size + (end - c.size) * e - 1.5);
      ctx.fillStyle = c.kind === 'now' ? ink.now : c.level ? ink.level[c.level - 1] : ink.blank;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (k === 1) flight = null;
    api.redraw();
  }

  function drawDay(ctx, { date, x, y, day }) {
    const { s } = view;
    const faded = monthOf(date) !== look.month;
    const today = date === store.today;
    const number = Number(date.slice(8));
    const big = Math.max(12, s * 0.15);
    if (!day) {
      ctx.fillStyle = ink.soft;
      ctx.globalAlpha = faded ? 0.45 : 0.9;
      ctx.font = `${big}px ${NUMBER}`;
      ctx.fillText(number, x, y + big * 0.36);
      ctx.globalAlpha = 1;
      return;
    }
    const rows = day.entries
      .filter((e) => look.spots.has(e.planId))
      .map((e) => ({
        ...e,
        tone: look.tones.get(e.planId),
        faded: look.planId && look.planId !== e.planId,
      }));
    drawWreath(ctx, ink, look.spots, rows, {
      x,
      y,
      size: s,
      faded,
      today,
      ahead: date > store.today,
    });
    const only = look.planId ? rows.filter((r) => r.planId === look.planId) : rows;
    const studied = only.reduce((sum, r) => sum + r.studied, 0) / 60;
    const target = only.reduce((sum, r) => sum + r.target, 0);
    const past = date <= store.today;
    ctx.globalAlpha = faded ? 0.55 : 1;
    ctx.fillStyle = today ? ink.now : ink.text;
    ctx.font = `600 ${big}px ${NUMBER}`;
    ctx.fillText(number, x, y - s * 0.005);
    ctx.fillStyle = past ? ink.text : ink.soft;
    ctx.font = `${Math.max(10, s * 0.108)}px ${NUMBER}`;
    const time = past ? studied : target;
    if (time || target) ctx.fillText(fmt.hm(time), x, y + s * 0.125);
    // 调入是朝下的三角，调出朝上
    const move = only.reduce((sum, r) => sum + r.incoming - r.outgoing, 0);
    if (move) {
      const [t, w, sign] = [y - s * 0.19, s * 0.035, move > 0 ? 1 : -1];
      ctx.beginPath();
      ctx.moveTo(x - w, t - w * 0.6 * sign);
      ctx.lineTo(x + w, t - w * 0.6 * sign);
      ctx.lineTo(x, t + w * 0.9 * sign);
      ctx.closePath();
      ctx.fillStyle = ink.text;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** 右边每周合计，左边月份，顶上星期 */
  function drawMargin(ctx, rows) {
    const { s, width, left } = view;
    ctx.textAlign = 'left';
    for (const row of rows) {
      const week = Array.from({ length: 7 }, (_, col) => dateAt(col, row));
      const inside = week.filter((d) => monthOf(d) === look.month);
      if (!inside.length) continue;
      const sum = (pick) => inside.reduce((n, d) => n + pick(store.day(d)), 0);
      const of = (day, key) =>
        look.planId ? (day.entries.find((e) => e.planId === look.planId)?.[key] ?? 0) : day[key];
      const [studied, target] = [sum((d) => of(d, 'studied')) / 60, sum((d) => of(d, 'target'))];
      if (!studied && !target) continue;
      const [x, y] = [left + 7.5 * s + 14, py(row)];
      ctx.fillStyle = studied ? ink.text : ink.soft;
      ctx.font = `600 13px ${NUMBER}`;
      ctx.fillText(fmt.hours(studied), x, y);
      ctx.fillStyle = ink.soft;
      ctx.font = `11px ${NUMBER}`;
      ctx.fillText(`/ ${fmt.hours(target)}`, x, y + 15);
    }
    ctx.fillStyle = ink.sea;
    ctx.fillRect(0, 0, width, head);
    ctx.fillStyle = ink.soft;
    ctx.font = `12px ${NUMBER}`;
    ctx.fillText('一周', left + 7.5 * s + 14, 17);
    ctx.textAlign = 'center';
    for (let i = 0; i < 7; i++) ctx.fillText(`周${'一二三四五六日'[i]}`, left + (i + 0.75) * s, 17);
    ctx.fillStyle = ink.line;
    ctx.fillRect(0, head - 1, width, 1);
  }

  const middle = (month) => {
    const from = rowOf(`${month}-01`);
    const next = month.endsWith('12')
      ? `${Number(month.slice(0, 4)) + 1}-01-01`
      : `${month.slice(0, 5)}${String(Number(month.slice(5)) + 1).padStart(2, '0')}-01`;
    return ((from + rowOf(addDays(next, -1))) / 2) * ROW;
  };

  const api = {
    view,
    redraw() {
      queued ||= requestAnimationFrame(() => {
        queued = 0;
        if (view.width && look.month) draw();
      });
    },
    setLook(next) {
      look = next;
      api.redraw();
    },
    resize(width, height) {
      // 宽度装下 7.5 格和一周合计，高度至少看得到五行
      const s = Math.min((width - 76 - 24) / 7.5, (height - head - 16) / (4 * ROW + TIP * 2));
      const left = Math.max(12, (width - 76 - s * 7.5) / 2);
      Object.assign(view, { width, height, s, left });
      api.redraw();
    },
    show(month, animate) {
      cancelAnimationFrame(moving);
      const [from, to] = [view.y, middle(month)];
      if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        view.y = to;
        return api.redraw();
      }
      const start = performance.now();
      const step = (t) => {
        const k = Math.min(1, (t - start) / 240);
        view.y = from + (to - from) * (1 - (1 - k) ** 3);
        api.redraw();
        if (k < 1) moving = requestAnimationFrame(step);
      };
      moving = requestAnimationFrame(step);
    },
    arrive(cells) {
      if (!cells.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const near = (c) => Math.abs(rowOf(c.date) * ROW - view.y) < 5;
      flight = { start: performance.now(), cells: cells.filter(near) };
      api.redraw();
    },
    /** 滚动，返回现在居中的是哪个月 */
    scroll(dy) {
      cancelAnimationFrame(moving);
      view.y += dy / view.s;
      api.redraw();
      return monthOf(dateAt(3, Math.round(view.y / ROW)));
    },
    hit(x, y) {
      if (y < head) return null;
      const row0 = (y - head - (view.height - head) / 2) / view.s + view.y;
      const [q, r] = cellAt((x - view.left) / view.s - 0.5, row0);
      const col = q + Math.floor(r / 2);
      return col < 0 || col > 6 ? null : dateAt(col, r);
    },
    /** 某天在画布上的位置，浮层和切页动画用 */
    spot(date) {
      const row = rowOf(date);
      return { x: px(weekdayOf(date), row), y: py(row) };
    },
  };
  return api;
}
