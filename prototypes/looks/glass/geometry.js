// 画植物用的几何小工具。坐标 y 向下，植物往上长所以 y 是负的。

/** 固定种子的随机数：同样的种子每次一样 */
export function seeded(seed) {
  let s = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = Math.imul(s ^ (s >>> 15), 1 | s);
    v = (v + Math.imul(v ^ (v >>> 7), 61 | v)) ^ v;
    return ((v ^ (v >>> 14)) >>> 0) / 2 ** 32;
  };
}
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => 1 - (1 - t) ** 3;
export const unit = ([x, y]) => {
  const l = Math.hypot(x, y) || 1;
  return [x / l, y / l];
};
export const turn = ([x, y], a) => [
  x * Math.cos(a) - y * Math.sin(a),
  x * Math.sin(a) + y * Math.cos(a),
];

/** 一天 minutes 分钟的叶有多大：面积和时长成正比 */
export const radius = (minutes) => (minutes > 0 ? clamp(2.25 * Math.sqrt(minutes), 7, 44) : 0);

/** 一段三次曲线：两端的位置和方向（方向的长短是弯的力度） */
export function hermite(p, tp, q, tq, step = 4) {
  const n = Math.max(12, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const [a, b] = [2 * t ** 3 - 3 * t ** 2 + 1, t ** 3 - 2 * t ** 2 + t];
    const [c, d] = [-2 * t ** 3 + 3 * t ** 2, t ** 3 - t ** 2];
    return [0, 1].map((k) => a * p[k] + b * tp[k] + c * q[k] + d * tq[k]);
  });
}

/** 穿过几个点的平滑曲线，能按长度取某一处的位置、方向、法线；超出末端就顺着末端方向延长 */
export function path(points, start) {
  const tangent = (i) => {
    if (i === 0 && start) {
      const l = Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]);
      return [start[0] * l, start[1] * l];
    }
    const [a, b] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const k = i === 0 || i === points.length - 1 ? 1 : 0.5;
    return [(b[0] - a[0]) * k, (b[1] - a[1]) * k];
  };
  const pts = [points[0]];
  for (let i = 1; i < points.length; i++)
    pts.push(...hermite(points[i - 1], tangent(i - 1), points[i], tangent(i)).slice(1));
  const len = [0];
  for (let i = 1; i < pts.length; i++)
    len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = len.at(-1);
  const at = (u) => {
    let i = 1;
    while (i < pts.length - 1 && len[i] < u) i++;
    const [a, b] = [pts[i - 1], pts[i]];
    const t = (u - len[i - 1]) / (len[i] - len[i - 1] || 1);
    // 方向在相邻两段之间取平均，偏移出去的线才不会有折角
    const before = pts[Math.max(0, i - 2)];
    const after = pts[Math.min(pts.length - 1, i + 1)];
    const k = clamp(t, 0, 1);
    const dir = unit([
      mix(b[0] - before[0], after[0] - a[0], k),
      mix(b[1] - before[1], after[1] - a[1], k),
    ]);
    return { x: mix(a[0], b[0], t), y: mix(a[1], b[1], t), dir, normal: [-dir[1], dir[0]] };
  };
  return { length, at };
}

/** 顺着 axis 从 from 到 to，偏开 offset(u) 的一串点 */
export function along(axis, from, to, offset, step = 5) {
  const n = Math.max(1, Math.ceil(Math.abs(to - from) / step));
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = mix(from, to, i / n);
    const p = axis.at(u);
    const d = typeof offset === 'function' ? offset(u) : offset;
    return [p.x + p.normal[0] * d, p.y + p.normal[1] * d];
  });
}
