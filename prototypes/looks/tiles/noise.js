// 固定种子的随机数和噪声：同一扇窗口每次画出来都一样

/** 0–1 的伪随机数发生器 */
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const GRID = 256;
const table = (() => {
  const rand = randomFrom(20261222);
  return Float32Array.from({ length: GRID * GRID }, rand);
})();

/** 平滑的二维噪声，0–1 */
export function noise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let u = x - xi;
  let v = y - yi;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const x0 = xi & 255;
  const x1 = (xi + 1) & 255;
  const y0 = (yi & 255) * GRID;
  const y1 = ((yi + 1) & 255) * GRID;
  const top = table[y0 + x0] + (table[y0 + x1] - table[y0 + x0]) * u;
  const bottom = table[y1 + x0] + (table[y1 + x1] - table[y1 + x0]) * u;
  return top + (bottom - top) * v;
}

/** 三层叠加的噪声，0–1 */
export const fbm = (x, y) =>
  noise(x, y) * 0.55 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + noise(x * 4.3, y * 4.3 + 11) * 0.15;
