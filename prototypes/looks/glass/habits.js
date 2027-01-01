// 四种植物各自的姿态：主干怎么走、大枝往哪伸、一周的叶怎么排、叶长什么样。
// 点的坐标是「标准大小」（累计 hours 小时）时的，y 向下；叶的角度 0 朝上，顺时针为正。
import { hermite, mix, radius, turn } from './geometry.js';

const DEG = Math.PI / 180;
const slotsOf = (count, at) =>
  Array.from({ length: count }, (_, i) => at(i, count > 1 ? (i / (count - 1)) * 2 - 1 : 0));

/** 松：斜干，一枝低低地横出去，树冠先往外再收回来；一周是一片平铺的针叶 */
const pine = {
  leaf: 'needles',
  hours: 232,
  trunkWidth: 38,
  flare: 1,
  trunk: [
    [0, 0],
    [-24, -64],
    [-36, -132],
    [2, -200],
    [38, -248],
  ],
  first: 78,
  step: 31,
  limb: (i) =>
    [
      {
        side: -1,
        at: 0.3,
        first: 96,
        step: 43,
        labelAt: 0.62,
        points: [
          [-34, -60],
          [-102, -100],
          [-186, -100],
          [-262, -66],
          [-334, -30],
          [-408, -22],
        ],
      },
      {
        side: 1,
        at: 1,
        first: 30,
        step: 34,
        labelAt: 0.3,
        points: [
          [40, -52],
          [56, -122],
          [26, -192],
          [-40, -244],
          [-122, -264],
          [-206, -250],
          [-272, -208],
        ],
      },
      {
        side: 1,
        at: 0.7,
        points: [
          [52, -34],
          [126, -42],
          [204, -20],
          [270, 22],
        ],
      },
    ][i] ?? {
      side: -1,
      at: 0.9,
      points: [
        [-60, -60],
        [-140, -90],
        [-220, -80],
      ],
    },
  sideOf: (i) => (i % 2 ? 1 : -1),
  pad({ from, dir, side, count, radius: r, u, size, rand }) {
    const out = turn(dir, side * 62 * DEG);
    const flat = Math.abs(dir[0]) > 0.72; // 大枝接近水平：一片在上、一片在下，都朝着枝头的方向
    const hx = flat ? Math.sign(dir[0]) : Math.sign(out[0]);
    const up = flat && out[1] < 0;
    const loose = mix(0.78, 1.25, rand());
    const reach =
      (flat ? (up ? 34 : 14) : mix(64, 30, Math.min(1, u / (330 * size)))) * size * loose;
    const half = (count - 1) * r * 0.31;
    return {
      hx,
      x: from[0] + hx * (reach * 0.8 + half * (flat ? 0.5 : 0.85)),
      y: from[1] + (flat ? (up ? -reach * 0.7 : 27 * size) : -reach * mix(0.1, 0.55, rand())),
      tilt: mix(0.02, 0.16, rand()), // 外沿稍稍垂一点，几片不会平得像书架
      a: half + r * 0.9,
      b: r * 0.62,
      front: flat && !up,
    };
  },
  gap: 0.86,
  lay({ from, dir, pad, days, radius: r }) {
    const { hx, x, y, tilt } = pad;
    const half = (days.length - 1) * r * 0.31;
    // 枝条在叶团底下接上：接点总在大枝的外侧，免得往回折
    const near = Math.max(hx * (from[0] - x) + 14, -half - r * 0.35);
    const joint = [x + hx * Math.min(near, half * 0.4), y + r * 0.26 + Math.min(near, 0) * tilt];
    const l = Math.hypot(joint[0] - from[0], joint[1] - from[1]);
    const twig = hermite(from, [dir[0] * l, dir[1] * l], joint, [hx * l * 0.9, -l * 0.1], 5);
    const slots = slotsOf(days.length, (i, s) => {
      const own = radius(Math.max(days[i].studied / 60, days[i].target * 0.4)) || r * 0.5;
      const back = i % 2;
      const px = x + hx * s * half;
      const py =
        y + s * half * tilt - r * (0.24 * (1 - s * s) + (back ? 0.32 : 0)) + (r - own) * 0.1;
      const reach = (px - joint[0]) * hx;
      return {
        x: px,
        y: py,
        angle: hx * s * 24 * DEG,
        z: back ? 0 : 1 + (1 - Math.abs(s)),
        stem: hermite(
          joint,
          [hx * reach * 1.1, r * 0.08],
          [px, py],
          [hx * reach * 0.25, -r * 0.7],
          6,
        ),
      };
    });
    return { twig, slots };
  },
};

