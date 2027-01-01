// 云：很多小球堆成一团，记下每个像素朝哪边、在云里多高，再按光的方向分成四档平涂。
// 形状只算一次；天色变了只重新上色。
import { fbm, noise, randomFrom } from './noise.js';

/** 一团云：骨架是几个大球，大球的上半边再长小球，小球上再长更小的 */
function cluster(rand, { x, base, bones, z = 0 }) {
  const puffs = [];
  const top = Math.max(...bones.map(([, up, r]) => up + r));
  const put = (px, py, r, depth, pz) => {
    puffs.push({ x: px, y: py, r, z: pz, base, top });
    if (depth === 0) return;
    const count = depth === 2 ? 10 : 7;
    for (let i = 0; i < count; i += 1) {
      const angle = Math.PI * (1.04 + ((i + rand() * 0.9) / count) * 0.96);
      const size = r * (depth === 2 ? 0.34 + rand() * 0.24 : 0.26 + rand() * 0.24);
      const out = r * (0.78 + rand() * 0.16);
      put(
        px + Math.cos(angle) * out,
        py + Math.sin(angle) * out,
        size,
        depth - 1,
        pz - r * (0.22 + rand() * 0.25), // 压在后面：里面干净，边上鼓起来
      );
    }
  };
  for (const [dx, up, r, dz = 0] of bones) put(x + dx, base - up, r, 2, z + dz);
  return puffs;
}

export function makeClouds(width, height, scale, clusters, seed = 7) {
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  const depth = new Float32Array(w * h).fill(-1e9);
  const nx = new Int8Array(w * h);
  const ny = new Int8Array(w * h);
  const lift = new Uint8Array(w * h);
  const on = new Uint8Array(w * h);
  const rand = randomFrom(seed);

  // 从前往后画，被挡住的像素早早跳过
  const puffs = clusters.flatMap((c) => cluster(rand, c)).sort((a, b) => b.z + b.r - a.z - a.r);
  for (const p of puffs) {
    const nearest = p.z + p.r;
    const reach = p.r * 1.25;
    const x0 = Math.max(0, Math.floor((p.x - reach) * scale));
    const x1 = Math.min(w - 1, Math.ceil((p.x + reach) * scale));
    const y0 = Math.max(0, Math.floor((p.y - reach) * scale));
    const y1 = Math.min(h - 1, Math.ceil((p.y + reach) * scale));
    for (let j = y0; j <= y1; j += 1) {
      const y = j / scale;
      for (let i = x0; i <= x1; i += 1) {
        const at = j * w + i;
        if (depth[at] >= nearest) continue;
        const x = i / scale;
        // 边缘拿噪声推一推，不要正圆
        const r = p.r * (0.94 + noise(x * 0.04 + p.r, y * 0.04) * 0.12);
        const dx = (x - p.x) / r;
        const dy = (y - p.y) / r;
        const d = dx * dx + dy * dy;
        if (d >= 1) continue;
        // 云底是平的，略有起伏
        if (y > p.base + (fbm(x * 0.018, p.base) - 0.5) * 26) continue;
        const z = p.z + Math.sqrt(1 - d) * p.r;
        if (z <= depth[at]) continue;
        depth[at] = z;
        nx[at] = dx * 127;
        ny[at] = dy * 127;
        lift[at] = Math.max(0, Math.min(1, (p.base - y) / p.top)) * 255;
        on[at] = 1;
      }
    }
  }
  // 把朝向磨一磨，云里的明暗线就是圆润的；轮廓不受影响
  for (const field of [nx, ny]) soften(field, on, w, h, Math.round(5 * scale));
  return { w, h, scale, nx, ny, lift, on };
}

/** 只在云里面取平均，横竖各来两遍 */
function soften(field, on, w, h, radius) {
  const copy = new Int8Array(field.length);
  const pass = (from, to, count, length, step, stride) => {
    for (let line = 0; line < count; line += 1) {
      const start = line * stride;
      let sum = 0;
      let n = 0;
      for (let i = -radius; i < length; i += 1) {
        const add = start + (i + radius) * step;
        if (i + radius < length && on[add]) {
          sum += from[add];
          n += 1;
        }
        const drop = start + (i - radius - 1) * step;
        if (i - radius - 1 >= 0 && on[drop]) {
          sum -= from[drop];
          n -= 1;
        }
        const at = start + i * step;
        if (i >= 0 && on[at]) to[at] = sum / (n || 1);
      }
    }
  };
  for (let round = 0; round < 2; round += 1) {
    pass(field, copy, h, w, 1, w);
    pass(copy, field, w, h, w, 1);
  }
}

/** 上色。light：光从哪边来 [x, y]，y 向上为负 */
export function paintClouds(canvas, field, colors, light) {
  const { w, h, scale, nx, ny, lift, on } = field;
  if (canvas.width !== w) Object.assign(canvas, { width: w, height: h });
  const context = canvas.getContext('2d');
  const image = context.createImageData(w, h);
  const out = new Uint32Array(image.data.buffer);
  const [c1, c2, c3, c4] = colors.map(([r, g, b]) => (255 << 24) | (b << 16) | (g << 8) | r);
  const [lx, ly] = light;
  for (let j = 0; j < h; j += 1)
    for (let i = 0; i < w; i += 1) {
      const at = j * w + i;
      if (!on[at]) continue;
      const facing = (nx[at] * lx + ny[at] * ly) / 127; // -1–1
      const wobble = noise((i / scale) * 0.03, (j / scale) * 0.03) - 0.5;
      const v = facing * 0.62 + (lift[at] / 255) * 0.62 + wobble * 0.2;
      out[at] = v > 0.44 ? c1 : v > 0.26 ? c2 : v > 0.02 ? c3 : c4;
    }
  context.putImageData(image, 0, 0);
}
