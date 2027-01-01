// 把学习日排成领地：一格一天，一个月连成一片，一片挨着一片往外长。
// 只看日子，不看学了多少，所以同一个计划每次打开形状都一样。
import { AROUND, keyOf, ROW, steps, xOf, yOf } from './hex.js';

/** 固定的起伏，让海岸线不规整：同一格永远是同一个数，0 到 1 */
const rough = (q, r, seed) => {
  let v = Math.imul(q * 374761 + r * 668265 + seed * 9176, 0x5bd1e995);
  v = Math.imul(v ^ (v >>> 15), 0x27d4eb2d);
  return ((v ^ (v >>> 13)) >>> 0) / 2 ** 32;
};

/**
 * dates 按先后排好。返回 [{ date, q, r }]，顺序不变。
 * 每个月从上个月旁边开始，一格格往外加，挑离中心近、离本月近、邻居多的位置；
 * 位置定了以后再按从上到下、从左到右填日期，月内像读字一样找得到某一天。
 */
export function growLand(dates, seed, groupOf = (date) => date.slice(0, 7)) {
  const taken = new Set();
  const months = Object.values(Object.groupBy(dates, groupOf));
  const placed = [];
  const cells = [];
  let last = [[0, 0]];
  for (const month of months) {
    const mine = [];
    let [sx, sy] = [0, 0];
    let stuck = false;
    while (mine.length < month.length) {
      let best = null;
      const near = stuck ? placed : mine.length ? mine : last;
      for (const [q, r] of placed.length ? near : [[0, 0]])
        for (const [dq, dr] of mine.length || placed.length ? AROUND : [[0, 0]]) {
          const [a, b] = [q + dq, r + dr];
          if (taken.has(keyOf(a, b))) continue;
          const [x, y] = [xOf(a, b), yOf(b)];
          const full = AROUND.filter(([i, j]) => taken.has(keyOf(a + i, b + j))).length;
          const home = mine.length ? Math.hypot(x - sx / mine.length, y - sy / mine.length) : 0;
          const score =
            Math.hypot(x * 0.86, y) * 0.55 +
            home * 0.9 +
            rough(a, b, seed) * 1.5 +
            rough(a >> 2, b >> 2, seed + 7) * 1.6 -
            full * 0.45 -
            (full > 4 ? 9 : 0);
          if (!best || score < best.score) best = { q: a, r: b, x, y, score };
        }
      if (!best) {
        // 被自己人围死了：从整片领地的边上接着长
        stuck = true;
        continue;
      }
      stuck = false;
      taken.add(keyOf(best.q, best.r));
      mine.push([best.q, best.r]);
      placed.push([best.q, best.r]);
      sx += best.x;
      sy += best.y;
    }
    last = mine;
    // 名字以 + 结尾的是期限以后的，按长出来的先后排，先画的一定挨着岸
    if (!groupOf(month[0]).endsWith('+')) mine.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    month.forEach((date, i) => cells.push({ date, q: mine[i][0], r: mine[i][1] }));
  }
  return cells;
}

/**
 * 几块领地放进一张图：大的先放，后面的逐个找让整张图最紧凑、又隔开几格的位置。
 * corner 是左上角留给计时器的空地，领地不会放到它的上面和左边。返回每块要挪多少 [q, r]。
 */
export function arrange(lands, { aspect, gap, corner }) {
  const taken = new Set();
  const box = { x0: 0, y0: 0, x1: corner.cols, y1: corner.rows * ROW };
  for (let r = 0; r < corner.rows; r++)
    for (let c = 0; c < corner.cols; c++) taken.add(keyOf(c - (r >> 1), r));
  const moves = [];
  const sized = lands
    .map((cells, i) => {
      const [xs, ys] = [cells.map((c) => xOf(c.q, c.r)), cells.map((c) => yOf(c.r))];
      const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
      return { i, cells, x0, x1, y0: Math.min(...ys), y1: Math.max(...ys) };
    })
    .sort((a, b) => b.cells.length - a.cells.length);
  for (const { i, cells, x0, x1, y0, y1 } of sized) {
    let best = { cost: Infinity };
    for (let dr = Math.ceil(-y0 / ROW); dr < 60; dr++)
      for (let dq = -60; dq < 60; dq++) {
        const [dx, dy] = [xOf(dq, dr), yOf(dr)];
        if (x0 + dx < 0) continue;
        const w = Math.max(box.x1, x1 + dx);
        const h = Math.max(box.y1, y1 + dy);
        // 计时器正下方最容易被挡住，别处放得下就不放
        const under = x0 + dx < corner.cols ? 12 : 0;
        const cost =
          Math.max(w, h * aspect) * 10 + w + h * aspect + Math.hypot(dx, dy) * 0.3 + under;
        if (cost >= best.cost || cells.some((c) => taken.has(keyOf(c.q + dq, c.r + dr)))) continue;
        best = { dq, dr, cost, w, h };
      }
    [box.x1, box.y1] = [best.w, best.h];
    for (const { q, r } of cells)
      for (let a = -gap; a <= gap; a++)
        for (let b = -gap; b <= gap; b++)
          if (steps(a, b) <= gap) taken.add(keyOf(q + best.dq + a, r + best.dr + b));
    moves[i] = [best.dq, best.dr];
  }
  return moves;
}
