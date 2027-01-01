// 多计划的轨道：一行一个计划，横向是连续的时间，从一小时一直缩到整个计划
import { TODAY, addDays, diffDays, fmt, store } from '../store.js';
import { ease, tween } from './motion.js';
import * as P from './paint.js';
import { C, clamp, fill, hline, lerp, mix, smooth, text, vline } from './paint.js';
import { DAY, END, dateOf, dayNo, dayView, daysNeeded, queue, selFor, set, ui } from './ui.js';

const NAV = 26;
const RULER = 26;
const [FIRST, LAST] = [-9 * DAY, (dayNo(END) + 10) * DAY];
/** 柱子的高度：多少分钟顶到头，各计划用同一把尺，才能互相比 */
const FULL = Math.max(...store.plans().map((p) => p.daily)) * 1.35;
const FULL_SUM = store.plans().reduce((sum, p) => sum + p.daily, 0) * 1.05;

export class Lanes {
  head = 224;
  t0 = 0;
  ppm = 1;
  view = dayView(); // 「今天」这一档看几点到几点
  hits = [];
  slots = {}; // 还差的片段画在哪（分钟），换先后时滑过去
  drag = null; // 正在拖着排先后的那个 { planId, t }

  constructor(redraw) {
    this.redraw = redraw;
  }

  resize(w, h) {
    const first = !this.w;
    const span = this.w ? (this.w - this.head) / this.ppm : 0;
    Object.assign(this, { w, h });
    if (first) this.goto(ui.level, false);
    else this.ppm = (w - this.head) / span;
  }

  get laneW() {
    return this.w - this.head;
  }
  get dayW() {
    return DAY * this.ppm;
  }
  X = (t) => this.head + (t - this.t0) * this.ppm;
  T = (x) => this.t0 + (x - this.head) / this.ppm;

  // ---------- 缩放和平移 ----------
  /** 某一档该看到的起止 */
  range(level) {
    if (level === 'day') return this.view.map((m) => dayNo(ui.date) * DAY + m);
    if (level === 'plan') return [FIRST + 5 * DAY, LAST - 4 * DAY];
    const from = dayNo(`${ui.month}-01`);
    const [y, m] = ui.month.split('-').map(Number);
    const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    return [from * DAY, dayNo(next) * DAY];
  }

  goto(level, animate = true) {
    const [a, b] = this.range(level);
    const to = { t0: a, ppm: this.laneW / (b - a) };
    const from = { t0: this.t0, ppm: this.ppm };
    this.stop?.();
    if (!animate) return this.look(to.t0, to.ppm, false);
    const log = Math.log(to.ppm / from.ppm);
    // 围着一个不动点放大，像镜头推近；倍数不变时就是平移
    this.stop = tween(Math.abs(log) < 0.05 ? 180 : 300, (t) => {
      const k = ease(t);
      const ppm = from.ppm * Math.exp(log * k);
      const u = Math.abs(log) < 0.05 ? k : (1 / ppm - 1 / from.ppm) / (1 / to.ppm - 1 / from.ppm);
      this.look(lerp(from.t0, to.t0, u), ppm, false);
    });
  }

  /** 作息超出了看得见的一段就放宽；用户自己缩放过的不动 */
  follow() {
    const [a, b] = this.range('day');
    if (Math.abs(this.t0 - a) > 1 || Math.abs(this.T(this.w) - b) > 1) return;
    const next = dayView();
    this.view = [Math.min(this.view[0], next[0]), Math.max(this.view[1], next[1])];
    this.goto('day', false);
  }

  /** 翻到某一天：倍数不变，只平移 */
  show(date) {
    const from = this.t0;
    const to = dayNo(date) * DAY + this.view[0];
    this.stop?.();
    this.stop = tween(200, (t) => this.look(lerp(from, to, ease(t)), this.ppm, false));
  }

