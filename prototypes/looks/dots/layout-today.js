// 「今天」：点按日子排。单计划把整个计划按周铺开；多计划四片并排，同一行是同一周。
import { addDays, diffDays, fmt, store, TODAY, weekdayOf } from '../store.js';
import { C, sizeOf } from './dots.js';
import { columnsOf, ROWS, write } from './glyphs.js';
import {
  ahead,
  fills,
  firstHour,
  forecast,
  mondayOf,
  need,
  QUARTER,
  recentDays,
  slots,
} from './model.js';

const HOT_BASE = [150, 52, 24];
const HOT_SMALL = [196, 66, 28]; // 点小的时候底色亮一点，刚开头也看得见
const isOpen = (planId, date) => {
  const t = store.timer();
  return date === TODAY && (t.otherRunning?.id ?? (t.running ? t.planId : null)) === planId;
};

/** 某天某计划学过的点。正在走的那一个永远在，哪怕刚开头 */
export function studiedDots(planId, date, seconds) {
  const list = fills(seconds).map((f, i) => ({ f, i }));
  if (!isOpen(planId, date)) return list;
  const i = Math.floor(seconds / QUARTER / 60);
  if (list.length <= i) list.push({ i, f: 0 });
  list[i] = { i, f: Math.max(0.04, seconds / QUARTER / 60 - i), hot: true };
  return list;
}
export const paintOf = (dot, color, big) =>
  dot.hot
    ? { c: C.hot, b: big ? HOT_BASE : HOT_SMALL, f: dot.f }
    : { c: color, b: C.need, f: dot.f };

// ---------- 读数 ----------
/** 计时器上现在写什么 */
/** 点场里的日期不写年份，左边的月份已经是连着的 */
export const short = (date) => `${Number(date.slice(5, 7))}月${Number(date.slice(8))}日`;

export function readout(ui) {
  if (ui.date !== TODAY) {
    const day = store.day(ui.date);
    const future = ui.date > TODAY;
    return {
      text: fmt.hm(future ? day.target : day.studied / 60),
      label: future ? '今天目标' : '已学',
      color: future ? C.add : day.studied ? C.white : C.hole,
    };
  }
  const t = store.timer();
  const drag = ui.drag ?? 0;
  const studied = Math.max(0, t.studied + drag);
  const left = t.target * 60 - studied;
  const color = t.running || drag ? C.white : C.add;
  if (ui.show === 'done' || !t.target) return { text: fmt.clock(studied), color };
  return left > 0
    ? { text: fmt.clock(Math.ceil(left)), color }
    : { text: `+${fmt.clock(-left)}`, color, extra: true };
}
export function readoutDots(ui, rect) {
  const { text, color } = readout(ui);
  const columns = Math.max(columnsOf(text), 26);
  const pitch = Math.min(Math.floor(rect.width / columns), Math.floor(rect.height / ROWS));
  const y = rect.top + (rect.height - ROWS * pitch) / 2;
  return write(text, { x: rect.left - pitch * 0.1, y, pitch, color, key: 'read' });
}

// ---------- 今天目标：读数下面的一排点 ----------
export function goalDots(entry, date, rect, { max = 10, tag = 'goal', limit = 32 } = {}) {
  const studied = studiedDots(entry.planId, date, entry.studied);
  const target = need(entry.target);
  const per = Math.max(max, target);
  const pitch = Math.min(limit, Math.floor(rect.width / per));
  const d = sizeOf(pitch, 0.7);
  const total = Math.max(studied.length, target);
  const rows = Math.ceil(total / per);
  const top = rect.top + (rect.height - rows * pitch) / 2;
  return Array.from({ length: total }, (_, i) => {
    const dot = studied[i];
    const left = Math.max(0, entry.target - entry.studied / 60);
    const m = dot
      ? { kind: 'studied', planId: entry.planId, date, i }
      : date === TODAY
        ? { kind: 'today', planId: entry.planId, left }
        : { kind: date < TODAY ? 'missed' : 'target', planId: entry.planId, date, minutes: left };
    return {
      k: `${tag}:${entry.planId}:${i}`,
      x: rect.left + ((i % per) + 0.5) * pitch - (pitch - d) / 2,
      y: top + (Math.floor(i / per) + 0.5) * pitch,
      d,
      m,
      ...(dot
        ? paintOf(dot, C.white, d > 12)
        : { c: date < TODAY ? C.hole : C.need, ring: date < TODAY }),
    };
  });
}

