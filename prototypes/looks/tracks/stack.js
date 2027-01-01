// 单计划的轨道：同一条时间轴，折行的长度不同。
// 折一天：一行一天，横向是钟点；折一周：一行七天，就是月历；折一个阶段：一行一个阶段，看整个计划。
import { TODAY, addDays, diffDays, fmt, store } from '../store.js';
import { ease, tween } from './motion.js';
import * as P from './paint.js';
import { C, clamp, fill, hline, lerp, mix, text, vline } from './paint.js';
import { DAY, END, dateOf, dayNo, dayView, daysNeeded, selFor, set, ui } from './ui.js';

const STRIP = 50; // 总轨道
const RULER = 26;
const ROW = 24;
const OPEN = 48; // 正在看的那天比别的行至少高出多少
const LEVELS = ['day', 'month', 'plan'];
const COUNT = dayNo(END) + 1;
const [FROM2, TO2] = [-5, COUNT + 8];
const weekOf = (n) => Math.floor((n + 1) / 7); // 零点那天是星期二
const colOf = (n) => (n + 1) % 7;
const part = (t, a, b) => ease(clamp((t - a) / (b - a), 0, 1));

export class Stack {
  head = 224;
  fold = 0; // 0 折一天，1 折一周，2 折一个阶段；中间是正在折
  view = dayView();
  span = [...this.view];
  scroll = 0;
  weeks = { from: 0, count: 5 };
  focus = { from: dayNo(TODAY), to: dayNo(TODAY), t: 1 };
  hits = [];
  travel = 0;

  constructor(redraw) {
    this.redraw = redraw;
  }

  resize(w, h) {
    const first = !this.w;
    // 高度变了，正在看的那天离底边还是那么多行
    const foot = () => (this.focus.to + 1) * ROW + this.open - this.viewH;
    const below = first ? 0 : Math.round((this.scroll - foot()) / ROW) * ROW;
    Object.assign(this, { w, h });
    this.scroll = foot() + below;
    if (first) {
      this.goto(ui.level, false);
      this.show(ui.date);
    }
    this.scroll = this.limit(this.scroll);
  }

  get laneW() {
    return this.w - this.head;
  }
  /** 轨道区从哪开始：总轨道在最远一档展开成下面的几行，自己收起来 */
  get stripH() {
    return Math.round(lerp(STRIP, 0, part(this.fold, 1, 2)));
  }
  get top() {
    return this.stripH + RULER;
  }
  get viewH() {
    return this.h - STRIP - RULER;
  }

  /** 正在看的那天多出来的高度：把零头也给它，上面的行就总是整行 */
  get open() {
    return OPEN + Math.max(0, (this.viewH - ROW - OPEN) % ROW);
  }

  /** 作息超出了看得见的一段就放宽；用户自己缩放过的不动 */
  follow() {
    const { span, view } = this;
    if (this.fold || span[0] !== view[0] || span[1] !== view[1]) return;
    const next = dayView();
    this.view = [Math.min(view[0], next[0]), Math.max(view[1], next[1])];
    this.span = [...this.view];
    this.tell();
  }

  // ---------- 翻到某一档、某一天、某个月 ----------
  goto(level, animate = true) {
    const to = LEVELS.indexOf(level);
    const from = this.fold;
    const span = [...this.span];
    if (to === 1) this.showMonth(from > 0.5 && animate);
    if (to === 0 && from > 0.5) this.show(ui.date, false);
    this.stop?.();
    const step = (t) => {
      this.fold = lerp(from, to, t);
      if (to || from) this.span = [lerp(span[0], this.view[0], t), lerp(span[1], this.view[1], t)];
      this.tell();
    };
    if (animate && from !== to) this.stop = tween(300 + 80 * (Math.abs(to - from) - 1), step);
    else {
      if (to === 0) this.span = [...this.view];
      step(1);
    }
  }
  /** 滚到能看见这一天；下面留两天，看得到接下来要学多少 */
  show(date, animate = true) {
    const n = dayNo(date);
    if (n !== this.focus.to) {
      this.focus = { from: this.focus.to, to: n, t: animate ? 0 : 1 };
      if (animate)
        tween(160, (t) => {
          this.focus.t = ease(t);
          this.redraw();
        });
    }
    const y = n * ROW;
    const [lo, hi] = [y + ROW + this.open + ROW * 2 - this.viewH, y - ROW];
    const goal = this.limit(clamp(this.scroll, lo, Math.max(lo, hi)));
    if (!animate) this.scroll = goal;
    else this.slide('scroll', goal);
    this.redraw();
  }
  slide(key, goal) {
    const from = this[key];
    this.stopSlide?.();
    if (from === goal) return;
    this.stopSlide = tween(180, (t) => {
      this[key] = lerp(from, goal, ease(t));
      this.redraw();
    });
  }
  limit = (scroll) => clamp(scroll, 0, Math.max(0, COUNT * ROW + this.open - this.viewH));