/** 柳：细高的干，一周是一条垂下来的枝，叶左右交替 */
const willow = {
  leaf: 'lance',
  hours: 72,
  trunkWidth: 15,
  flare: 0.9,
  trunk: [
    [0, 0],
    [9, -66],
    [4, -138],
    [-10, -198],
  ],
  first: 4,
  step: 11.5,
  limb: () => ({
    side: 1,
    at: 1,
    labelAt: 0.9,
    points: [
      [-6, -36],
      [4, -78],
      [20, -118],
      [30, -160],
    ],
  }),
  sideOf: (i) => (i % 2 ? -1 : 1),
  pad({ from, side, count, radius: r, u, size, rand }) {
    const k = Math.min(1, u / (130 * size));
    const reach = mix(118, 30, k) * size * mix(0.84, 1.12, rand());
    return { side, count, r, x: from[0] + side * reach, y: from[1] - mix(18, 34, k) * size, k };
  },
  lay({ from, dir, pad, days, radius: r }) {
    const { side, x, y } = pad;
    const reach = Math.abs(x - from[0]);
    const drop = days.length * r * 1.12 + 20;
    const rise = hermite(
      from,
      [dir[0] * reach, dir[1] * reach * 0.9],
      [x, y],
      [side * reach * 0.7, reach * 0.34],
      4,
    );
    const fall = hermite(
      [x, y],
      [side * drop * 0.24, drop * 0.12],
      [x + side * drop * 0.16, y + drop],
      [-side * drop * 0.1, drop * 1.2],
      3,
    );
    const twig = [...rise, ...fall.slice(1)];
    const slots = slotsOf(days.length, (i) => {
      const t = (i + 0.75) / days.length;
      const n = Math.min(fall.length - 1, Math.round(t * (fall.length - 1)));
      const [a, b] = [fall[Math.max(0, n - 1)], fall[n]];
      const down = Math.atan2(b[0] - a[0], -(b[1] - a[1]));
      const last = i === days.length - 1;
      return { x: b[0], y: b[1], angle: down + (last ? 0.08 : i % 2 ? 0.62 : -0.62) * side, z: i };
    });
    return { twig, slots, front: pad.k < 0.45 };
  },
};

/** 酢浆草：贴着地一丛，一周一根长叶柄，顶上几片心形小叶 */
const clover = {
  leaf: 'heart',
  hours: 12.5,
  trunkWidth: 9,
  flare: 0.5,
  trunk: [
    [0, 0],
    [1, -12],
    [0, -22],
  ],
  first: 1,
  step: 1.2,
  limb: () => ({
    side: 1,
    at: 1,
    labelAt: 0.9,
    points: [
      [0, -10],
      [0, -20],
    ],
  }),
  sideOf: (i) => (i % 2 ? -1 : 1),
  pad({ from, side, count, radius: r, limb, u, size, rand }) {
    const k = limb.weeks.findIndex((w) => w.u === u) / Math.max(1, limb.weeks.length - 1);
    const a = side * mix(66, 9, k) * DEG;
    const h = mix(74, 112, k) * size * mix(0.9, 1.06, rand());
    return { side, r, count, x: from[0] + Math.sin(a) * h, y: from[1] - Math.cos(a) * h * 0.95, a };
  },
  lay({ from, pad, days, radius: r }) {
    const { x, y, a } = pad;
    const h = Math.hypot(x - from[0], y - from[1]);
    const twig = hermite(
      from,
      [Math.sin(a) * h * 0.2, -h * 1.1],
      [x, y],
      [Math.sin(a) * h * 1.1, -h * 0.35],
      4,
    );
    const n = Math.max(3, days.length);
    const slots = slotsOf(days.length, (i) => ({
      x,
      y,
      angle: a * 0.75 + (i - (days.length - 1) / 2) * (n > 3 ? 78 : 104) * DEG,
      z: i === (days.length - 1) / 2 ? 1 : 0,
    }));
    return { twig, slots, front: Math.abs(a) > 0.6 || r === 0 };
  },
};

/** 桉：一根弯出去的长枝，一周一对圆叶 */
const gum = {
  leaf: 'round',
  hours: 27.5,
  trunkWidth: 7,
  flare: 0.5,
  trunk: [
    [0, 0],
    [-10, -26],
    [-14, -48],
  ],
  first: 6,
  step: 25,
  limb: () => ({
    side: 1,
    at: 1,
    labelAt: 0.9,
    points: [
      [-4, -58],
      [18, -116],
      [62, -158],
      [118, -172],
      [170, -156],
      [212, -122],
      [240, -80],
    ],
  }),
  sideOf: (i) => (i % 2 ? -1 : 1),
  pad: ({ from, dir, radius: r }) => ({ x: from[0], y: from[1], dir, r }),
  lay({ from, dir, days, radius: r, side: turnOf }) {
    const heading = Math.atan2(dir[0], -dir[1]);
    const end = [from[0] + dir[0] * 5, from[1] + dir[1] * 5];
    const slots = slotsOf(days.length, (i) => {
      const side = i % 2 ? 1 : -1;
      const a = heading + side * (i > 1 ? 0.4 : turnOf > 0 ? 1.3 : 0.95);
      const stem = r * 0.34;
      return {
        x: end[0] + Math.sin(a) * stem,
        y: end[1] - Math.cos(a) * stem,
        angle: a,
        z: side > 0 ? 1 : 0,
        squash: turnOf > 0 ? 1 : 0.62,
        stem: [end, [end[0] + Math.sin(a) * stem, end[1] - Math.cos(a) * stem]],
      };
    });
    return { twig: [from, end], slots, front: true };
  },
};

const habits = [pine, willow, clover, gum];
export const habitOf = (id) => habits[(id - 1) % habits.length];
