// 日子条：最近这些天各学了哪一片，从星球上剪下来排成一行。点一天看那天。
import { useEffect, useRef } from 'react';
import { addDays, diffDays, fmt, range, store } from '../store.js';
import { patch, sheet } from './paint.js';
import { Px, openMenu, set, snap, ui, useData, useSize } from './ui.jsx';
import { COLS, dayIn, worldOf } from './world.js';
import { statusOf } from './side.jsx';

const multi = store.mode === 'multi';
const WIDE = 64; // 一天多宽
const HIGH = 48; // 画块的地方多高
const EMPTY = 0x33141414;
const EMPTY_ON = 0xff504a44; // 选中那天是黑底

/** 一天里几个计划怎么摆：竖着排，放不下就换一列 */
export function pack(entries, high) {
  const spots = [];
  let [x, y] = [0, 0];
  for (const e of entries) {
    const rows = Math.ceil(Math.max(e.studied / 60, e.target) / COLS);
    if (!rows) continue;
    if (y && y + rows > high) [x, y] = [x + COLS + 1, 0];
    spots.push({ planId: e.planId, x, y, rows });
    y += rows + 1;
  }
  return spots;
}

export function Strip({ pick = (date) => set({ date }) }) {
  useData();
  const box = useRef(null);
  const canvas = useRef(null);
  const size = useSize(box);
  const block = multi ? 2 : 4;
  const unit = snap(block);
  const count = size ? Math.max(1, Math.floor(size[0] / WIDE)) : 0;
  // 平时右边留两天将来的；看更早或更晚的日子时跟着挪
  let last = addDays(store.today, 2);
  if (diffDays(last, ui.date) > 0) last = ui.date;
  if (diffDays(ui.date, last) >= count) last = addDays(ui.date, count - 1);
  const days = range(addDays(last, 1 - count), last);

  useEffect(() => {
    if (!count) return;
    const step = Math.round(WIDE / unit);
    const high = Math.floor(HIGH / unit);
    const out = sheet(canvas.current, step * count, high);
    days.forEach((date, i) => {
      for (const spot of pack(store.day(date).entries, high)) {
        const world = worldOf(spot.planId);
        const e = store.day(date).entries.find((it) => it.planId === spot.planId);
        const had = dayIn(world, date) ?? { from: world.lit, to: world.lit };
        patch(
          out,
          world,
          { from: had.from, to: had.to, target: e.target },
          i * step + spot.x,
          spot.y,
          date === ui.date ? EMPTY_ON : EMPTY,
          high - spot.y,
        );
      }
    });
    out.show();
    canvas.current.style.width = `${step * count * unit}px`;
    canvas.current.style.height = `${high * unit}px`;
  });
  return (
    <div className="strip" ref={box}>
      <canvas ref={canvas} />
      {days.map((date) => {
        const day = store.day(date);
        const studied = Math.floor(day.studied / 60);
        return (
          <button
            key={date}
            type="button"
            className={`${date === ui.date ? 'on' : ''} ${date > store.today ? 'later' : ''}`}
            data-tip={`${fmt.date(date)} ${fmt.weekday(date)}，${studied ? `学了 ${fmt.minutes(studied)}` : statusOf(day)}`}
            onClick={() => pick(date)}
            onContextMenu={(e) => openMenu(e, [['打开这天', () => set({ page: 'today', date })]])}
          >
            <Px t={Number(date.slice(8))} />
            <small>{date === store.today ? '今天' : fmt.weekdayShort(date).slice(1)}</small>
          </button>
        );
      })}
    </div>
  );
}
