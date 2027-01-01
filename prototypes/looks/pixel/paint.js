// 把星球、日子画进很小的画布：画布里一个像素就是一块，放大交给浏览器（image-rendering: pixelated）。
import { COLS, leftToday, place } from './world.js';

// ---------- 颜色 ----------
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const pack = ([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r;
const blend = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// 深海 海 浅滩 沙地 草 树 密林 高地 云 | 背光的颜色
const RAW = {
  1: '#1d4a86 #2f86b5 #86d3cf #e9d9ac #9bd35c #57a13f #2c6b42 #f4ecd2 #fffbea #140f3d',
  2: '#35206b #6a45ad #a98be0 #f1c9dc #ee93b6 #c9568c #7f2a66 #fbe6ee #fff6fb #150a33',
  3: '#571c1c #9c3a22 #d8642f #f3c98a #f09a45 #c4512b #7a2a20 #f8e3b8 #fff6e0 #220a1c',
  4: '#3d4046 #6c7077 #a3a59f #ddd6c3 #c5bda9 #96907f #5e5b54 #f2ecdd #fffdf5 #17161f',
};
/** 每个计划三层明暗 × 九种地形 */
export const PALETTE = Object.fromEntries(
  Object.entries(RAW).map(([id, text]) => {
    const colors = text.split(' ').map(rgb);
    const dark = colors.pop();
    return [id, [0, 0.34, 0.62].map((t) => colors.map((c) => pack(blend(c, dark, t))))];
  }),
);
/** 网页里用得到的几个颜色：[海, 草, 云] */
export const swatch = (id) => [1, 4, 8].map((i) => RAW[id].split(' ')[i]);

const NIGHT = ['#1f222b', '#1a1c24', '#15171d'].map((c) => pack(rgb(c)));
const LINES = ['#2c303d', '#252833', '#1d2029'].map((c) => pack(rgb(c)));
const NEXT = ['#262433', '#201e2b', '#191822'].map((c) => pack(rgb(c)));
const TODO = ['#5d7a3c', '#4f6833', '#40552a'].map((c) => pack(rgb(c)));
const WHITE = pack([255, 255, 255]);
const RIM = pack(rgb('#3b4052'));
const lighten = (color, t) =>
  pack(blend([color & 255, (color >> 8) & 255, (color >> 16) & 255], [255, 251, 234], t));

// ---------- 画布 ----------
/** w×h 块的一张图；hit 记着每一块是哪个计划的第几分钟 */
export function sheet(canvas, w, h) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.createImageData(w, h);
  const px = new Uint32Array(image.data.buffer);
  return { w, h, px, hit: null, show: () => ctx.putImageData(image, 0, 0) };
}

/** 某一分钟亮起来的颜色 */
export const litColor = (world, k, level = 0) =>
  PALETTE[world.id][level][world.cloud[k] ? 8 : world.kinds[k % world.kinds.length]];

// ---------- 球 ----------
/** 看向哪里：把现在要亮的那一块转到正面、露出来的部分中间。shown 是露出来几行 */
export function facing(world, shown, k = world.lit) {
  const at = place(Math.min(k, world.M * world.N - 1), world.M, world.N);
  const up = Math.asin(Math.min(0.85, Math.max(0, 1 - shown / world.N)));
  return { lon: at.lon - 0.2, tilt: Math.max(-1.25, Math.min(1.1, Math.asin(at.y) - up)) };
}

/**
 * 画一颗球。cx, cy 是球心（块），view 是 { lon, tilt }，mark 是要描边的 [从, 到)。
 * 光从左上来；今天的块不分明暗，所以在暗处也最亮。
 */
export function globe(out, world, { cx, cy, view, mark, tag = 0 }) {
  const { M, N, lit, stages } = world;
  const R = N / 2;
  const [st, ct] = [Math.sin(view.tilt), Math.cos(view.tilt)];
  const colors = PALETTE[world.id];
  const today = world.days.at(-1)?.from ?? 0;
  const todo = lit + leftToday(world);
  const line = Math.max(6, Math.round(world.plan.daily / COLS));
  const nextStage = stages.find((s) => s.state === 'upcoming')?.from ?? Infinity;
  const rim = (1 - 1.5 / R) ** 2;
  // 交界线：这一行亮到哪一列。越近越暗，用抖动过渡
  const [edgeLobe, edgeRow] = [Math.floor(lit / COLS / N), Math.floor(lit / COLS) % N];
  const dusk = Math.min(1, N / 60);
  const top = Math.max(0, Math.floor(cy - R));
  const bottom = Math.min(out.h, Math.ceil(cy + R));
  const left = Math.max(0, Math.floor(cx - R));
  const right = Math.min(out.w, Math.ceil(cx + R));
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const u = (x + 0.5 - cx) / R;
      const v = (cy - y - 0.5) / R;
      const q = u * u + v * v;
      if (q > 1) continue;
      const s = Math.sqrt(1 - q);
      const up = v * ct + s * st;
      const lon = Math.atan2(u, s * ct - v * st) + view.lon;
      const row = Math.min(N - 1, Math.floor(((1 - up) / 2) * N));
      const col = ((Math.floor((lon / 2 / Math.PI) * M) % M) + M) % M;
      const k = Math.floor(col / COLS) * COLS * N + row * COLS + (col % COLS);
      const light = s * 0.62 + v * 0.52 - u * 0.58;
      let level = light > 0.4 ? 0 : light > 0.08 ? 1 : 2;
      let color;
      if (k < lit) {
        const gap = ((edgeLobe + (row < edgeRow ? 1 : 0)) * COLS - 1 - col + M * 2) % M;
        const near = gap / dusk + ((x + y) & 1) * 3;
        if (near < 10) level = Math.max(level, near < 4 ? 2 : 1);
        // 选了某一天就只有那天最亮，平时是今天最亮
        if (mark ? k >= mark[0] && k < mark[1] : k >= today) level = 0;
        else if (mark) level = Math.max(level, 1);
        color = colors[level][world.cloud[k] ? 8 : world.kinds[k]];
        if (q > rim && light > 0.08) color = lighten(color, 0.45);
      } else if (k < todo) color = TODO[level];
      else if (q > rim) color = RIM;
      else if (col % COLS === 0 || row % line === 0) color = LINES[level];
      else color = (k >= nextStage ? NEXT : NIGHT)[level];
      const i = y * out.w + x;
      out.px[i] = color;
      if (out.hit) out.hit[i] = tag * 2 ** 20 + k + 1;
    }
  }
  if (mark) outline(out, mark, tag);
}