// ---------- 单计划：整个计划按周铺开 ----------
const AXIS = 44;
const HEAD = 26;
const WEEKDAYS = 18; // 最上面一行周几
const DAY = 10; // 一天的格子至少留 10 个点

/** 每个阶段占哪几周 */
export function weekSections(plan) {
  const plans = ahead(plan);
  const sections = plan.stages
    .filter((s) => s.start || plans.some((p) => p.stageId === s.id))
    .map((stage) => {
      const own = plans.filter((p) => p.stageId === stage.id);
      const from = stage.start ?? own[0].date;
      const to = stage.end ?? own.at(-1)?.date ?? TODAY;
      return { stage, from, to, own };
    });
  const last = sections.at(-1);
  last.until = last.to < plan.due ? plan.due : last.to;
  for (const s of sections) {
    s.first = mondayOf(s.from);
    s.weeks = diffDays(s.first, mondayOf(s.until ?? s.to)) / 7 + 1;
  }
  return sections;
}
export const sectionRows = (sections) => sections.reduce((sum, s) => sum + s.weeks, 0);
export const sectionHeads = (sections) => WEEKDAYS + sections.length * HEAD;

export function weekField(plan, rect, pitch, ui) {
  const dots = [];
  const labels = [];
  const d = sizeOf(pitch);
  const byDay = new Map(plan.days.map((it) => [it.date, it]));
  const group = Math.min(DAY + 4, Math.floor((rect.width - AXIS - 5 * pitch) / 6 / pitch));
  const sections = weekSections(plan);
  let y = rect.top;
  let month = '';
  for (let n = 0; n < 7; n += 1)
    labels.push({
      x: rect.left + AXIS + n * group * pitch,
      y,
      text: `周${'一二三四五六日'[n]}`,
      cls: weekdayOf(ui.date) === n ? 'mid small' : 'dim small',
    });
  y += WEEKDAYS;
  for (const { stage, from, to, own, first, weeks, until } of sections) {
    const done = stage.state === 'done';
    if (plan.staged)
      labels.push(
        { x: rect.left + AXIS, y: y + 6, text: stage.name, cls: stage.state },
        {
          x: rect.left + AXIS + 12 + stage.name.length * 13,
          y: y + 6,
          text: hoursOf(stage),
          cls: 'dim',
        },
      );
    y += HEAD;
    const future = new Map(own.map((it) => [it.date, it.n]));
    for (let w = 0; w < weeks; w += 1) {
      const cy = y + (w + 0.5) * pitch;
      let used = -Infinity; // 前一天学得多，占到这天的地方时，这天往后让
      for (let n = 0; n < 7; n += 1) {
        const date = addDays(first, w * 7 + n);
        if (date < from || date > (until ?? to)) continue;
        if (date.slice(0, 7) !== month) {
          month = date.slice(0, 7);
          labels.push({
            x: rect.left,
            y: cy - 8,
            text: `${Number(month.slice(5))}月`,
            cls: 'dim',
          });
        }
        const col = used >= n * group ? used + 2 : n * group;
        const at = (i) => {
          used = col + i;
          return {
            k: `${plan.id}:${date}:${i}`,
            x: rect.left + AXIS + (used + 0.5) * pitch,
            y: cy,
            d,
          };
        };
        const base = { planId: plan.id, date };
        const it = byDay.get(date);
        const pick = date === ui.date;
        let i = 0;
        if (it) {
          const color = pick ? C.white : done ? C.old : C.lit;
          for (const dot of studiedDots(plan.id, date, it.studied))
            dots.push({
              ...at((i = dot.i)),
              ...paintOf(dot, color),
              m: { kind: 'studied', ...base, i: dot.i },
            });
          i = studiedDots(plan.id, date, it.studied).length;
          for (; i < need(it.target); i += 1)
            dots.push(
              date === TODAY
                ? {
                    ...at(i),
                    c: C.add,
                    m: { kind: 'today', ...base, left: it.target - it.studied / 60 },
                  }
                : {
                    ...at(i),
                    c: C.hole,
                    d: Math.max(2, Math.round(d * 0.4)),
                    m: { kind: 'missed', ...base },
                  },
            );
          continue;
        }
        const n10 = future.get(date) ?? 0;
        const free = until && date > to && plan.weekdays.includes(n);
        for (; i < (free ? need(plan.daily) : n10); i += 1)
          dots.push({
            ...at(i),
            ...(free ? { c: C.speck, d: 2 } : { c: pick ? C.add : C.need }),
            m: { kind: free ? 'spare' : 'ahead', ...base, stage: plan.staged ? stage.name : '' },
          });
        // 调入的接在这天后面；鼠标停在「均分 / 顺延」上时，要调入的先亮出来
        const moves = [
          [store.day(date).entries.find((e) => e.planId === plan.id)?.incoming ?? 0, C.add],
          [previewOf(plan.id, ui).find((it) => it.date === date)?.minutes ?? 0, C.white],
        ];
        for (const [minutes, c] of moves)
          for (const f of fills(minutes * 60)) {
            dots.push({ ...at(i), c, b: C.need, f, m: { kind: 'move', ...base, minutes } });
            i += 1;
          }
      }
    }
    if (until && until > to)
      labels.push({
        x: Math.min(
          rect.left + AXIS + Math.min(6, weekdayOf(until) + 1) * group * pitch,
          rect.right - 70,
        ),
        y: y + (weeks - 0.5) * pitch - 8,
        text: `期限 ${short(until)}`,
        cls: 'dim',
      });
    y += weeks * pitch;
  }
  return { dots, labels };
}
const previewOf = (planId, ui) => (ui.preview?.planId === planId ? ui.preview.items : []);

