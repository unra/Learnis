// 背景：失焦的草木，跟着一天的时刻慢慢变。只有几团柔和的颜色，算在一张很小的画布上再放大。
import { clamp, mix, seeded } from './geometry.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// 时刻（分钟）、上方、下方、浅叶、深叶、光
const DAY = [
  [300, '#152a2c', '#0b1816', '#1d3a37', '#0a1413', '#2c4a52'],
  [420, '#c3cfca', '#93aca2', '#b4c8b4', '#7f9c8f', '#f1ddc8'],
  [540, '#d3dfcf', '#a5c0a2', '#c3d8b4', '#86a98a', '#fbf3da'],
  [720, '#cfe0bf', '#98bb88', '#bfd9a0', '#7ba271', '#fcfbe0'],
  [860, '#b3cba0', '#7da074', '#a3c285', '#618a60', '#f6efbf'],
  [915, '#3d6650', '#23443a', '#5c8450', '#15302a', '#b7bd72'],
  [1020, '#3a5145', '#1c342d', '#56683f', '#12251f', '#c9904f'],
  [1110, '#233f42', '#132a2b', '#2f4f45', '#0c1d1d', '#7b6157'],
  [1260, '#162e32', '#0d1f20', '#1f423f', '#081516', '#33565c'],
  [1440, '#10262b', '#0a191b', '#193734', '#061112', '#294851'],
].map(([at, ...colors]) => ({ at, colors: colors.map(rgb) }));

/** 某一刻的五种颜色 */
function colorsAt(minute) {
  const m = clamp(minute, DAY[0].at, 1440);
  const i = Math.max(
    1,
    DAY.findIndex((k) => k.at >= m),
  );
  const [a, b] = [DAY[i - 1], DAY[i]];
  const t = (m - a.at) / (b.at - a.at);
  return a.colors.map((c, n) => c.map((v, k) => mix(v, b.colors[n][k], t)));
}

const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
// 字多半写在下半边，下面的颜色算得重些
const brightness = (minute) => {
  const [top, bottom] = colorsAt(minute);
  return luminance(top) * 0.3 + luminance(bottom) * 0.7;
};
const EDGE = 0.24;
/** 这一刻该用浅色的字还是深色的字 */
export const isDark = (minute) => brightness(minute) < EDGE;
/** 离换墨色的那一刻有多近，0 到 1：越近，深字浅字都越难看清 */
export const hazeAt = (minute) =>
  Number(clamp(1.3 - Math.abs(brightness(minute) - EDGE) / 0.13, 0, 1).toFixed(2));

// 一团团叶影：位置、大小（占窗口的比例）、深还是浅、多浓
const BLOBS = [
  [0.1, 0.42, 0.26, 0.34, 2, 0.75],
  [0.3, 0.86, 0.36, 0.22, 3, 0.8],
  [0.62, 0.62, 0.3, 0.26, 3, 0.5],
  [0.52, 0.2, 0.24, 0.3, 2, 0.4],
  [0.94, 0.8, 0.3, 0.3, 3, 0.85],
  [0.84, 0.36, 0.2, 0.26, 2, 0.55],
  [0.02, 0.98, 0.24, 0.3, 3, 0.7],
];
// 再加一层碎一点的叶影和透光的缝，看着才像失焦的草木，不像渐变
const rand = seeded(12);
for (let i = 0; i < 26; i++) {
  const size = mix(0.04, 0.11, rand());
  BLOBS.push([
    rand(),
    rand(),
    size,
    size * mix(0.9, 1.9, rand()),
    i % 3 ? 3 : 2,
    mix(0.18, 0.42, rand()),
  ]);
}
const [W, H] = [96, 62];

export function paintSky(canvas, minute) {
  if (canvas.width !== W) [canvas.width, canvas.height] = [W, H];
  const ctx = canvas.getContext('2d');
  const colors = colorsAt(minute);
  const image = ctx.createImageData(W, H);
  // 光从右边（早上）慢慢移到左边（傍晚），中午最高
  const day = clamp((minute - 420) / 660, 0, 1);
  const sun = [mix(0.86, 0.2, day), 0.42 - 0.34 * Math.sin(day * Math.PI), 0.34, 0.36];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [u, v] = [x / W, y / H];
      const c = [0, 1, 2].map((k) => mix(colors[0][k], colors[1][k], v));
      const add = (color, cx, cy, rx, ry, strength) => {
        const d = ((u - cx) / rx) ** 2 + ((v - cy) / ry) ** 2;
        const a = strength * Math.exp(-d * 1.4);
        for (let k = 0; k < 3; k++) c[k] = mix(c[k], color[k], a);
      };
      for (const [cx, cy, rx, ry, which, a] of BLOBS) add(colors[which], cx, cy, rx, ry, a);
      add(colors[4], ...sun, 0.5);
      image.data.set([...c, 255], (y * W + x) * 4);
    }
  ctx.putImageData(image, 0, 0);
}