/** 给一段分钟描一圈白边 */
function outline(out, [from, to], tag) {
  const inside = (i) => {
    const k = out.hit[i] - 1 - tag * 2 ** 20;
    return k >= from && k < to;
  };
  for (let y = 1; y < out.h - 1; y++)
    for (let x = 1; x < out.w - 1; x++) {
      const i = y * out.w + x;
      if (!out.hit[i] || inside(i)) continue;
      if (inside(i - 1) || inside(i + 1) || inside(i - out.w) || inside(i + out.w))
        out.px[i] = WHITE;
    }
}

/** 第 k 分钟现在在画布的哪一块；转到背面时是 null */
export function locate(world, { cx, cy, view }, k) {
  const at = place(k, world.M, world.N);
  const R = world.N / 2;
  const flat = Math.sqrt(1 - at.y * at.y);
  const [x, z] = [Math.sin(at.lon - view.lon) * flat, Math.cos(at.lon - view.lon) * flat];
  const [st, ct] = [Math.sin(view.tilt), Math.cos(view.tilt)];
  if (z * ct + at.y * st < 0.05) return null;
  return [Math.floor(cx + x * R), Math.floor(cy - (at.y * ct - z * st) * R)];
}

// ---------- 剪下来的一天 ----------
/** 在 (x, y) 画某一天：一行 15 分钟，没学的用 empty 填。返回画了几行 */
export function patch(out, world, { from, to, target }, x, y, empty, maxRows = 99) {
  const count = to - from;
  const rows = Math.min(maxRows, Math.ceil(Math.max(count, target) / COLS));
  for (let n = 0; n < rows * COLS; n++) {
    const color = n < count ? litColor(world, from + n) : n < target ? empty : 0;
    const i = (y + Math.floor(n / COLS)) * out.w + x + (n % COLS);
    if (color) out.px[i] = color;
  }
  return rows;
}

/** 摊开的整张地图：一瓣 15 列，从左到右 */
export function unroll(out, world, mark) {
  const { M, N, lit, kinds } = world;
  const todo = lit + leftToday(world);
  const line = Math.max(6, Math.round(world.plan.daily / COLS));
  if (out.hit) out.hit.fill(0);
  for (let k = 0; k < kinds.length; k++) {
    const lobe = Math.floor(k / (COLS * N));
    const rest = k - lobe * COLS * N;
    const row = Math.floor(rest / COLS);
    const col = rest % COLS;
    const i = row * out.w + lobe * COLS + col;
    if (i >= out.px.length) break;
    const grid = col === 0 || row % line === 0;
    out.px[i] =
      k < lit
        ? litColor(world, k, mark && (k < mark[0] || k >= mark[1]) ? 1 : 0)
        : k < todo
          ? TODO[0]
          : k >= world.total
            ? 0
            : (grid ? LINES : NIGHT)[0];
    if (out.hit && k < world.total) out.hit[i] = k + 1;
  }
  if (mark && out.hit) outline(out, mark, 0);
  return M;
}
