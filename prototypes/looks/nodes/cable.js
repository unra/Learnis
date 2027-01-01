// 排线的画法。一根线由许多股平行的细线组成，拐弯处是同心圆弧，股与股的距离处处相等。
// 连线和计时的大数字都用这里的函数画。

const round = (n) => Math.round(n * 100) / 100;

/**
 * 沿折线走的一股。
 * off 是离折线多远，正数在前进方向的右手边；r 是折线本身的拐弯半径。
 */
export function strand(points, off = 0, r = 0, closed = false) {
  const n = points.length;
  const dir = (a, b) => {
    const [x, y] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  const corner = (i) => {
    const p = points[i];
    const before = points[i - 1] ?? (closed ? points[n - 1] : null);
    const after = points[i + 1] ?? (closed ? points[0] : null);
    const d1 = dir(before ?? p, before ? p : after);
    const d2 = after ? dir(p, after) : d1;
    const k = off / (1 + d1[0] * d2[0] + d1[1] * d2[1]);
    const v = [p[0] - (d1[1] + d2[1]) * k, p[1] + (d1[0] + d2[0]) * k];
    const turn = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(turn) < 0.01 || !before || !after) return { v };
    const radius = Math.max(0, r - off * Math.sign(turn));
    const t = radius * Math.tan(Math.acos(d1[0] * d2[0] + d1[1] * d2[1]) / 2);
    return {
      a: [v[0] - d1[0] * t, v[1] - d1[1] * t],
      b: [v[0] + d2[0] * t, v[1] + d2[1] * t],
      radius,
      sweep: turn > 0 ? 1 : 0,
    };
  };
  let d = '';
  for (let i = 0; i < n; i += 1) {
    const c = corner(i);
    const [x, y] = c.v ?? c.a;
    d += `${i ? 'L' : 'M'}${round(x)} ${round(y)}`;
    if (c.a)
      d += `A${round(c.radius)} ${round(c.radius)} 0 0 ${c.sweep} ${round(c.b[0])} ${round(c.b[1])}`;
  }
  return d + (closed ? 'Z' : '');
}

/** 从 from 到 to（不含）各股连成一条路径；每股离折线 i × pitch */
export function strands(points, from, to, pitch, r) {
  let d = '';
  for (let i = from; i < to; i += 1) d += strand(points, i * pitch, r);
  return d;
}

/** 一束横着的直线，y 是最下面那股，往上数 */
export function lanes(x1, x2, y, from, to, pitch) {
  let d = '';
  for (let i = from; i < to; i += 1) d += `M${round(x1)} ${round(y - i * pitch)}H${round(x2)}`;
  return d;
}

// ---------- 大数字：三股排线弯成的笔画 ----------
// 坐标是 0–1 的格子，h 是中间那一横
const h = 0.5;
const GLYPHS = {
  0: [['o', 0, 0, 1, 0, 1, 1, 0, 1]],
  1: [[0.12, 0, 0.62, 0, 0.62, 1]],
  2: [[0, 0, 1, 0, 1, h, 0, h, 0, 1, 1, 1]],
  3: [
    [0, 0, 1, 0, 1, h, 0.2, h],
    [0.2, h, 1, h, 1, 1, 0, 1],
  ],
  4: [
    [0, 0, 0, h, 0.82, h],
    [1, 0, 1, 1],
  ],
  5: [[1, 0, 0, 0, 0, h, 1, h, 1, 1, 0, 1]],
  6: [[1, 0, 0, 0, 0, 1, 1, 1, 1, h, 0.18, h]],
  7: [[0, 0, 1, 0, 1, 1]],
  8: [
    ['o', 0, 0, 1, 0, 1, h, 0, h],
    ['o', 0, h, 1, h, 1, 1, 0, 1],
  ],
  9: [[0, 1, 1, 1, 1, 0, 0, 0, 0, h, 0.82, h]],
};

const made = new Map();
/** 一个数字的路径；w、height 是中间那股的宽高，gap 是股距 */
export function digit(char, w, height, gap) {
  const key = `${char}${w}${height}${gap}`;
  if (!made.has(key)) {
    const r = gap * 1.9;
    made.set(
      key,
      (GLYPHS[char] ?? [])
        .flatMap((raw) => {
          const closed = raw[0] === 'o';
          const flat = closed ? raw.slice(1) : raw;
          const points = [];
          for (let i = 0; i < flat.length; i += 2)
            points.push([flat[i] * w + gap * 1.5, flat[i + 1] * height + gap * 1.5]);
          return [-1, 0, 1].map((k) => strand(points, k * gap, r, closed));
        })
        .join(''),
    );
  }
  return made.get(key);
}