  /** 换一个看的范围；byHand 是用户自己滚、拖出来的，要告诉界面现在在哪一档、看的是哪天 */
  look(t0, ppm, byHand = true) {
    this.ppm = clamp(ppm, this.laneW / (LAST - FIRST), this.laneW / 50);
    this.t0 = clamp(t0, FIRST, LAST - this.laneW / this.ppm);
    const stops = this.stops();
    const log = Math.log(this.ppm);
    const i = clamp(stops.findIndex((s) => s.at <= log) - 1, 0, stops.length - 2);
    const [a, b] = [stops[i], stops[i + 1]];
    ui.zoom = lerp(a.zoom, b.zoom, clamp((log - a.at) / (b.at - a.at), 0, 1));
    ui.onZoom?.();
    if (byHand) {
      const middle = dateOf(Math.floor(this.T(this.head + this.laneW / 2) / DAY));
      const patch = { level: this.dayW > 200 ? 'day' : this.dayW > 13 ? 'month' : 'plan' };
      if (this.dayW > this.laneW * 0.4) patch.date = middle;
      else patch.month = middle.slice(0, 7);
      const turned = patch.date && patch.date !== ui.date;
      if (turned || (patch.level !== ui.level && ui.sel.type !== 'session'))
        patch.sel = selFor(patch.level);
      if (Object.entries(patch).some(([k, v]) => ui[k] !== v)) set(patch);
    }
    this.redraw();
  }

  /** 缩放尺上几个停靠点对应的倍数（取对数） */
  stops() {
    const at = (minutes) => Math.log(this.laneW / minutes);
    return [
      { zoom: 0, at: at(50) },
      { zoom: 0.24, at: at(this.view[1] - this.view[0]) },
      { zoom: 0.58, at: at(31 * DAY) },
      { zoom: 0.92, at: at(LAST - FIRST - 9 * DAY) },
      { zoom: 1, at: at(LAST - FIRST) },
    ];
  }
  /** 拖缩放尺 */
  setZoom(zoom) {
    this.stop?.();
    const stops = this.stops();
    const i = Math.max(
      1,
      stops.findIndex((s) => s.zoom >= zoom),
    );
    const [a, b] = [stops[i - 1], stops[i]];
    const now = dayNo(TODAY) * DAY + store.now().minute;
    const x =
      this.X(now) > this.head && this.X(now) < this.w ? this.X(now) : this.head + this.laneW / 2;
    const ppm = Math.exp(lerp(a.at, b.at, (zoom - a.zoom) / (b.zoom - a.zoom)));
    this.look(this.T(x) - (x - this.head) / ppm, ppm);
  }
  zoomEnd() {}

  zoomAt(factor, x) {
    this.stop?.();
    const t = this.T(x);
    const ppm = clamp(this.ppm * factor, this.laneW / (LAST - FIRST), this.laneW / 50);
    this.look(t - (x - this.head) / ppm, ppm);
  }
  pan(dx, dy) {
    this.stop?.();
    this.look(this.t0 + (dx || dy) / this.ppm, this.ppm);
  }
  dragBy(dx) {
    this.stop?.();
    this.look(this.t0 - dx / this.ppm, this.ppm);
  }

  // ---------- 位置 ----------
  /** 0 时片段按钟点躺着，1 时按天立成柱子 */
  get bars() {
    return 1 - smooth(Math.log(150), Math.log(330), Math.log(this.dayW));
  }
  /** 1 时缩到整个计划 */
  get far() {
    return 1 - smooth(Math.log(10), Math.log(17), Math.log(this.dayW));
  }

  /** 缩到整个计划时，每天的空框先退掉，预测和期限再出来，免得叠在一起 */
  get boxes() {
    return this.bars * (1 - smooth(0, 0.5, this.far));
  }

  measure() {
    const day = store.day(ui.date);
    const plans = store.plans();
    const m = this.bars;
    const total = 52;
    // 今天休息的计划，行矮一些
    const weight = plans.map((p) =>
      lerp(day.entries.find((e) => e.planId === p.id)?.target ? 1 : 0.55, 1, m),
    );
    const unit = Math.min(
      128,
      (this.h - NAV - RULER - total) / weight.reduce((sum, w) => sum + w, 0),
    );
    let y = NAV + RULER;
    this.rows = plans.map((plan, i) => {
      const h = Math.round(unit * weight[i]);
      const row = { plan, y, h };
      y += h;
      return row;
    });
    this.total = { y, h: total };
    this.bottom = y + total;
  }

  get pxPerMinute() {
    return this.ppm;
  }
  /** 一段时间躺在轨道上的位置 */
  boxOf({ date, planId, from, to }) {
    const row = this.rows.find((r) => r.plan.id === planId);
    return {
      x: this.X(dayNo(date) * DAY + from),
      y: row.y + 6,
      w: (to - from) * this.ppm,
      h: row.h - 12,
    };
  }
  timeAt(x) {
    const t = this.T(x);
    const n = Math.floor(t / DAY);
    return { date: dateOf(n), minute: t - n * DAY };
  }
  rowAt(y) {
    return this.rows.find((r) => y >= r.y && y < r.y + r.h);
  }