// ---------- 多计划：四片并排，同一行是同一周 ----------
const GAPX = 12;
const TOP = 46;
const AXIS2 = 36;

const pen = document.createElement('canvas').getContext('2d');
/** 一片至少要放得下上面的两行字 */
const boxOf = (plan) => {
  pen.font = "500 13px 'HarmonyOS Sans SC'";
  const name = pen.measureText(plan.name).width;
  pen.font = "12px 'HarmonyOS Sans SC'";
  return Math.ceil(Math.max(name, pen.measureText(hoursOf(plan)).width)) + 2;
};
export const hoursOf = (it) => `${fmt.hours(it.studied / 60)} / ${fmt.hours(it.estimate)} 小时`;

export function weekBlocks(plans) {
  const list = plans.map((plan) => {
    const f = forecast(plan);
    const weeks = new Map();
    const row = (date) => {
      const key = mondayOf(date);
      if (!weeks.has(key)) weeks.set(key, { studied: 0, target: 0, days: [], ahead: [], add: [] });
      return weeks.get(key);
    };
    for (const it of plan.days) {
      const w = row(it.date);
      w.studied += it.studied;
      w.target += it.target;
      w.days.push(it);
    }
    for (const it of ahead(plan)) row(it.date).ahead.push(it);
    const wide = Math.max(
      need(plan.daily) * plan.weekdays.length,
      ...[...weeks.values()].map((w) => Math.ceil(w.studied / 900)),
    );
    return {
      plan,
      f,
      weeks,
      wide,
      box: boxOf(plan),
      last: [f.end ?? TODAY, plan.due].sort().at(-1),
    };
  });
  const first = mondayOf(list.map((b) => b.plan.start).sort()[0]);
  const last = mondayOf(
    list
      .map((b) => b.last)
      .sort()
      .at(-1),
  );
  return { list, first, rows: diffDays(first, last) / 7 + 1 };
}
const blocksHeight = (blocks, line) => TOP + blocks.rows * line + 38;
/** 点的间距由宽度定；高度有富余就把行距拉开，一行是一周，像一行字 */
export function blocksPitch(blocks, width, height) {
  let pitch = 4;
  for (let p = 14; p > 4; p -= 1) {
    const w = blocks.list.reduce(
      (sum, b) => sum + Math.max(b.box, b.wide * p) + GAPX,
      AXIS2 - GAPX,
    );
    if (w > width || blocksHeight(blocks, p) > height) continue;
    pitch = p;
    break;
  }
  let line = pitch;
  while (line < pitch * 1.5 && blocksHeight(blocks, line + 1) <= height) line += 1;
  return { pitch, line };
}

