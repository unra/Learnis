// 月历：同一批点按天归堆。单计划一天一堆大点；多计划每格里各占一行，行的次序固定，看位置就知道是谁
import { fmt, store, TODAY } from '../store.js';
import { C, sizeOf } from './dots.js';
import { need } from './model.js';
import { paintOf, strip, stripRows, studiedDots } from './layout-today.js';

const multi = store.mode === 'multi';
export const WEEK_TOTAL = 74; // 右边「一周」合计的宽度
const TOP = 22;

export const monthOf = (ui) => store.month(...ui.month.split('-').map(Number));

export function layout(ui, rectOf, zones) {
  const dots = [];
  const labels = [];
  const grid = rectOf('grid');
  const { days, offset } = monthOf(ui);
  const weeks = Math.ceil((offset + days.length) / 7);
  const width = (grid.width - WEEK_TOTAL) / 7;
  const height = grid.height / weeks;
  const plans = store.plans();
  const lines = multi ? plans.length : 3;
  const per = multi ? 12 : 5;
  const pitch = Math.min(
    Math.floor((width - 14) / per),
    Math.floor((height - TOP - (multi ? 6 : 12)) / lines),
    multi ? 14 : 30,
  );
  // 多计划一行是一个计划，行距拉开一点
  const line = multi
    ? Math.max(pitch, Math.min(Math.round(pitch * 1.4), Math.floor((height - TOP - 18) / lines)))
    : pitch;
  const d = sizeOf(pitch, multi ? 0.74 : 0.72);
  const starts = new Map(plans.flatMap((p) => (p.staged ? p.stages : [])).map((s) => [s.start, s]));
  days.forEach((day, n) => {
    const at = offset + n;
    const left = Math.round(grid.left + (at % 7) * width) + 8;
    const top = Math.round(grid.top + Math.floor(at / 7) * height) + TOP;
    const pick = day.date === ui.date;
    // 小字紧跟在点下面，不然会看成下一周的
    const move = day.entries.reduce((sum, e) => sum + e.incoming - e.outgoing, 0);
    const text = starts.has(day.date)
      ? `${starts.get(day.date).name}开始`
      : move && `${move > 0 ? '调入' : '调出'} ${fmt.minutes(Math.abs(move))}`;
    const full = multi
      ? lines
      : Math.max(
          2,
          ...day.entries.map((e) => Math.ceil(Math.max(e.studied / 900, e.target / 15) / per)),
        );
    if (text) labels.push({ x: left, y: top + full * line + 2, text, cls: 'soft small' });
    for (const e of day.entries) {
      const row = plans.findIndex((p) => p.id === e.planId);
      const away = ui.focus && ui.focus !== e.planId;
      const studied = studiedDots(e.planId, day.date, e.studied);
      const target = need(e.target);
      for (let i = 0; i < Math.max(studied.length, target); i += 1) {
        const dot = studied[i];
        const future = day.date >= TODAY;
        const base = { planId: e.planId, date: day.date, i };
        const color = away ? C.need : pick ? C.white : C.lit;
        dots.push({
          k: `${e.planId}:${day.date}:${i}`,
          x: left + ((multi ? i : i % per) + 0.5) * pitch,
          y: top + ((multi ? row : Math.floor(i / per)) + 0.5) * line,
          d: dot || future ? d : Math.max(2, Math.round(d * 0.4)),
          ...(dot
            ? paintOf(dot, color, d > 12)
            : {
                c: future
                  ? away
                    ? C.speck
                    : i >= target - need(e.incoming)
                      ? C.add
                      : C.need
                  : C.hole,
              }),
          m: dot
            ? { kind: 'studied', ...base }
            : day.date === TODAY
              ? { kind: 'today', ...base, left: e.left / 60 }
              : { kind: future ? 'target' : 'missed', ...base, minutes: e.target },
        });
      }
    }
  });
  const parts = [{ dots, labels }];
  const band = rectOf('strip');
  if (band) {
    const across = Math.floor((band.width - (multi ? 146 : 106)) / 68);
    const part = strip(ui, band, Math.min(across, 16), stripRows(ui, 1));
    zones.strip = part.marks;
    parts.push(part);
  }
  return parts;
}

/** 鼠标在哪一天的格子里 */
export const dayAt = (e) => e.target.closest?.('[data-day]')?.dataset.day ?? null;

/** 格子太矮时，先把下面的时刻带让出来 */
export function roomForStrip(ui, height) {
  const { days, offset } = monthOf(ui);
  const rows = multi ? store.plans().length : 1;
  const rest = height - 24 - 28 - (multi ? 32 : 0) - 24 - 36 - 18 - rows * 36;
  return rest / Math.ceil((offset + days.length) / 7) >= (multi ? 60 : 70);
}