  hit(x, y) {
    if (y < NAV) return { kind: x < this.head ? 'none' : 'nav', ...this.navPart(x) };
    for (let i = this.hits.length - 1; i >= 0; i -= 1) {
      const it = this.hits[i];
      if (!P.inside(it.r, x, y)) continue;
      if (it.kind !== 'clip' || it.r.w < 14) return it;
      const s = it.session;
      const edge =
        it.from === s.from && x - it.r.x < 6
          ? 'l'
          : it.to === s.to && it.r.x + it.r.w - x < 6
            ? 'r'
            : null;
      return { ...it, edge };
    }
    if (y < NAV + RULER) return { kind: 'ruler' };
    const row = this.rowAt(y);
    if (x < this.head || !row) return { kind: 'none' };
    return { kind: this.bars < 0.5 ? 'blank' : 'day', planId: row.plan.id, ...this.timeAt(x) };
  }

  // ---------- 总览条 ----------
  navX = (t) => this.head + ((t - FIRST) / (LAST - FIRST)) * this.laneW;
  navBox() {
    const [a, b] = [this.navX(this.t0), this.navX(this.T(this.w))];
    const pad = Math.max(0, 14 - (b - a)) / 2;
    return { x: a - pad, y: 2, w: b - a + pad * 2, h: NAV - 4 };
  }
  navPart(x) {
    const r = this.navBox();
    if (x < r.x - 3 || x > r.x + r.w + 3) return { part: 'out' };
    if (r.w > 20 && x < r.x + 6) return { part: 'l' };
    if (r.w > 20 && x > r.x + r.w - 6) return { part: 'r' };
    return { part: 'body' };
  }
  /** 拖总览条：中间是平移，两头是缩放，框外点一下就过去 */
  navDrag(part, x, dx) {
    this.stop?.();
    const k = (LAST - FIRST) / this.laneW;
    if (part === 'out') {
      const span = this.laneW / this.ppm;
      return this.look(FIRST + (x - this.head) * k - span / 2, this.ppm);
    }
    if (part === 'body') return this.look(this.t0 + dx * k, this.ppm);
    let [a, b] = [this.t0, this.T(this.w)];
    if (part === 'l') a = Math.min(a + dx * k, b - 60);
    else b = Math.max(b + dx * k, a + 60);
    this.look(a, this.laneW / (b - a));
  }

  // ---------- 画 ----------
  draw(ctx) {
    this.measure();
    this.hits = [];
    const { w, h } = this;
    const now = dayNo(TODAY) * DAY + store.now().minute;
    fill(ctx, C.panel, 0, 0, w, h);
    fill(ctx, C.lane, this.head, NAV + RULER, this.laneW, h);

    const days = [];
    const last = Math.ceil(this.T(w) / DAY);
    for (let n = Math.floor(this.t0 / DAY); n < last; n += 1)
      days.push({ n, x: this.X(n * DAY), data: store.day(dateOf(n)) });

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.head, NAV + RULER, this.laneW, h);
    ctx.clip();
    this.ground(ctx, days, now);
    for (const row of this.rows) this.lane(ctx, row, days, now);
    this.sum(ctx, days, now);
    if (this.far > 0) for (const row of this.rows) this.whole(ctx, row, now);
    this.queueClips(ctx, now);
    this.pickedDay(ctx);
    ctx.restore();

