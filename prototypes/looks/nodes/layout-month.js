// 月历的自动排版：一周一行，每天的时间从下面落出来，拐弯汇进这一周的线，越往右越粗。
// 一股线 = 1 小时（画不下时 2 小时）。
import { store, TODAY } from '../store.js';
import { lanes, strand, strands } from './cable.js';
import { thick } from './layout-today.js';
import { COLORS, colorOf, PALE, single } from './ui.js';

const MARGIN = 24;
const HEAD = 24;

export function monthGraph([year, month], W, H) {
  const info = store.month(year, month);
  const weeks = [];
  info.days.forEach((day, i) => {
    const row = Math.floor((info.offset + i) / 7);
    (weeks[row] ??= []).push(day);
  });
  const small = W < 800;
  const weekW = small ? 84 : 104;
  const column = (W - MARGIN * 2 - weekW - 8) / 7;
  const gap = small ? 6 : 12;
  const nodeW = Math.floor(column - gap);
  const rowH = Math.min(150, (H - HEAD - 12) / weeks.length);
  const nodeH = rowH > 108 ? 44 : rowH > 88 ? 40 : 34;
  const sum = (list, key, over = 60) => list.reduce((n, d) => n + d[key], 0) / over;
  const most = Math.max(...weeks.map((w) => Math.max(sum(w, 'target'), sum(w, 'studied', 3600))));

  // 股距能宽就宽；一小时一股要是细到看不清，就两小时一股
  const space = rowH - nodeH - 20;
  let unit = 60;
  let pitch = Math.min(4, Math.floor(space / most));
  if (pitch < 2) {
    unit = 120;
    pitch = Math.min(4, Math.max(2, Math.floor((space / most) * 2)));
  }
  const half = thick(pitch) % 2 ? 0.5 : 0;
  const nodes = [];
  const wires = [];
  const place = new Map();

  weeks.forEach((week, row) => {
    const top = Math.round(HEAD + row * rowH);
    const base = Math.round(top + rowH - 14) + half;
    const weekX = W - MARGIN - weekW;
    const colOf = (day) => (row === 0 ? info.offset : 0) + week.indexOf(day);
    const goal = Math.round(sum(week, 'target', unit));
    const first = week.find((d) => d.target || d.studied);

    // 每个计划各自累加再取整，一周下来不会越差越多
    const total = {};
    const count = {};
    let lane = 0;
    for (const day of week) {
      const x = Math.round(MARGIN + colOf(day) * column);
      const node = {
        id: `t${day.date}`,
        kind: 'tile',
        x,
        y: top,
        w: nodeW,
        h: nodeH,
        day,
        date: day.date,
        now: day.date === TODAY,
      };
      nodes.push(node);
      place.set(day.date, node);
      const parts = day.entries.flatMap((e) => {
        total[e.planId] = (total[e.planId] ?? 0) + e.studied / 60 / unit;
        const n = Math.round(total[e.planId]) - (count[e.planId] ?? 0);
        count[e.planId] = Math.round(total[e.planId]);
        return n > 0 ? [{ planId: e.planId, n }] : [];
      });
      const all = parts.reduce((n, p) => n + p.n, 0);
      if (!all) continue;
      // 左边的计划在下面几股，落下来不打结
      const right = Math.round(x + nodeW / 2 + ((all - 1) * pitch) / 2) + half;
      const last = lane + all - 1;
      const points = [
        [right, top + nodeH],
        [right, base - last * pitch],
        [weekX, base - last * pitch],
      ];
      let k = all;
      for (const p of parts) {
        const live =
          day.date === TODAY && store.timer().running && store.timer().planId === p.planId;
        wires.push({
          key: `${day.date}${p.planId}`,
          cls: live ? 'live' : '',
          color: single && day.date === TODAY ? COLORS[1] : colorOf(p.planId),
          w: thick(pitch),
          d: strands(points, k - p.n, k, pitch, 7),
        });
        k -= p.n;
      }
      lane += all;
    }
    if (first && goal > lane)
      wires.unshift({
        key: `g${row}`,
        cls: 'ghost',
        w: thick(pitch),
        d: lanes(MARGIN + colOf(first) * column + 6, weekX, base, lane, goal, pitch),
      });
    const pins = Math.max(goal, lane);
    if (!pins) return;
    const h = Math.max(40, pins * pitch + 12);
    const y = Math.round(base + 8 - h);
    nodes.push({
      id: `w${row}`,
      kind: 'total',
      x: weekX,
      y,
      w: weekW,
      h,
      week,
      pinList: Array.from({ length: pins }, (_, i) => base - i * pitch - y),
      used: lane,
      pitch,
    });
  });

  // ---------- 调入调出：从那天的上边绕到这天的上边 ----------
  const moves = new Map(info.days.flatMap((d) => d.adjustments).map((a) => [a.id, a]));
  for (const a of moves.values())
    a.items.forEach((item) => {
      const [from, to] = [place.get(a.from), place.get(item.date)];
      if (!from || !to) return;
      const x1 = from.x + nodeW - 12;
      const x2 = to.x + 12;
      const gapX = to.x - gap / 2;
      const points =
        from.y === to.y
          ? [
              [x1, from.y],
              [x1, from.y - 6],
              [x2, from.y - 6],
              [x2, to.y],
            ]
          : [
              [x1, from.y],
              [x1, from.y - 6],
              [gapX, from.y - 6],
              [gapX, to.y - 6],
              [x2, to.y - 6],
              [x2, to.y],
            ];
      const d = strand(points, 0, 5);
      wires.push({ key: `h${a.id}${item.date}`, cls: 'halo', w: 6, d });
      wires.push({
        key: `m${a.id}${item.date}`,
        cls: 'move',
        color: single ? PALE : COLORS[a.planId],
        w: 2,
        d,
      });
    });

  // ---------- 没学够的：那天的格子上悬着一个线头 ----------
  const hanging = new Map();
  for (const item of store.pending()) {
    const node = place.get(item.date);
    if (!node) continue;
    const n = hanging.get(item.date) ?? 0;
    hanging.set(item.date, n + 1);
    const size = Math.ceil(item.minutes / 15);
    const color = single ? PALE : COLORS[item.planId];
    const width = size * 3 + 4;
    const x = node.x + nodeW - 8 - width - n * (width + 6);
    const y = node.y + nodeH;
    wires.push({
      key: `o${item.id}`,
      cls: 'loose',
      color,
      w: 2,
      d: Array.from({ length: size }, (_, i) => `M${x + 3 + i * 3.5} ${y}v8`).join(''),
      plug: {
        item,
        x,
        y: y + 6,
        w: width,
        h: 14,
        from: [x + 3, y],
        down: true,
        count: size,
        color,
      },
    });
  }
  return {
    nodes,
    wires,
    unit: `一股 ${unit / 60} 小时`,
    head: [...'一二三四五六日'].map((d, i) => ({ text: `周${d}`, x: MARGIN + i * column })),
  };
}