export function weekBlocksDots(blocks, rect, { pitch, line }, ui) {
  const dots = [];
  const labels = [];
  const zones = [];
  const d = sizeOf(pitch, 0.76);
  const small = Math.max(1.5, Math.round(d * 0.4));
  const active = store.timer().planId;
  const top = rect.top + TOP;
  let month = '';
  for (let w = 0; w < blocks.rows; w += 1) {
    const sunday = addDays(blocks.first, w * 7 + 6).slice(0, 7);
    if (sunday === month) continue;
    month = sunday;
    labels.push({
      x: rect.left,
      y: top + (w + 0.5) * line - 8,
      text: `${Number(month.slice(5))}月`,
      cls: 'dim',
    });
  }
  const thisWeek = diffDays(blocks.first, mondayOf(TODAY)) / 7;
  // 余下的宽度平分给四片之间的空
  const used = blocks.list.reduce((sum, b) => sum + Math.max(b.box, b.wide * pitch), AXIS2);
  const gap = Math.min(48, Math.floor((rect.width - used) / (blocks.list.length - 1)));
  let x = rect.left + AXIS2;
  for (const { plan, f, weeks, wide, box: least } of blocks.list) {
    const pick = plan.id === active;
    const box = Math.max(least, wide * pitch);
    zones.push({ planId: plan.id, x: x - gap / 2, y: rect.top, w: box + gap, h: rect.height });
    labels.push(
      { x, y: rect.top, text: plan.name, cls: pick ? 'current' : 'done' },
      {
        x,
        y: rect.top + 18,
        text: hoursOf(plan),
        cls: 'dim',
      },
    );
    let end = 0;
    for (let w = 0; w < blocks.rows; w += 1) {
      const monday = addDays(blocks.first, w * 7);
      const week = weeks.get(monday);
      const cy = top + (w + 0.5) * line;
      let n = 0;
      const put = (key, look) => {
        dots.push({ k: `${plan.id}:${key}`, x: x + (n + 0.5) * pitch, y: cy, d, ...look });
        n += 1;
        end = w;
      };
      if (week) {
        for (const it of week.days)
          for (const dot of studiedDots(plan.id, it.date, it.studied)) {
            // 一周里的零头不各占一格：不满半个点的并进前一个
            if (!dot.hot && dot.f < 0.5 && it.date !== ui.date) continue;
            put(`${it.date}:${dot.i}`, {
              ...paintOf(dot, it.date === ui.date ? C.white : pick ? C.lit : C.old),
              m: { kind: 'studied', planId: plan.id, date: it.date, i: dot.i },
            });
          }
        const today = week.days.find((it) => it.date === TODAY);
        if (today) {
          const from = studiedDots(plan.id, TODAY, today.studied).length;
          for (let i = from; i < need(today.target); i += 1)
            put(`${TODAY}:${i}`, {
              c: C.add,
              m: { kind: 'today', planId: plan.id, left: today.target - today.studied / 60 },
            });
        }
        for (const it of week.ahead)
          for (let i = 0; i < it.n; i += 1) {
            if (it.date === TODAY) continue;
            const late = it.date > plan.due;
            put(`${it.date}:${i}`, {
              c: it.date === ui.date ? C.add : late ? C.hole : pick ? C.next : C.need,
              ring: late,
              m: { kind: late ? 'late' : 'ahead', planId: plan.id, date: it.date, stage: '' },
            });
          }
        const short = need(week.target) - Math.round(week.studied / 900);
        if (!today && week.days.length)
          for (let i = 0; i < short && n < wide; i += 1)
            put(`miss:${monday}:${i}`, { c: C.hole, d: small, m: null });
        for (const it of previewOf(plan.id, ui).filter((p) => mondayOf(p.date) === monday))
          for (const g of fills(it.minutes * 60))
            put(`${it.date}:p${n}`, { c: C.white, b: C.need, f: g });
      }
      if (monday > mondayOf(f.end ?? TODAY) && monday <= mondayOf(plan.due))
        for (let i = 0; i < need(plan.daily) * plan.weekdays.length; i += 1)
          put(`free:${monday}:${i}`, {
            c: C.speck,
            d: small,
            m: { kind: 'spare', planId: plan.id, date: monday },
          });
    }
    // 本周这一行用点连起来，四片走到哪一眼对上
    const at = weeks.get(mondayOf(TODAY));
    const used = dots.filter((dot) => dot.x >= x && dot.y === top + (thisWeek + 0.5) * line).length;
    if (at && plan !== blocks.list.at(-1).plan)
      for (let i = used + 1; x + (i + 1) * pitch < x + box + gap; i += 1)
        dots.push({
          k: `week:${plan.id}:${i}`,
          x: x + (i + 0.5) * pitch,
          y: top + (thisWeek + 0.5) * line,
          d: small,
          c: C.hole,
        });
    const foot = top + (end + 1) * line + 4;
    const gapDays = f.late;
    labels.push(
      { x, y: foot, text: f.end ? `${short(f.end)}做完` : '算不出哪天做完', cls: 'dim' },
      {
        x,
        y: foot + 15,
        text: gapDays > 0 ? `比期限晚 ${gapDays} 天` : `期限 ${short(plan.due)}`,
        cls: gapDays > 0 ? 'warn' : 'dim',
      },
    );
    x += box + gap;
  }
  return { dots, labels, zones };
}
// ---------- 时刻带：一格一刻钟，从早到晚 ----------
export function stripRows(ui, count) {
  if (store.mode === 'multi')
    return store.day(ui.date).entries.map((e) => ({
      id: `p${e.planId}`,
      name: e.plan.name,
      entry: e,
      planId: e.planId,
      date: ui.date,
      big: true,
    }));
  return recentDays(ui.date, count).map((date) => ({
    id: date,
    name: `${fmt.weekdayShort(date)} ${Number(date.slice(8))}日`,
    entry: store.day(date).entries[0],
    planId: null,
    date,
    big: date === ui.date,
  }));
}
export const STRIP_BIG = 36;
export const STRIP_ROW = 15; // 前几天的行距，放得下日期
export const stripHeight = (rows, pitch) =>
  18 +
  rows.reduce((sum, r) => sum + (r.big ? STRIP_BIG : Math.max(STRIP_ROW, pitch)), 0) +
  (rows.some((r) => !r.big) ? 6 : 0);