    this.ruler(ctx, days);
    for (const row of this.rows) this.rowHead(ctx, row);
    this.sumHead(ctx);
    for (const row of [...this.rows, this.total])
      hline(ctx, row === this.total ? C.ink2 : C.edge, 0, row.y, w);
    if (this.bottom < h) {
      fill(ctx, C.panel, 0, this.bottom, w, h - this.bottom);
      hline(ctx, C.edge, 0, this.bottom, w);
    }
    vline(ctx, C.edge, this.head, NAV, this.bottom - NAV);
    this.nav(ctx, now);
    const x = this.X(now);
    if (x > this.head && x < w) {
      const month = this.bars > 0.5 && this.far < 0.5;
      const label = month ? Number(TODAY.slice(8)) : this.far < 0.5 ? store.now().text : '今天';
      const edge = Math.round(this.X((dayNo(TODAY) + 1) * DAY));
      ctx.save();
      ctx.beginPath();
      ctx.rect(this.head, NAV, this.laneW, h);
      ctx.clip();
      const day = month && this.dayW;
      P.playhead(ctx, month ? edge : x, NAV + RULER, this.bottom, label, day);
      ctx.restore();
    }
  }

  /** 底色和格线：休息的日子深一点，计划没开始、已经到期的地方更深 */
  ground(ctx, days, now) {
    const { dayW, bars, far } = this;
    for (const { x, data } of days)
      for (const { plan, y, h } of this.rows) {
        const entry = data.entries.find((e) => e.planId === plan.id);
        if (!entry) fill(ctx, C.void, x - 0.5, y, dayW + 1, h);
        else if (!entry.target && far < 1) {
          ctx.globalAlpha = 1 - far;
          fill(ctx, C.rest, x, y, dayW, h);
          ctx.globalAlpha = 1;
        }
      }
    const top = NAV + RULER;
    if (bars < 1) {
      const step = P.stepFor(this.ppm, 26);
      ctx.globalAlpha = 1 - bars;
      for (let t = Math.ceil(this.t0 / step) * step; t < this.T(this.w); t += step)
        vline(ctx, t % 60 ? '#d3d6d5' : C.line, this.X(t), top, this.bottom - top);
      ctx.globalAlpha = 1;
      // 还没到的时间没有格子：那里只有「还差多少」，没有约好的钟点
      const x = Math.max(this.head, this.X(now));
      const end = this.w;
      if (x < end) {
        ctx.globalAlpha = (1 - bars) * 0.85;
        fill(ctx, C.lane, x, top, end - x, this.total.y - top);
        ctx.globalAlpha = 1;
      }
    }
    for (const { n, x } of days) {
      const monday = (n + 1) % 7 === 0; // 零点那天是星期二
      const first = dateOf(n).endsWith('-01');
      if (far > 0.5 ? first : bars < 0.5 || monday || dayW > 24)
        vline(
          ctx,
          far > 0.5 || monday || bars < 0.5 ? '#9da09f' : C.line,
          x,
          top,
          this.bottom - top,
        );
    }
  }

  /** 某天的柱子占的横向位置 */
  column(x) {
    const gap = this.dayW > 60 ? 16 : this.dayW > 22 ? 8 : this.dayW > 10 ? 4 : 1;
    const from = Math.round(x + (gap > 1 ? gap / 2 : 0));
    return {
      x: from,
      w: Math.max(1, Math.round(x + this.dayW - (gap > 1 ? gap / 2 : gap)) - from),
    };
  }

  lane(ctx, row, days, now) {
    const { plan, y, h } = row;
    const { bars, far } = this;
    const base = y + h - lerp(13, 5, far);
    const scale = (base - y - lerp(19, 22, far)) / FULL;
    row.base = base;
    row.scale = scale;
    for (const { n, x, data } of days) {
      const entry = data.entries.find((e) => e.planId === plan.id);
      if (!entry) continue;
      const col = this.column(x);
      const tall = Math.min(FULL, entry.studied / 60) * scale;
      if (this.boxes > 0 && entry.target) {
        ctx.globalAlpha = this.boxes;
        const top = Math.round(base - entry.target * scale);
        P.hollow(ctx, { ...col, y: top, h: Math.round(base) - top }, { dash: [2, 2] });
        ctx.globalAlpha = 1;
      }
      const parts = P.pieces(data, plan.id);
      const sum = parts.reduce((s, p) => s + p.to - p.from, 0);
      const k = sum ? tall / sum : 0;
      let done = 0;
      for (const part of parts) {
        const length = part.to - part.from;
        const lying = {
          x: this.X(n * DAY + part.from),
          y: y + 6,
          w: length * this.ppm,
          h: h - 12,
        };
        const standing = { ...col, y: base - (done + length) * k, h: length * k };
        done += length;
        const r = mix(lying, standing, bars);
        if (r.x > this.w || r.x + r.w < this.head) continue;
        P.clip(ctx, r, { ...part, minutes: bars < 0.05 ? length : 0 });
        if (bars < 0.3) {
          ctx.globalAlpha = 1 - bars / 0.3;
          P.words(ctx, r, part, this.head);
          ctx.globalAlpha = 1;
          if (part.session.id !== 'draft')
            this.hits.push({ r, kind: 'clip', date: data.date, ...part });
        }
      }
      if (bars > 0.6 && this.dayW >= 22 && far < 0.3 && (entry.target || entry.studied)) {
        const future = data.date > TODAY;
        const minutes = future ? entry.target : entry.studied / 60;
        ctx.globalAlpha = (bars - 0.6) / 0.4;
        text(
          ctx,
          fmt.hours(minutes),
          col.x + col.w / 2,
          base - Math.max(entry.target * scale, tall) - 5,
          {
            size: 11,
            align: 'center',
            color: future ? C.ink2 : C.ink,
          },
        );
        ctx.globalAlpha = 1;
      }
      if (bars < 0.3 && !parts.length) this.emptyDay(ctx, row, x, data, entry, now);
    }
    if (bars > 0.6 && far < 0.3) this.moves(ctx, row, days);
  }

  /** 这一天这个计划什么都没有时，写一句是什么日子 */
  emptyDay(ctx, { y, h }, x, data, entry) {
    if (data.date === TODAY && entry.target) return;
    const left = Math.max(x, this.head) + 12;
    if (Math.min(x + this.dayW, this.w) - left < 120) return;
    const label = !entry.target
      ? '休息日'
      : data.date > TODAY
        ? `目标 ${fmt.minutes(entry.target)}`
        : '没有学习记录';
    text(ctx, label, left, y + h / 2 + 4, { color: C.ink2 });
  }

  /** 调入、调出：柱子脚下一条线，从少学的那天连到补上的那天 */
  moves(ctx, { plan, base }, days) {
    const seen = new Map();
    for (const { data } of days)
      for (const a of data.adjustments) if (a.planId === plan.id) seen.set(a.id, a);
    const middle = (date) => Math.round(this.X(dayNo(date) * DAY) + this.dayW / 2);
    for (const a of seen.values()) {
      const y = Math.round(base) + 7;
      const from = middle(a.from);
      const ends = a.items.map((i) => middle(i.date));
      hline(ctx, C.ink, from, y, Math.max(...ends) - from + 1);
      fill(ctx, C.ink, from - 2, y - 2, 5, 5);
      for (const x of ends) {
        ctx.fillStyle = C.ink;
        ctx.beginPath();
        ctx.moveTo(x - 4, y + 1);
        ctx.lineTo(x + 5, y + 1);
        ctx.lineTo(x + 0.5, y - 5);
        ctx.fill();
      }
    }
  }

  /** 今天还差的：虚线框一个接一个排在播放头后面，换先后时滑过去 */
  queueClips(ctx, now) {
    const { bars } = this;
    this.moving = false;
    if (bars > 0.95) return;
    const list = queue().map((entry) => ({
      entry,
      minutes: entry.left / 60,
      row: this.rows.find((r) => r.plan.id === entry.planId),
    }));
    ctx.globalAlpha = 1 - bars;
    ctx.strokeStyle = C.ink2;
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    let t = now;
    list.forEach(({ minutes, row }, i) => {
      const next = list[i + 1]?.row;
      t += minutes;
      if (!next) return;
      const x = Math.round(this.X(t)) + 0.5;
      const down = next.y > row.y;
      ctx.moveTo(x, down ? row.y + row.h - 6 : row.y + 6);
      ctx.lineTo(x, down ? next.y + 6 : next.y + next.h - 6);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
    t = now;
    for (const { entry, minutes, row } of list) {
      const held = this.drag?.planId === entry.planId;
      const goal = held ? this.drag.t : t;
      const at = this.slots[entry.planId] ?? goal;
      // 跟手的直接到位，其余的每帧靠近一点
      const next = held || Math.abs(goal - at) * this.ppm < 0.6 ? goal : at + (goal - at) * 0.3;
      if (next !== goal) this.moving = true;
      this.slots[entry.planId] = next;
      const lying = { x: this.X(next) + 1, y: row.y + 6, w: minutes * this.ppm - 2, h: row.h - 12 };
      const col = this.column(this.X(dayNo(TODAY) * DAY));
      const top = row.base - entry.target * row.scale;
      const r = mix(lying, { ...col, y: top, h: minutes * row.scale }, bars);
      ctx.globalAlpha = 1 - bars;
      P.remaining(ctx, r, minutes, {
        fillColor: held ? C.field : C.lane,
        color: held ? C.ink : C.ink2,
      });
      ctx.globalAlpha = 1;
      this.hits.push({ r, kind: 'left', planId: entry.planId, date: TODAY, minutes });
      t += minutes;
    }
    if (this.moving) this.redraw();
  }
  /** 拖着排先后：按各片段的中点决定顺序 */
  reorder(planId, t) {
    this.drag = { planId, t: Math.max(t, dayNo(TODAY) * DAY + store.now().minute) };
    const list = queue();
    const me = list.find((e) => e.planId === planId);
    const middle = this.drag.t + me.left / 120;
    let at = dayNo(TODAY) * DAY + store.now().minute;
    const order = [];
    let placed = false;
    for (const e of list.filter((e) => e !== me)) {
      if (!placed && middle < at + e.left / 60) {
        order.push(planId);
        placed = true;
      }
      order.push(e.planId);
      at += e.left / 60;
    }
    if (!placed) order.push(planId);
    ui.order = [...order, ...ui.order.filter((id) => !order.includes(id))];
    this.redraw();
  }
  drop() {
    this.drag = null;
    set({});
  }

  /** 合计：几个计划的记录并到一条轨道上 */
  sum(ctx, days, now) {
    const { y, h } = this.total;
    const { bars, far } = this;
    fill(ctx, '#d6d8d7', this.head, y, this.laneW, h);
    const base = y + h - 5;
    const scale = (h - lerp(22, 10, far)) / FULL_SUM;
    for (const { n, x, data } of days) {
      const col = this.column(x);
      if (this.boxes > 0 && data.target) {
        ctx.globalAlpha = this.boxes;
        const top = Math.round(base - data.target * scale);
        P.hollow(ctx, { ...col, y: top, h: Math.round(base) - top }, { dash: [2, 2] });
        ctx.globalAlpha = 1;
      }
      let done = 0;
      for (const s of data.sessions) {
        const length = s.to - s.from;
        const lying = { x: this.X(n * DAY + s.from), y: y + 18, w: length * this.ppm, h: 16 };
        const standing = { ...col, y: base - (done + length) * scale, h: length * scale };
        done += length;
        const r = mix(lying, standing, bars);
        if (r.x < this.w && r.x + r.w > this.head)
          fill(ctx, s.open ? C.ink : '#7f8281', r.x, r.y, r.w, r.h);
      }
      if (bars > 0.6 && this.dayW >= 22 && far < 0.3 && (data.target || data.studied)) {
        ctx.globalAlpha = (bars - 0.6) / 0.4;
        const minutes = data.date > TODAY ? data.target : data.studied / 60;
        const tall = Math.max(data.target, data.date > TODAY ? 0 : done) * scale;
        text(ctx, fmt.hours(minutes), col.x + col.w / 2, base - tall - 4, {
          size: 11,
          weight: data.date > TODAY ? 400 : 600,
          align: 'center',
          color: data.date > TODAY ? C.ink2 : C.ink,
        });
        ctx.globalAlpha = 1;
      }
    }
    const left = store.day(TODAY).entries.reduce((sum, e) => sum + e.left, 0) / 60;
    if (bars < 0.95 && left > 0.5) {
      ctx.globalAlpha = 1 - bars;
      const r = { x: this.X(now) + 1, y: y + 18, w: left * this.ppm - 2, h: 16 };
      P.remaining(ctx, r, left);
      ctx.globalAlpha = 1;
    }
  }

  /** 缩到最远时：期限、照现在的速度做到哪天、阶段的分界 */
  whole(ctx, { plan, y, h, base, scale }, now) {
    const alpha = smooth(0.5, 1, this.far);
    if (!alpha) return;
    ctx.globalAlpha = alpha;
    const due = Math.round(this.X((dayNo(plan.due) + 1) * DAY));
    const need = daysNeeded(plan, plan.left);
    let forecast = null;
    if (need) {
      const end = addDays(TODAY, need);
      const x = this.X(now);
      const tall = Math.min(FULL, plan.average / 60) * scale;
      const r = { x: x + 2, y: base - tall, w: this.X((dayNo(end) + 1) * DAY) - x - 2, h: tall };
      P.hollow(ctx, r);
      const label = `照现在的速度 ${P.md(end)}做完，${P.lateText(diffDays(plan.due, end))}`;
      forecast = { label, x: r.x + 6, y: r.y - 6 };
    }
    vline(ctx, C.ink, due - 1, y, h, 2);
    const room = this.w - due > 110;
    text(ctx, `期限 ${P.md(plan.due)}`, due + (room ? 7 : -8), y + 16, {
      size: 11.5,
      weight: 600,
      align: room ? 'left' : 'right',
    });
    // 会超过期限时，这行字要压过期限那条线
    if (forecast) P.overLine(ctx, forecast.label, forecast.x, forecast.y, due, { size: 11.5 });
    if (plan.staged)
      for (const s of plan.stages.filter((s) => s.start)) {
        const x = this.X(dayNo(s.start) * DAY);
        if (s.start !== plan.start) vline(ctx, C.ink2, x, y, h);
        text(ctx, s.name, x + 6, y + 16, { size: 11.5, color: C.ink2 });
      }
    ctx.globalAlpha = 1;
  }

  /** 月历一档：选中的那天框起来 */
  pickedDay(ctx) {
    if (this.bars < 0.6 || this.far > 0.4) return;
    const top = NAV + RULER;
    const box = (date, color, line) => {
      const x = Math.round(this.X(dayNo(date) * DAY));
      const w = Math.round(this.dayW);
      ctx.strokeStyle = color;
      ctx.lineWidth = line;
      ctx.strokeRect(x + line / 2, top + line / 2, w - line + 1, this.bottom - top - line);
    };
    if (this.hover?.kind === 'day') box(this.hover.date, C.ink2, 1);
    if (ui.sel.type === 'day') box(ui.date, C.ink, 2);
  }

  ruler(ctx, days) {
    const { dayW, w, head } = this;
    fill(ctx, C.panel, head, NAV, this.laneW, RULER);
    ctx.save();
    ctx.beginPath();
    ctx.rect(head, NAV, this.laneW, RULER);
    ctx.clip();
    const bottom = NAV + RULER;
    const put = (value, x, options) =>
      text(ctx, value, x, bottom - 8, { size: 11.5, color: C.ink2, ...options });
    const tick = (x, long) =>
      vline(ctx, long ? C.ink2 : '#8b8e8d', x, bottom - (long ? 9 : 4), long ? 9 : 4);
    if (dayW > 200) {
      // 钟点；零点写日期
      const step = P.stepFor(this.ppm, 56);
      const fine = P.stepFor(this.ppm, 7);
      for (let t = Math.ceil(this.t0 / fine) * fine; t < this.T(w); t += fine)
        tick(this.X(t), t % step === 0);
      for (let t = Math.floor(this.t0 / step) * step; t < this.T(w); t += step) {
        const minute = ((t % DAY) + DAY) % DAY;
        if (minute || dayW < 220)
          put(minute % 60 || step < 60 ? fmt.time(minute) : minute / 60, this.X(t) + 4);
      }
      for (const { x, data } of days) {
        vline(ctx, C.ink, x, NAV, RULER);
        const label = `${fmt.date(data.date)} ${fmt.weekdayShort(data.date)}`;
        fill(ctx, C.panel, x + 1, NAV, 88, RULER - 5);
        put(label, x + 5, { weight: 600, color: C.ink });
      }
    } else if (dayW > 13) {
      // 几号；一号写月份。格子窄了只写周一，每格都写会连成一片
      const tight = dayW < 21;
      for (const { x, data } of days) {
        const [, m, d] = data.date.split('-').map(Number);
        const monday = (dayNo(data.date) + 1) % 7 === 0;
        if (tight && d !== 1 && (!monday || d < 4)) continue;
        const rest = data.date !== TODAY && [5, 6].includes((dayNo(data.date) + 1) % 7);
        const name = d === 1 ? `${m}月` : dayW > 60 ? `${d} ${fmt.weekdayShort(data.date)}` : d;
        const start = tight && d === 1;
        put(name, start ? x + 4 : x + dayW / 2, {
          align: start ? 'left' : 'center',
          weight: d === 1 ? 600 : 400,
          color: rest ? '#5a5d5c' : C.ink,
        });
        if (d === 1) vline(ctx, C.ink, x, NAV, RULER);
      }
    } else
      // 月份；一月写年份
      for (const { x, data, n } of days) {
        const [y, m, d] = data.date.split('-').map(Number);
        if ((n + 1) % 7 === 0 && dayW > 2) tick(x);
        if (d !== 1) continue;
        vline(ctx, C.ink2, x, bottom - 18, 18);
        put(m === 1 ? `${y}年1月` : `${m}月`, x + 5);
      }
    ctx.restore();
    hline(ctx, C.edge, 0, bottom - 1, w);
  }

  // ---------- 左边一列 ----------
  rowHead(ctx, { plan, y, h }) {
    const { head } = this;
    const t = store.timer();
    const current = t.planId === plan.id;
    const running = current ? t.running : t.otherRunning?.id === plan.id;
    const hover = this.hover?.planId === plan.id && ['head', 'play'].includes(this.hover.kind);
    fill(ctx, current ? C.field : hover ? '#d6d8d7' : C.panel, 0, y, head, h);
    this.hits.push({ r: { x: 0, y, w: head, h }, kind: 'head', planId: plan.id });
    if (current) fill(ctx, C.ink, 0, y, 3, h);
    const far = this.far > 0.5;
    const month = !far && this.bars > 0.5;
    const button = { x: head - 34, y: y + 5, w: 24, h: 22 };
    const hot = this.hover?.kind === 'play' && this.hover.planId === plan.id;
    if (running || hot) fill(ctx, running ? C.ink : C.lane, button.x, button.y, button.w, button.h);
    ctx.fillStyle = running ? '#fff' : C.ink;
    const [cx, cy] = [button.x + 12, button.y + 11];
    if (running) {
      ctx.fillRect(cx - 4, cy - 5, 3, 10);
      ctx.fillRect(cx + 1, cy - 5, 3, 10);
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 3.5, cy - 5.5);
      ctx.lineTo(cx + 5.5, cy);
      ctx.lineTo(cx - 3.5, cy + 5.5);
      ctx.fill();
    }
    this.hits.push({ r: button, kind: 'play', planId: plan.id, running });

    const card = { title: plan.name, titleMax: head - 56, live: running, hours: far || month };
    if (far)
      Object.assign(card, {
        studied: plan.studied,
        target: plan.estimate,
        max: plan.estimate,
        note: fmt.percent(plan.progress),
      });
    else if (month) {
      const sum = this.monthRow(plan.id);
      const [studied, target] = [sum?.studied ?? 0, sum?.target ?? 0];
      Object.assign(card, { studied, target, max: Math.max(target, studied / 60) });
    } else {
      const entry = store.day(ui.date).entries.find((e) => e.planId === plan.id);
      const [studied, target] = [entry?.studied ?? 0, entry?.target ?? 0];
      const note = P.verdict(entry, ui.date);
      Object.assign(card, { studied, target, note, max: Math.max(FULL, target) });
    }
    P.headCard(ctx, { y, h, head }, card);
  }
  monthData() {
    const [y, m] = ui.month.split('-').map(Number);
    return store.month(y, m);
  }
  monthRow = (planId) => this.monthData().plans.find((r) => r.plan.id === planId);

  sumHead(ctx) {
    const { y, h } = this.total;
    fill(ctx, C.panel, 0, y, this.head, h);
    const far = this.far > 0.5;
    const month = !far && this.bars > 0.5;
    const data = month ? this.monthData() : store.day(ui.date);
    const plans = store.plans();
    const [studied, target] = far
      ? [plans.reduce((s, p) => s + p.studied, 0), plans.reduce((s, p) => s + p.estimate, 0)]
      : [data.studied, data.target];
    text(ctx, month ? `${Number(ui.month.slice(5))}月合计` : '合计', 14, y + 20, { weight: 600 });
    const big = far || month;
    const x =
      14 +
      text(ctx, big ? fmt.hours(studied / 60) : fmt.hm(studied / 60), 14, y + 40, {
        size: 13,
        weight: 600,
      });
    text(ctx, ` / ${big ? `${fmt.hours(target)} 小时` : fmt.hm(target)}`, x, y + 40, {
      color: C.ink2,
    });
  }

  // ---------- 总览条 ----------
  nav(ctx, now) {
    fill(ctx, '#bfc1c0', 0, 0, this.w, NAV);
    text(ctx, '全程', 14, 17, { size: 11.5, color: C.ink });
    const unit = this.laneW / ((LAST - FIRST) / DAY);
    for (let n = 0; n <= dayNo(TODAY); n += 1) {
      const studied = store.day(dateOf(n)).studied / 60;
      const tall = Math.min(16, (studied / FULL_SUM) * 17);
      fill(ctx, '#7f8281', this.navX(n * DAY), NAV - 4 - tall, Math.max(1, unit - 0.8), tall);
    }
    const r = this.navBox();
    fill(ctx, 'rgb(255 255 255 / 0.28)', r.x, r.y, r.w, r.h);
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(r.x) + 0.5, r.y + 0.5, Math.round(r.w) - 1, r.h - 1);
    fill(ctx, C.ink, Math.round(r.x), r.y, 3, r.h);
    fill(ctx, C.ink, Math.round(r.x + r.w) - 3, r.y, 3, r.h);
    fill(ctx, C.accent, Math.round(this.navX(now)) - 1, 2, 2, NAV - 4);
    hline(ctx, C.edge, 0, NAV - 1, this.w);
  }
}