  showMonth(animate) {
    const [y, m] = ui.month.split('-').map(Number);
    const first = dayNo(`${ui.month}-01`);
    const next = dayNo(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`);
    const to = { from: weekOf(first), count: weekOf(next - 1) - weekOf(first) + 1 };
    const from = this.weeks;
    this.stopWeeks?.();
    if (!animate) this.weeks = to;
    else
      this.stopWeeks = tween(200, (t) => {
        const k = ease(t);
        this.weeks = { from: lerp(from.from, to.from, k), count: lerp(from.count, to.count, k) };
        this.redraw();
      });
  }

  tell() {
    const minutes = this.span[1] - this.span[0];
    ui.zoom =
      this.fold > 0
        ? 0.24 + this.fold * 0.34
        : 0.24 * clamp(Math.log(minutes / 60) / Math.log((this.view[1] - this.view[0]) / 60), 0, 1);
    ui.onZoom?.();
    this.redraw();
  }

  // ---------- 缩放和滚动 ----------
  setZoom(zoom) {
    this.stop?.();
    if (zoom < 0.24) {
      this.fold = 0;
      const minutes = 60 * Math.exp((zoom / 0.24) * Math.log((this.view[1] - this.view[0]) / 60));
      const x = store.now().minute;
      const k = clamp((x - this.span[0]) / (this.span[1] - this.span[0]), 0.1, 0.9);
      this.window(x - k * minutes, minutes);
    } else {
      if (this.fold === 0) this.showMonth(false);
      this.fold = clamp((zoom - 0.24) / 0.34, 0, 2);
      this.span = [...this.view];
    }
    this.tell();
  }
  /** 松开缩放尺，停到最近的一档 */
  zoomEnd() {
    const level = LEVELS[Math.round(this.fold)];
    if (level !== ui.level) set({ level, sel: selFor(level) });
    if (this.fold % 1) this.goto(level);
  }
  window(from, minutes) {
    const size = clamp(minutes, 60, DAY);
    const start = clamp(from, 0, DAY - size);
    this.span = [start, start + size];
  }
  /** 滚轮缩放：一天放到最大还往外缩，就折成月历，再缩是整个计划 */
  zoomAt(factor, x, y) {
    if (this.fold % 1) return;
    const [a, b] = this.span;
    const atEdge = factor < 1 ? this.fold > 0 || b - a >= DAY - 1 : this.fold > 0;
    if (atEdge) {
      this.travel += Math.log(factor);
      const to = this.fold - Math.sign(this.travel);
      if (Math.abs(this.travel) < 0.35 || to < 0 || to > 2) return;
      this.travel = 0;
      const date = this.hit(x, y).date;
      if (date && to < 1) set({ date });
      if (date && to === 1 && this.fold === 2) set({ month: date.slice(0, 7) });
      if (to === 1 && this.fold === 0) set({ month: ui.date.slice(0, 7) });
      set({ level: LEVELS[to], sel: selFor(LEVELS[to]) });
      return this.goto(LEVELS[to]);
    }
    this.travel = 0;
    const t = this.minuteAt(x);
    const size = clamp((b - a) / factor, 60, DAY);
    this.window(t - ((t - a) / (b - a)) * size, size);
    this.tell();
  }
  pan(dx, dy) {
    if (this.fold === 0) {
      this.stopSlide?.();
      this.scroll = this.limit(this.scroll + dy);
      if (dx) this.shift(dx);
      this.redraw();
    } else if (this.fold === 1) {
      this.travel += dy;
      if (Math.abs(this.travel) < 90) return;
      this.flip(Math.sign(this.travel));
      this.travel = 0;
    }
  }
  flip(step) {
    const [y, m] = ui.month.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1 + step, 1)).toISOString().slice(0, 7);
    if (at < dateOf(0).slice(0, 7) || at > END.slice(0, 7)) return;
    set({ month: at });
    this.showMonth(true);
  }
  shift(dx) {
    const minutes = this.span[1] - this.span[0];
    this.window(this.span[0] + (dx / this.laneW) * minutes, minutes);
    this.tell();
  }
  dragBy(dx, dy) {
    if (this.fold !== 0) return;
    this.shift(-dx);
    this.pan(0, -dy);
  }

  // ---------- 位置 ----------
  grown(n) {
    const { from, to, t } = this.focus;
    return this.open * ((n === to ? t : 0) + (n === from ? 1 - t : 0));
  }
  /** 第 n 天在「一行一天」里的上沿 */
  rowY(n) {
    const { from, to, t } = this.focus;
    return (
      this.top + n * ROW - this.scroll + this.open * ((n > to ? t : 0) + (n > from ? 1 - t : 0))
    );
  }
  X2 = (n) => this.head + ((n - FROM2) / (TO2 - FROM2)) * this.laneW;
  get dayW() {
    return this.laneW / (TO2 - FROM2);
  }
  stages() {
    return this.plan.stages;
  }
  stageH() {
    return Math.min(168, (this.h - RULER) / this.stages().length);
  }
  stageOf(date) {
    const list = this.stages();
    const i = list.findIndex((s) => s.start && date >= s.start && (!s.end || date <= s.end));
    return i < 0 ? list.length - 1 : i;
  }
  /** 某一天现在占的格子 */
  cell(n) {
    const day = { x: this.head, y: this.rowY(n), w: this.laneW, h: ROW + this.grown(n) };
    if (this.fold === 0) return day;
    const cw = this.laneW / 7;
    const rh = (this.viewH + STRIP - this.stripH) / this.weeks.count;
    const week = {
      x: this.head + colOf(n) * cw,
      y: this.top + (weekOf(n) - this.weeks.from) * rh,
      w: cw,
      h: rh,
    };
    if (this.fold <= 1) {
      // 先变窄、排成阶梯，再并成一行
      const [a, b] = [part(this.fold, 0, 0.7), part(this.fold, 0.3, 1)];
      return {
        x: lerp(day.x, week.x, a),
        w: lerp(day.w, week.w, a),
        y: lerp(day.y, week.y, b),
        h: lerp(day.h, week.h, b),
      };
    }
    const sh = this.stageH();
    const stage = {
      x: this.X2(n),
      w: this.dayW,
      y: this.top + this.stageOf(dateOf(n)) * sh,
      h: sh,
    };
    return mix(week, stage, part(this.fold, 1, 2));
  }
  /** 第 n 天从 from 到 to 的一段画在哪；done 是它前面已经学了多少分钟（立成柱子时用） */
  place(n, from, to, done, box = this.cell(n)) {
    const [a, b] = this.span;
    const s = part(this.fold, 0.3, 1);
    const inset = lerp(0, 8, s);
    const k = (box.w - inset * 2) / (b - a);
    const pad = box.h > ROW + 4 ? 6 : 3;
    const lying = {
      x: box.x + inset + (from - a) * k,
      w: (to - from) * k,
      y: box.y + lerp(pad, 25, s),
      h: Math.max(3, lerp(box.h - pad * 2, box.h - 25 - 17, s)),
    };
    if (this.fold <= 1) return lying;
    const x = Math.round(this.X2(n));
    const { base, scale } = this.stageBars(this.stageOf(dateOf(n)));
    const standing = {
      x,
      w: Math.max(1, Math.round(this.X2(n + 1)) - x - 1),
      y: base - (done + to - from) * scale,
      h: (to - from) * scale,
    };
    return mix(lying, standing, part(this.fold, 1, 2));
  }
  stageBars(i) {
    const h = this.stageH();
    const base = this.top + (i + 1) * h - 10;
    return { base, scale: (h - 44) / (this.plan.daily * 1.35) };
  }

  get pxPerMinute() {
    return this.laneW / (this.span[1] - this.span[0]);
  }
  boxOf({ date, from, to }) {
    return this.place(dayNo(date), from, to, 0);
  }
  minuteAt = (x) => this.span[0] + ((x - this.head) / this.laneW) * (this.span[1] - this.span[0]);
  dateAt(x, y) {
    if (this.fold >= 1.5)
      return dateOf(clamp(Math.floor(FROM2 + (x - this.head) / this.dayW), 0, COUNT - 1));
    for (let n = 0; n < COUNT; n += 1) {
      const r = this.cell(n);
      if (y >= r.y && y < r.y + r.h && (this.fold < 0.5 || (x >= r.x && x < r.x + r.w)))
        return dateOf(n);
    }
    return null;
  }
  timeAt = (x, y) => ({ date: this.dateAt(x, y), minute: this.minuteAt(x) });

  hit(x, y) {
    if (y < this.stripH) return { kind: x < this.head ? 'none' : 'strip', ...this.stripHit(x) };
    if (y < this.top) return { kind: 'ruler' };
    for (let i = this.hits.length - 1; i >= 0; i -= 1) {
      const it = this.hits[i];
      if (!P.inside(it.r, x, y)) continue;
      if (it.kind !== 'clip' || it.r.w < 14) return it;
      const s = it.session;
      const near = [x - it.r.x, it.r.x + it.r.w - x];
      const edge =
        it.from === s.from && near[0] < 6 ? 'l' : it.to === s.to && near[1] < 6 ? 'r' : null;
      return { ...it, edge };
    }
    const date = this.dateAt(x, y);
    if (!date) return { kind: 'none' };
    if (this.fold >= 1.5) return { kind: 'none', date };
    if (x < this.head) return this.fold < 0.5 ? { kind: 'head', date } : { kind: 'none' };
    return {
      kind: this.fold < 0.5 ? 'blank' : 'day',
      date,
      planId: this.plan.id,
      minute: this.minuteAt(x),
    };
  }

  // ---------- 画 ----------
  draw(ctx) {
    this.plan = store.plans()[0];
    this.hits = [];
    const { w, h, fold, top } = this;
    fill(ctx, C.panel, 0, 0, w, h);

    // 只画看得见的日子
    const days = [];
    for (let n = 0; n < COUNT; n += 1) {
      const r = this.cell(n);
      if (r.y + r.h > top && r.y < h)
        days.push({ n, r, date: dateOf(n), data: store.day(dateOf(n)) });
    }
    const lost = fold < 0.5 && !days.some((d) => d.date === TODAY);
    if (lost !== ui.lost) set({ lost });
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, w, h - top);
    ctx.clip();
    const far = part(fold, 1, 2);
    const alpha = {
      day: 1 - part(fold, 0, 0.3),
      week: Math.max(0, 1 - Math.abs(fold - 1) * 3),
      far,
    };
    if (far < 1) for (const d of days) this.cellGround(ctx, d, 1 - far);
    if (far > 0) this.stageGround(ctx, far);
    if (alpha.day > 0) this.hours(ctx, days, alpha.day);
    for (const d of days) this.sessions(ctx, d, alpha);
    this.now(ctx, false);
    if (alpha.day > 0) for (const d of days) this.dayRow(ctx, d, alpha.day);
    if (alpha.week > 0) for (const d of days) this.dayCell(ctx, d, alpha.week);
    if (alpha.week > 0) this.weekHeads(ctx, alpha.week);
    if (far > 0) this.stageHeads(ctx, far);
    ctx.restore();

    if (this.stripH > 1) this.strip(ctx);
    this.ruler(ctx, alpha);
    this.now(ctx, true);
    vline(ctx, C.edge, this.head, this.stripH, h);
  }

  cellGround(ctx, { n, r, date, data }, alpha) {
    const rest = !data.target;
    const other = this.fold > 0.5 && date.slice(0, 7) !== ui.month;
    ctx.globalAlpha = alpha;
    const open = this.fold < 0.5 && this.grown(n) > 0;
    fill(ctx, open ? C.field : other ? C.void : rest ? C.rest : C.lane, r.x, r.y, r.w, r.h);
    if (this.fold > 0) vline(ctx, C.edge, r.x, r.y, r.h);
    const monday = colOf(n) === 0;
    hline(ctx, this.fold > 0.5 || monday || open ? '#9da09f' : C.line, r.x, r.y, r.w);
    if (open) hline(ctx, '#9da09f', r.x, r.y + r.h - 1, r.w);
    ctx.globalAlpha = 1;
  }

  /** 钟点的格线；还没到的时间没有格子 */
  hours(ctx, days, alpha) {
    const ppm = this.laneW / (this.span[1] - this.span[0]);
    const step = P.stepFor(ppm, 26);
    const now = store.now().minute;
    ctx.globalAlpha = alpha;
    for (const { r, date } of days) {
      if (date > TODAY) continue;
      for (let t = Math.ceil(this.span[0] / step) * step; t < this.span[1]; t += step) {
        if (date === TODAY && t > now) break;
        vline(
          ctx,
          t % 60 ? '#d3d6d5' : C.line,
          this.head + (t - this.span[0]) * ppm,
          r.y + 1,
          r.h - 1,
        );
      }
    }
    ctx.globalAlpha = 1;
  }

  sessions(ctx, { n, r, date, data }, alpha) {
    const { fold } = this;
    let done = 0;
    ctx.save();
    if (fold <= 1) {
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
    }
    for (const p of P.pieces(data, this.plan.id)) {
      const box = this.place(n, p.from, p.to, done, r);
      done += p.to - p.from;
      if (box.x > r.x + r.w || box.x + box.w < r.x - 400) continue;
      P.clip(ctx, box, {
        ...p,
        minutes: fold === 0 ? p.to - p.from : 0,
        selected: p.selected && fold < 1.5,
      });
      if (alpha.day > 0) {
        ctx.globalAlpha = alpha.day;
        P.words(ctx, box, p, this.head);
        ctx.globalAlpha = 1;
      }
      if (fold < 0.5 && p.session.id !== 'draft')
        this.hits.push({ r: box, kind: 'clip', date, ...p });
    }
    ctx.restore();
    if (date === TODAY && fold < 1) this.remaining(ctx, n, r, data, alpha.day);
  }

  /** 今天还差的，接在播放头后面 */
  remaining(ctx, n, r, data, alpha) {
    const left = data.entries[0]?.left ?? 0;
    if (left <= 30 || alpha <= 0) return;
    const now = store.now().minute;
    const box = this.place(n, now, now + left / 60, 0, r);
    const at = { x: box.x + 1, y: box.y, w: box.w - 2, h: box.h };
    ctx.globalAlpha = alpha;
    P.remaining(ctx, at, left / 60);
    ctx.globalAlpha = 1;
  }

  /** 一行一天：左边是日期和学了多少，正在看的那天展开 */
  dayRow(ctx, { n, r, date, data }, alpha) {
    const entry = data.entries[0];
    const full = this.plan.daily * 1.35;
    const grown = this.grown(n) / this.open;
    const hover = this.hover?.date === date && ['head', 'blank', 'clip'].includes(this.hover.kind);
    const live = date === TODAY && store.timer().running;
    ctx.globalAlpha = alpha;
    fill(ctx, grown ? C.field : hover ? '#d6d8d7' : C.panel, 0, r.y, this.head, r.h);
    if (grown) fill(ctx, C.ink, 0, r.y, 3, r.h);
    hline(ctx, colOf(n) === 0 || grown ? '#9da09f' : '#bfc1c0', 0, r.y, this.head);
    if (grown > 0.6) {
      ctx.globalAlpha = alpha * ((grown - 0.6) / 0.4);
      const name = fmt.dayName(date);
      const sub =
        name === fmt.date(date) ? fmt.weekday(date) : `${fmt.date(date)} ${fmt.weekday(date)}`;
      P.headCard(
        ctx,
        { y: r.y, h: r.h, head: this.head },
        {
          title: name,
          sub,
          studied: data.studied,
          target: data.target,
          max: full,
          note: P.verdict(entry, date),
          live,
        },
      );
    } else {
      const y = r.y + ROW / 2 + 4;
      const quiet = date > TODAY || (!data.target && !data.studied);
      const color = quiet ? C.ink2 : C.ink;
      const [, m, d] = date.split('-').map(Number);
      text(ctx, `${m}/${d}`, 44, y, { align: 'right', color, weight: d === 1 ? 600 : 400 });
      text(ctx, fmt.weekdayShort(date), 50, y, { size: 11.5, color });
      P.gauge(ctx, 84, r.y + 9, 88, 6, {
        studied: data.studied,
        target: data.target,
        max: full,
        live,
      });
      const value =
        date > TODAY
          ? data.target
            ? fmt.hm(data.target)
            : ''
          : data.studied
            ? fmt.hm(data.studied / 60)
            : data.target
              ? '0:00'
              : '';
      text(ctx, value || '休息', this.head - 12, y, {
        align: 'right',
        color,
        weight: !quiet && entry?.left <= 30 ? 600 : 400,
      });
    }
    ctx.globalAlpha = alpha;
    this.hits.push({ r: { x: 0, y: r.y, w: this.head, h: r.h }, kind: 'head', date });

    // 轨道上的附注：阶段从哪天开始、没学够、调入调出
    const y = grown > 0.6 ? r.y + r.h / 2 + 4 : r.y + ROW / 2 + 4;
    const x = this.head + 10;
    const stage = this.stages().find((s, i) => i && s.start === date);
    if (stage && this.plan.staged) {
      hline(ctx, C.ink, this.head, r.y, this.laneW, 2);
      text(ctx, stage.name, x, r.y + 16, { size: 11.5, weight: 600 });
    } else if (grown > 0.6 && !data.sessions.length && !(date === TODAY && data.target))
      text(
        ctx,
        !data.target
          ? '休息日'
          : date > TODAY
            ? `目标 ${fmt.minutes(data.target)}`
            : '没有学习记录',
        x + 2,
        y,
        { color: C.ink2 },
      );
    let right = this.w - 10;
    if (entry?.pending) {
      const label = `没学够 ${fmt.minutes(entry.pending)}`;
      ctx.font = '600 11.5px Bahnschrift, "HarmonyOS Sans SC"';
      const w = Math.ceil(ctx.measureText(label).width) + 16;
      const box = { x: right - w, y: Math.round(r.y + r.h / 2 - 9), w, h: 18 };
      const hot = this.hover?.kind === 'pending';
      fill(ctx, hot ? C.ink : C.field, box.x, box.y, box.w, box.h);
      P.hollow(ctx, box, { dash: hot ? [] : [3, 2], color: C.ink });
      text(ctx, label, box.x + 8, box.y + 13, {
        size: 11.5,
        weight: 600,
        color: hot ? '#fff' : C.ink,
      });
      this.hits.push({ r: box, kind: 'pending', date });
      right = box.x - 8;
    }
    if (entry?.incoming || entry?.outgoing)
      text(ctx, moveText(entry), right, y, { size: 11.5, align: 'right', color: C.ink2 });
    ctx.globalAlpha = 1;
  }

  /** 月历的一格：日期、学了多少、那天几点学的、离目标差多少 */
  dayCell(ctx, { r, date, data }, alpha) {
    const entry = data.entries[0];
    const out = date.slice(0, 7) !== ui.month;
    ctx.globalAlpha = alpha;
    const color = out || date > TODAY || (!data.target && !data.studied) ? C.ink2 : C.ink;
    const day = Number(date.slice(8));
    if (date === TODAY) fill(ctx, C.ink, r.x + 1, r.y + 1, 26, 20);
    text(ctx, day === 1 ? P.md(date) : day, r.x + (date === TODAY ? 14 : 8), r.y + 16, {
      size: 13,
      weight: 600,
      color: date === TODAY ? '#fff' : color,
      align: date === TODAY ? 'center' : 'left',
    });
    const value = date > TODAY ? data.target : data.studied / 60;
    if (value > 0.5 || (data.target && date <= TODAY))
      text(ctx, fmt.hm(value), r.x + r.w - 8, r.y + 16, {
        align: 'right',
        color,
        weight: date <= TODAY && entry?.left <= 30 ? 600 : 400,
      });
    if (entry?.incoming || entry?.outgoing)
      text(ctx, moveText(entry), r.x + r.w - 44, r.y + 16, {
        size: 11,
        align: 'right',
        color: C.ink2,
        max: r.w - 90,
      });
    if (data.target || data.studied)
      P.gauge(ctx, r.x + 8, r.y + r.h - 12, r.w - 16, 5, {
        studied: data.studied,
        target: data.target,
        max: this.plan.daily * 1.35,
        live: date === TODAY && store.timer().running,
      });
    const picked = ui.sel.type === 'day' && ui.date === date;
    if (picked || (this.hover?.kind === 'day' && this.hover.date === date)) {
      const line = picked ? 2 : 1;
      ctx.strokeStyle = picked ? C.ink : C.ink2;
      ctx.lineWidth = line;
      ctx.strokeRect(
        Math.round(r.x) + line / 2,
        Math.round(r.y) + line / 2,
        Math.round(r.w) - line + 1,
        Math.round(r.h) - line + 1,
      );
    }
    ctx.globalAlpha = 1;
  }

  /** 折一周时左边是每周的合计 */
  weekHeads(ctx, alpha) {
    const rh = (this.viewH + STRIP - this.stripH) / this.weeks.count;
    ctx.globalAlpha = alpha;
    fill(ctx, C.panel, 0, this.top, this.head, this.h);
    for (let i = Math.floor(this.weeks.from); i <= this.weeks.from + this.weeks.count; i += 1) {
      const y = this.top + (i - this.weeks.from) * rh;
      const list = Array.from({ length: 7 }, (_, c) => i * 7 - 1 + c).filter(
        (n) => n >= 0 && n < COUNT,
      );
      if (!list.length || y > this.h) continue;
      const days = list.map((n) => store.day(dateOf(n)));
      const studied = days.reduce((s, d) => s + d.studied, 0);
      const target = days.reduce((s, d) => s + d.target, 0);
      const [a, b] = [dateOf(list[0]), dateOf(list.at(-1))];
      const now = a <= TODAY && b >= TODAY;
      hline(ctx, '#9da09f', 0, y, this.head);
      P.headCard(
        ctx,
        { y, h: Math.max(rh, 50), head: this.head },
        {
          title: `${shortDate(a)} – ${shortDate(b)}`,
          sub: now ? '本周' : '',
          studied,
          target,
          max: this.plan.daily * 7,
          note:
            a > TODAY || now
              ? ''
              : studied >= target * 60 - 60
                ? '达标'
                : `差 ${fmt.hm(target - studied / 60)}`,
          live: false,
        },
      );
    }
    ctx.globalAlpha = 1;
  }

  // ---------- 折一个阶段 ----------
  /** 照现在的速度，各阶段做到哪天：做完的不算，没开始的接着往后排 */
  forecast() {
    let from = TODAY;
    return this.stages().map((s) => {
      if (s.state === 'done') return null;
      const need = daysNeeded(this.plan, s.estimate - s.studied / 60);
      if (need === null) return null;
      const start = s.state === 'current' ? from : addDays(from, 1);
      from = addDays(from, need);
      return { start, end: from };
    });
  }

  stageGround(ctx, alpha) {
    const h = this.stageH();
    const ends = this.forecast();
    const due = this.X2(dayNo(this.plan.due) + 1);
    ctx.globalAlpha = alpha;
    fill(ctx, C.panel, this.head, this.top, this.laneW, this.h);
    this.stages().forEach((s, i) => {
      const y = this.top + i * h;
      const { base } = this.stageBars(i);
      fill(ctx, C.void, this.head, y, this.laneW, h);
      const from = s.start ? this.X2(dayNo(s.start)) : null;
      const to = s.end ? this.X2(dayNo(s.end) + 1) : s.due ? this.X2(dayNo(s.due) + 1) : null;
      if (from !== null && to !== null) fill(ctx, C.lane, from, y, to - from, h);
      for (let n = 0; n < COUNT; n += 1)
        if (dateOf(n).endsWith('-01')) vline(ctx, '#adb0af', this.X2(n), y, h);
      const small = { size: 11.5 };
      const late = s.due && P.lateText(diffDays(s.due, s.end ?? ends[i]?.end ?? s.due));
      // 期限或做完的那天：一条竖线，说明写在线后面
      const line = to === null ? Infinity : Math.round(to);
      if (to !== null) {
        vline(ctx, C.ink, line - 1, y, h, 2);
        const label = s.end ? `${P.md(s.end)}做完` : `期限 ${P.md(s.due)}`;
        text(ctx, label, line + 8, y + 18, { ...small, weight: 600 });
        if (s.end && late)
          text(ctx, `比期限${late}`, line + 8, y + 34, { ...small, color: C.ink2 });
      }
      if (ends[i]) {
        const a = this.X2(dayNo(ends[i].start)) + (s.state === 'current' ? 3 : 1);
        const b = this.X2(dayNo(ends[i].end) + 1);
        const tall = (this.plan.average / 60) * this.stageBars(i).scale;
        P.hollow(ctx, { x: a, y: base - tall, w: b - a - 1, h: tall }, { dash: [4, 3] });
        const [x, bottom] = [a + 8, base - tall - 6];
        P.overLine(ctx, '照现在的速度', x, bottom - 15, line, { ...small, color: C.ink2 });
        // 放不下时只写日期，早晚几天属性区里有
        const done = `${P.md(ends[i].end)}做完`;
        const full = late ? `${done}，${late}` : done;
        P.overLine(ctx, P.fits(ctx, full, line - x - 8) ? full : done, x, bottom, line, small);
      }
      hline(ctx, C.edge, this.head, y, this.laneW);
    });
    const bottom = this.top + this.stages().length * h;
    hline(ctx, C.edge, 0, bottom, this.w);
    vline(ctx, C.ink, due - 1, this.top, bottom - this.top, 2);
    text(ctx, `计划期限 ${P.md(this.plan.due)}`, due - 9, bottom - 12, {
      size: 11.5,
      weight: 600,
      align: 'right',
    });
    ctx.globalAlpha = 1;
  }

  stageHeads(ctx, alpha) {
    const h = this.stageH();
    ctx.globalAlpha = alpha;
    fill(ctx, C.panel, 0, this.top, this.head, this.h);
    this.stages().forEach((s, i) => {
      const y = this.top + i * h;
      const picked = ui.sel.type === 'stage' && ui.sel.id === s.id;
      const hover = this.hover?.kind === 'stage' && this.hover.id === s.id;
      if (picked || hover) fill(ctx, picked ? C.field : '#d6d8d7', 0, y, this.head, h);
      if (picked) fill(ctx, C.ink, 0, y, 3, h);
      hline(ctx, C.edge, 0, y, this.head);
      const state = { done: '已做完', current: '进行中', upcoming: '还没开始' }[s.state];
      P.headCard(
        ctx,
        { y, h, head: this.head },
        {
          title: s.name,
          sub: state,
          studied: s.studied,
          target: s.estimate,
          max: Math.max(s.estimate, s.studied / 60),
          note: s.start ? fmt.percent(s.progress) : '',
          hours: true,
          live: s.state === 'current',
        },
      );
      if (s.goal && h > 84) text(ctx, s.goal, 14, y + 76, { color: C.ink2, max: this.head - 26 });
      this.hits.push({ r: { x: 0, y, w: this.w, h }, kind: 'stage', id: s.id });
    });
    ctx.globalAlpha = 1;
  }

  // ---------- 现在 ----------
  now(ctx, flag) {
    const n = dayNo(TODAY);
    const minute = store.now().minute;
    const r = this.cell(n);
    const { fold, top, h } = this;
    const far = part(fold, 1, 2);
    const near = 1 - part(fold, 0, 0.5);
    const x = lerp(this.place(n, minute, minute, 0, r).x, this.X2(n + minute / DAY), far);
    if (x < this.head || x > this.w) return;
    const bottom = lerp(r.y + r.h, top + this.stages().length * this.stageH(), far);
    if (flag) {
      if (near > 0.5) P.playhead(ctx, x, top, top, store.now().text);
      if (far > 0.5) P.playhead(ctx, x, top, top, '今天');
      return;
    }
    // 过去的日子上只是一条细线：往上看就是前些天的这个时候在做什么
    ctx.globalAlpha = near * 0.45;
    fill(ctx, C.accent, Math.round(x) - 0.5, top, 1, Math.max(0, Math.min(r.y, h) - top));
    ctx.globalAlpha = 1;
    fill(ctx, C.accent, Math.round(x) - 1, lerp(r.y, top, far), 2, bottom - lerp(r.y, top, far));
  }

  ruler(ctx, alpha) {
    const { head, stripH: y, w } = this;
    const bottom = y + RULER;
    fill(ctx, C.panel, 0, y, w, RULER);
    ctx.save();
    ctx.beginPath();
    ctx.rect(head, y, this.laneW, RULER);
    ctx.clip();
    if (alpha.day > 0) {
      ctx.globalAlpha = alpha.day;
      const ppm = this.laneW / (this.span[1] - this.span[0]);
      const step = P.stepFor(ppm, 56);
      const fine = P.stepFor(ppm, 7);
      for (let t = Math.ceil(this.span[0] / fine) * fine; t <= this.span[1]; t += fine) {
        const long = t % step === 0;
        const x = head + (t - this.span[0]) * ppm;
        vline(ctx, long ? C.ink2 : '#8b8e8d', x, bottom - (long ? 9 : 4), long ? 9 : 4);
        if (long)
          text(ctx, t % 60 || step < 60 ? fmt.time(t) : t / 60, x + 4, bottom - 8, {
            size: 11.5,
            color: C.ink2,
          });
      }
    }
    if (alpha.week > 0) {
      ctx.globalAlpha = alpha.week;
      for (let c = 0; c < 7; c += 1) {
        const x = head + (c * this.laneW) / 7;
        vline(ctx, C.edge, x, y, RULER);
        text(ctx, `周${'一二三四五六日'[c]}`, x + 8, bottom - 8, { color: C.ink2 });
      }
    }
    if (alpha.far > 0) {
      ctx.globalAlpha = alpha.far;
      for (let n = 0; n < COUNT; n += 1) {
        const date = dateOf(n);
        if (colOf(n) === 0) vline(ctx, '#8b8e8d', this.X2(n), bottom - 4, 4);
        if (!date.endsWith('-01')) continue;
        vline(ctx, C.ink2, this.X2(n), bottom - 18, 18);
        const m = Number(date.slice(5, 7));
        text(ctx, m === 1 ? `${date.slice(0, 4)}年1月` : `${m}月`, this.X2(n) + 5, bottom - 8, {
          size: 11.5,
          color: C.ink2,
        });
      }
    }
    ctx.restore();
    hline(ctx, C.edge, 0, bottom - 1, w);
  }

  // ---------- 总轨道：整个计划，阶段是上面的大段 ----------
  stripX = (n) => this.head + 1 + (n / COUNT) * (this.laneW - 2);
  /** 下面看得见的是哪些天 */
  stripBox() {
    const [a, b] =
      this.fold < 0.5
        ? [this.scroll / ROW, (this.scroll + this.viewH - this.open) / ROW]
        : [this.weeks.from * 7 - 1, (this.weeks.from + this.weeks.count) * 7 - 1];
    const [x, end] = [this.stripX(Math.max(0, a)), this.stripX(Math.min(COUNT, b))];
    return { x, y: 2, w: Math.max(10, end - x), h: STRIP - 5 };
  }
  stripHit(x) {
    const r = this.stripBox();
    return { part: x >= r.x - 2 && x <= r.x + r.w + 2 ? 'body' : 'out' };
  }
  stripDrag(part, x, dx) {
    const day = COUNT / this.laneW;
    const n = clamp(Math.floor((x - this.head) * day), 0, COUNT - 1);
    if (this.fold < 0.5) {
      this.scroll = this.limit(
        part === 'out' ? n * ROW - this.viewH / 2 : this.scroll + dx * day * ROW,
      );
      this.redraw();
    } else if (dateOf(n).slice(0, 7) !== ui.month) {
      set({ month: dateOf(n).slice(0, 7) });
      this.showMonth(true);
    }
  }

  strip(ctx) {
    const { plan } = this;
    const alpha = 1 - part(this.fold, 1, 1.6);
    const H = STRIP;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, this.w, this.stripH);
    ctx.clip();
    fill(ctx, '#bfc1c0', 0, 0, this.w, H);
    text(ctx, plan.name, 14, 20, { size: 13, weight: 600, max: this.head - 24 });
    const done = 14 + text(ctx, fmt.hours(plan.studied / 60), 14, 39, { size: 13, weight: 600 });
    text(ctx, ` / ${fmt.hours(plan.estimate)} 小时`, done, 39, { color: C.ink2 });
    text(ctx, fmt.percent(plan.progress), this.head - 12, 39, { align: 'right', color: C.ink2 });
    ctx.globalAlpha = alpha;
    const ends = this.forecast();
    const base = H - 7;
    let named = 0; // 当前阶段的名字写到哪
    this.stages().forEach((s, i) => {
      const last = this.stages()[i - 1];
      const from = s.start ?? (last?.due > ends[i]?.start ? last.due : ends[i]?.start);
      const to = s.end ?? s.due ?? ends[i]?.end ?? plan.due;
      if (!from) return;
      const x = Math.round(this.stripX(Math.max(0, dayNo(from))));
      const r = {
        x,
        y: 4,
        w: Math.round(this.stripX(Math.min(COUNT, dayNo(to) + 1))) - x - 1,
        h: H - 10,
      };
      if (s.start) fill(ctx, s.state === 'done' ? '#cfd1d0' : C.field, r.x, r.y, r.w, r.h);
      else P.hollow(ctx, r);
      this.hits.push({ r, kind: 'stage', id: s.id });
      if (plan.staged) {
        const wide = text(ctx, s.name, r.x + 6, 17, {
          size: 11.5,
          weight: s.state === 'current' ? 600 : 400,
          color: s.state === 'current' ? C.ink : C.ink2,
          max: r.w - 10,
        });
        if (s.state === 'current') named = r.x + 6 + wide;
      }
    });
    const unit = this.laneW / COUNT;
    for (const [n, d] of plan.days.entries()) {
      const tall = Math.min(22, (d.studied / 60 / (plan.daily * 1.3)) * 22);
      if (tall) fill(ctx, '#7f8281', this.stripX(n), base - tall, Math.max(1, unit - 1), tall);
    }
    const r = this.stripBox();
    this.stripForecast(ctx, ends, Math.max(r.x + r.w, named));
    ctx.strokeStyle = C.ink;
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(r.x) + 0.5, r.y + 0.5, Math.round(r.w) - 1, r.h - 1);
    fill(ctx, C.ink, Math.round(r.x), r.y, 3, r.h);
    fill(ctx, C.ink, Math.round(r.x + r.w) - 3, r.y, 3, r.h);
    fill(
      ctx,
      C.accent,
      Math.round(this.stripX(dayNo(TODAY) + store.now().minute / DAY)) - 1,
      2,
      2,
      H - 5,
    );
    ctx.globalAlpha = 1;
    hline(ctx, C.edge, 0, this.stripH - 1, this.w);
    ctx.restore();
  }

  /** 当前阶段剩下的那一截里，写照现在的速度哪天做完 */
  stripForecast(ctx, ends, from) {
    const i = this.stages().findIndex((s) => s.state === 'current');
    const s = this.stages()[i];
    if (!ends[i]) return;
    const x = Math.max(this.stripX(dayNo(TODAY) + 1), from) + 9;
    const max = this.stripX(dayNo(s.due ?? this.plan.due)) - x - 4;
    const late = s.due ? P.lateText(diffDays(s.due, ends[i].end)) : '';
    const full = `${P.md(ends[i].end)}做完${late && `，${late}`}`;
    ctx.font = '600 11.5px Bahnschrift, "HarmonyOS Sans SC"';
    const value = ctx.measureText(full).width <= max ? full : late;
    if (!value || max < 74) return;
    text(ctx, '照现在的速度', x, 18, { size: 11.5, color: C.ink2 });
    text(ctx, value, x, 34, { size: 11.5, weight: 600 });
  }
}

const shortDate = (date) => date.slice(5).split('-').map(Number).join('/');
const moveText = (e) =>
  e.incoming ? `调入 ${fmt.minutes(e.incoming)}` : `调出 ${fmt.minutes(e.outgoing)}`;