export function strip(ui, rect, pitch, rows) {
  const dots = [];
  const labels = [];
  const marks = []; // 每行的位置，拖选时用
  const hour = firstHour([...new Set(rows.map((r) => r.date))]);
  const axis = store.mode === 'multi' ? 100 : 60;
  const left = rect.left + axis;
  const d = sizeOf(pitch);
  for (let h = Math.ceil(hour / 2) * 2; h <= 22; h += 2)
    labels.push({ x: left + (h - hour) * 4 * pitch, y: rect.top, text: `${h}`, cls: 'dim num' });
  let y = rect.top + 18;
  const now = store.now().minute;
  const small = Math.max(STRIP_ROW, pitch);
  for (const row of rows) {
    if (row.big && !marks.at(-1)?.big && marks.length) y += 6;
    const cy = y + (row.big ? 8 : small / 2);
    const sessions = store
      .day(row.date)
      .sessions.filter((s) => !row.planId || s.planId === row.planId);
    const list = slots(sessions, hour);
    const target = row.entry?.target ?? 0;
    marks.push({ ...row, y: cy, left, hour, pitch, h: row.big ? 20 : small });
    labels.push(
      { x: rect.left, y: cy - 8, text: row.name, cls: row.big ? 'mid' : 'dim small' },
      {
        x: left + list.length * pitch + 12,
        y: cy - 8,
        text:
          row.date > TODAY
            ? ''
            : row.entry?.studied || target
              ? fmt.hm((row.entry?.studied ?? 0) / 60)
              : '休息',
        cls: row.big ? 'mid num' : 'dim num',
      },
    );
    let busy = -Infinity;
    for (const s of row.big ? sessions : []) {
      const x = left + ((s.from - hour * 60) / QUARTER) * pitch;
      if (x < busy) continue;
      const text = `${fmt.time(s.from)}–${s.open ? '' : fmt.time(s.to)}${s.note ? `　${s.note}` : ''}`;
      labels.push({ x, y: cy + 8, text, cls: ui.pick?.id === s.id ? 'mid num' : 'dim num' });
      busy = x + text.length * 7 + 8;
    }
    list.forEach((slot, i) => {
      const s = slot.session;
      const x = left + (i + 0.5) * pitch;
      const m = {
        kind: 'slot',
        at: slot.at,
        session: s,
        planId: s?.planId,
        row: row.big ? '' : `${row.name} `,
      };
      const hot = s?.open && now < slot.at + QUARTER && now >= slot.at;
      const chosen =
        ui.range && ui.range.row === row.id && slot.at >= ui.range.from && slot.at < ui.range.to;
      const look = hot
        ? { c: C.hot, b: HOT_SMALL, f: Math.max(0.05, (now - slot.at) / QUARTER) }
        : s
          ? { c: ui.pick?.id === s.id || row.big ? C.white : C.old, b: C.speck, f: slot.fill }
          : chosen
            ? { c: C.lit, ring: true }
            : { c: C.speck, d: Math.max(2, Math.round(d * 0.35)) };
      dots.push({ k: `s:${row.id}:${slot.at}`, x, y: cy, d, m, reach: pitch * 0.8, ...look });
    });
    y += row.big ? STRIP_BIG : small;
  }
  return { dots, labels, marks };
}
