// 六边形网格的算术。尖角朝上，长度单位是一格的宽；(q, r) 是格子坐标，r 往下，奇偶行错开半格。

/** 相邻两行的距离 */
export const ROW = Math.sqrt(3) / 2;
/** 中心到尖角的距离 */
export const TIP = 1 / Math.sqrt(3);
/** 六个邻居：右、右上、左上、左、左下、右下 */
export const AROUND = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];
/** 和 AROUND 对应的那条边的两个端点（相对中心） */
export const EDGES = [
  [0.5, -TIP / 2, 0.5, TIP / 2],
  [0, -TIP, 0.5, -TIP / 2],
  [-0.5, -TIP / 2, 0, -TIP],
  [-0.5, TIP / 2, -0.5, -TIP / 2],
  [0, TIP, -0.5, TIP / 2],
  [0.5, TIP / 2, 0, TIP],
];

export const keyOf = (q, r) => (q + 2048) * 4096 + r + 2048;
export const xOf = (q, r) => q + r / 2;
export const yOf = (r) => r * ROW;
export const steps = (q, r) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));

/** 世界坐标落在哪一格 */
export function cellAt(x, y) {
  const r = y / ROW;
  const q = x - r / 2;
  let [a, b] = [Math.round(q), Math.round(r)];
  const [da, db, dc] = [Math.abs(a - q), Math.abs(b - r), Math.abs(Math.round(-q - r) + q + r)];
  if (da > db && da > dc) a = -b - Math.round(-q - r);
  else if (db > dc) b = -a - Math.round(-q - r);
  return [a, b];
}

/** 把一格画进当前路径；size 是格宽 */
export function trace(ctx, x, y, size) {
  const [half, tip] = [size / 2, size * TIP];
  ctx.moveTo(x, y - tip);
  ctx.lineTo(x + half, y - tip / 2);
  ctx.lineTo(x + half, y + tip / 2);
  ctx.lineTo(x, y + tip);
  ctx.lineTo(x - half, y + tip / 2);
  ctx.lineTo(x - half, y - tip / 2);
  ctx.closePath();
}

/** 从中心往外一圈圈数的前 count 格，每圈从正上方附近顺时针走 */
export function spiral(count) {
  const out = [[0, 0]];
  for (let n = 1; out.length < count; n++) {
    let [q, r] = [0, -n];
    for (const [dq, dr] of [AROUND[0], AROUND[5], AROUND[4], AROUND[3], AROUND[2], AROUND[1]])
      for (let i = 0; i < n; i++) {
        out.push([q, r]);
        q += dq;
        r += dr;
      }
  }
  return out.slice(0, count);
}
