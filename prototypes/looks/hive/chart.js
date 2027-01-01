// 画领地。两层画布：底图只在移动、缩放、数据变了时重画；上层画今天那一格、选中和引线，每秒只动这里。
import { AROUND, cellAt, EDGES, keyOf, TIP, trace, xOf, yOf } from './hex.js';

const css = getComputedStyle(document.documentElement);
const color = (name) => css.getPropertyValue(`--${name}`).trim();
/** 颜色都写在 window.css 里，这里只读 */
export const ink = {
  sea: color('sea'),
  shore: [1, 2, 3].map((n) => color(`shore-${n}`)),
  blank: color('blank'),
  line: color('line'),
  level: [1, 2, 3, 4, 5, 6].map((n) => color(`level-${n}`)),
  text: color('ink'),
  soft: color('ink-soft'),
  now: color('now'),
};
export const NUMBER = 'Bahnschrift, DengXian, sans-serif';

/** 画布按屏幕像素开，坐标仍按 CSS 像素写 */
export function sizeCanvas(canvas, width, height) {
  const dpr = globalThis.devicePixelRatio || 1;
  const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

const monthOf = (cell) => cell.date.slice(0, 7);

export function createChart(base, top) {
  const view = { x: 0, y: 0, s: 30, width: 0, height: 0 };
  let world = null;
  let look = {};
  let moving = 0;
  const listeners = new Set();

  const px = (x) => (x - view.x) * view.s + view.width / 2;
  const py = (y) => (y - view.y) * view.s + view.height / 2;
  const inSight = (x, y) =>
    x > -view.s && y > -view.s && x < view.width + view.s && y < view.height + view.s;
  /** 被计时器、小地图占住的格子不画，空出来的边沿还是六边形 */
  const hidden = (x, y) =>
    look.cutouts?.some(
      (c) =>
        x + view.s * 0.5 > c.x &&
        x - view.s * 0.5 < c.x + c.width &&
        y + view.s * TIP > c.y &&
        y - view.s * TIP < c.y + c.height,
    );

  function fill(ctx, cells, style, size = view.s - gap()) {
    if (!cells.length) return;
    ctx.beginPath();
    for (const c of cells) trace(ctx, px(c.x), py(c.y), size);
    ctx.fillStyle = style;
    ctx.fill();
  }
  const gap = () => Math.min(2, Math.max(1, view.s * 0.045));

  /** 两格之间的界线：same 说两格算不算同一片 */
  function border(ctx, cells, same) {
    ctx.beginPath();
    for (const c of cells)
      AROUND.forEach(([a, b], i) => {
        const other = world.at.get(keyOf(c.q + a, c.r + b));
        if (same(c, other)) return;
        const [x0, y0, x1, y1] = EDGES[i];
        ctx.moveTo(px(c.x + x0), py(c.y + y0));
        ctx.lineTo(px(c.x + x1), py(c.y + y1));
      });
  }

  /** 岸线外的浅水：从看得见的格子往外三圈 */
  function shores(cells) {
    const seen = new Set(cells.map((c) => keyOf(c.q, c.r)));
    let edge = cells;
    return ink.shore.map(() => {
      const next = [];
      for (const { q, r } of edge)
        for (const [a, b] of AROUND) {
          const k = keyOf(q + a, r + b);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push({ q: q + a, r: r + b, x: xOf(q + a, r + b), y: yOf(r + b) });
        }
      edge = next;
      return next;
    });
  }

  function drawBase() {
    const ctx = sizeCanvas(base, view.width, view.height);
    ctx.fillStyle = ink.sea;
    ctx.fillRect(0, 0, view.width, view.height);
    const shown = world.cells.filter((c) => !hidden(px(c.x), py(c.y)));
    const land = shown.filter((c) => c.kind !== 'late');
    const water = shores(land);
    for (let n = 2; n >= 0; n--) fill(ctx, water[n], ink.shore[n], view.s + 0.7);
    look.water?.(ctx);

    const cells = shown.filter((c) => inSight(px(c.x), py(c.y)));
    const faded = (c) => look.zone && !look.zone(c);
    const empty = cells.filter((c) => c.kind !== 'late' && !c.level && c.kind !== 'now');
    fill(
      ctx,
      empty.filter((c) => c.kind !== 'spare'),
      ink.blank,
    );
    fill(
      ctx,
      empty.filter((c) => c.kind === 'spare'),
      look.layer === 'plans' ? ink.shore[2] : ink.blank,
    );
    ctx.strokeStyle = ink.line;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (const c of empty) trace(ctx, px(c.x), py(c.y), view.s - gap());
    ctx.stroke();
    ink.level.forEach((style, i) => {
      const level = cells.filter((c) => c.level === i + 1);
      fill(
        ctx,
        level.filter((c) => !faded(c)),
        style,
      );
      ctx.globalAlpha = 0.3;
      fill(ctx, level.filter(faded), style);
      ctx.globalAlpha = 1;
    });

    // 期限过后还要学的日子：岸线外的虚线格
    const late = cells.filter((c) => c.kind === 'late');
    if (late.length && look.layer === 'plans') {
      ctx.beginPath();
      for (const c of late) trace(ctx, px(c.x), py(c.y), view.s - 3);
      ctx.setLineDash([2.5, 2.5]);
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 月界细，阶段界粗：白底托一条墨线，深浅两种格子上都看得清
    const [solid, line] = [cells.filter((c) => c.kind !== 'late'), view.s > 34 ? 1 : 0.8];
    ctx.lineJoin = ctx.lineCap = 'round';
    border(ctx, solid, (c, o) => !o || o.planId !== c.planId || monthOf(o) === monthOf(c));
    ctx.strokeStyle = ink.sea;
    ctx.lineWidth = line + 2.4;
    ctx.stroke();
    ctx.strokeStyle = ink.soft;
    ctx.lineWidth = line;
    ctx.stroke();
    if (look.staged) {
      const heavy = view.s > 34 ? 2.5 : 1.75;
      border(ctx, solid, (c, o) => !o || o.planId !== c.planId || o.stage === c.stage);
      ctx.strokeStyle = ink.sea;
      ctx.lineWidth = heavy + 4;
      ctx.stroke();
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = heavy;
      ctx.stroke();
    }
    look.land?.(ctx); // 引线压在格子上、字的下面
    drawText(ctx, cells);
  }

  function drawText(ctx, cells) {
    const s = view.s;
    if (s < 33) return;
    const [full, size] = [s >= 54, Math.min(18, Math.max(10, s * 0.235))];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const seen = new Set();
    for (const c of world.cells) {
      const opening = !seen.has(monthOf(c) + c.planId);
      seen.add(monthOf(c) + c.planId);
      const [x, y] = [px(c.x), py(c.y)];
      if (c.kind === 'late' || c.kind === 'now' || !inSight(x, y) || hidden(x, y)) continue;
      const [, m, d] = c.date.split('-').map(Number);
      const dark = c.level > 3;
      ctx.fillStyle = dark ? '#fff' : c.kind === 'past' ? ink.text : ink.soft;
      ctx.globalAlpha = look.zone && !look.zone(c) ? 0.35 : 1;
      const label = opening ? (full ? `${m}月${d}日` : `${m}月`) : String(d);
      ctx.font = `${opening ? 600 : 400} ${opening ? size * 0.86 : size}px ${NUMBER}`;
      ctx.fillText(label, x, full ? y - s * 0.03 : y + size * 0.36);
      if (!full) continue;
      ctx.font = `${Math.max(11, s * 0.17)}px ${NUMBER}`;
      const time = c.kind === 'past' ? c.minutes : c.target;
      if (!c.level) ctx.fillStyle = ink.soft;
      const text = `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
      ctx.fillText(c.kind === 'past' && time < 1 ? '没学' : text, x, y + s * 0.21);
    }
    ctx.globalAlpha = 1;
  }

  function drawTop() {
    if (!world) return;
    const ctx = sizeCanvas(top, view.width, view.height);
    ctx.clearRect(0, 0, view.width, view.height);
    for (const c of world.cells) {
      const [x, y] = [px(c.x), py(c.y)];
      if (c.kind !== 'now' || !inSight(x, y) || hidden(x, y)) continue;
      drawToday(ctx, c, x, y);
    }
    if (look.coast) {
      // 选中的领地描一圈岸线
      const own = world.cells.filter((c) => c.planId === look.coast && c.kind !== 'late');
      border(
        ctx,
        own.filter((c) => !hidden(px(c.x), py(c.y))),
        (c, o) => o?.planId === look.coast && o.kind !== 'late',
      );
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const outline = (list, width) => {
      const set = new Set(list);
      border(
        ctx,
        list.filter((c) => !hidden(px(c.x), py(c.y))),
        (c, o) => set.has(o),
      );
      ctx.lineJoin = ctx.lineCap = 'round';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = width + 3;
      ctx.stroke();
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = width;
      ctx.stroke();
    };
    if (look.marked?.length) outline(look.marked, 2);
    if (look.zone)
      outline(
        world.cells.filter((c) => look.zone(c) && c.kind !== 'late'),
        2.5,
      );
    if (look.hover && !look.marked?.includes(look.hover)) outline([look.hover], 1);
    look.over?.(ctx, api);
  }

  /** 今天那一格：从下往上被填满，正在计时的是实心，其他计划的只描边 */
  function drawToday(ctx, c, x, y) {
    const size = view.s - gap();
    const ratio = c.target ? Math.min(1, c.minutes / c.target) : c.minutes ? 1 : 0;
    ctx.beginPath();
    trace(ctx, x, y, size);
    ctx.fillStyle = ink.blank;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = ink.now;
    ctx.globalAlpha = look.active?.(c) ? 1 : 0.45;
    const tall = size * TIP * 2;
    ctx.fillRect(x - size, y + tall / 2 - tall * ratio, size * 2, tall);
    ctx.restore();
    ctx.lineWidth = view.s > 40 ? 2.5 : 1.75;
    ctx.strokeStyle = ink.now;
    ctx.stroke();
    if (view.s < 33) return;
    const full = view.s >= 54;
    const label = full ? '今天' : String(Number(c.date.slice(8)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const write = (style) => {
      ctx.fillStyle = style;
      ctx.font = `600 ${Math.min(18, Math.max(10, view.s * 0.22))}px ${NUMBER}`;
      ctx.fillText(label, x, full ? y - view.s * 0.03 : y + 4);
      if (!full) return;
      ctx.font = `${Math.max(11, view.s * 0.17)}px ${NUMBER}`;
      const m = Math.floor(c.minutes);
      ctx.fillText(
        `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`,
        x,
        y + view.s * 0.21,
      );
    };
    // 字压在填了一半的格子上：上半用墨色，填到的部分用白色
    const edge = y + tall / 2 - tall * ratio;
    for (const [style, from, to] of [
      [ink.text, y - tall, edge],
      ['#fff', edge, y + tall],
    ]) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - size, from, size * 2, Math.max(0, to - from));
      ctx.clip();
      write(style);
      ctx.restore();
    }
  }

  let queued = 0;
  /** 合并到下一帧再画；onlyTop 时不动底图 */
  let baseDirty = false;
  function redraw(onlyTop = false) {
    baseDirty ||= !onlyTop;
    queued ||= requestAnimationFrame(() => {
      queued = 0;
      if (!world || !view.width) return;
      if (baseDirty) drawBase();
      baseDirty = false;
      drawTop();
      for (const fn of listeners) fn();
    });
  }

  function moveTo(next, animate) {
    cancelAnimationFrame(moving);
    const from = { x: view.x, y: view.y, s: view.s };
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(view, next);
      return redraw();
    }
    const start = performance.now();
    const frame = (t) => {
      const k = Math.min(1, (t - start) / 260);
      const e = 1 - (1 - k) ** 3;
      view.s = from.s * (next.s / from.s) ** e;
      view.x = from.x + (next.x - from.x) * e;
      view.y = from.y + (next.y - from.y) * e;
      redraw();
      if (k < 1) moving = requestAnimationFrame(frame);
    };
    moving = requestAnimationFrame(frame);
  }

  const api = {
    view,
    px,
    py,
    redraw,
    moveTo,
    setWorld(next) {
      world = next;
      redraw();
    },
    setLook(next, onlyTop) {
      look = next;
      redraw(onlyTop);
    },
    resize(width, height) {
      Object.assign(view, { width, height });
      redraw();
    },
    /** 把一片区域放进 rect（画布里的像素范围），返回镜头，不直接移动 */
    frame(b, rect, { min = 8, max = 84 } = {}) {
      const s = Math.min(
        max,
        Math.max(min, Math.min(rect.width / (b.x1 - b.x0), rect.height / (b.y1 - b.y0))),
      );
      return {
        s,
        x: (b.x0 + b.x1) / 2 - (rect.x + rect.width / 2 - view.width / 2) / s,
        y: (b.y0 + b.y1) / 2 - (rect.y + rect.height / 2 - view.height / 2) / s,
      };
    },
    /** 以画布上的一点为中心缩放 */
    zoomAt(x, y, factor) {
      const s = Math.min(120, Math.max(12, view.s * factor));
      const [wx, wy] = [
        (x - view.width / 2) / view.s + view.x,
        (y - view.height / 2) / view.s + view.y,
      ];
      cancelAnimationFrame(moving);
      view.s = s;
      view.x = wx - (x - view.width / 2) / s;
      view.y = wy - (y - view.height / 2) / s;
      redraw();
    },
    pan(dx, dy) {
      cancelAnimationFrame(moving);
      view.x -= dx / view.s;
      view.y -= dy / view.s;
      redraw();
    },
    hit(x, y) {
      if (!world || hidden(x, y)) return null;
      const [q, r] = cellAt(
        (x - view.width / 2) / view.s + view.x,
        (y - view.height / 2) / view.s + view.y,
      );
      return world.at.get(keyOf(q, r)) ?? null;
    },
    onDraw(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return api;
}
