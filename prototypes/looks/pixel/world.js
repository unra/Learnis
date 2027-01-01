// 一个计划就是一颗星球，球面按等面积切成格子，一格一分钟。
// 经度每 15 格是一瓣，从北极往南一行行排（一行一刻钟），排满一瓣往东接下一瓣；学过的从头亮起。
import { addDays, store } from '../store.js';

export const COLS = 15;

// ---------- 地形：三维噪声，同一个计划每次长得一样 ----------
function hash(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ seed;
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
const mix = (a, b, t) => a + (b - a) * t;
function noise(x, y, z, seed) {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const ease = (t) => t * t * (3 - 2 * t);
  const [u, v, w] = [ease(x - i), ease(y - j), ease(z - k)];
  const edge = (b, c) => mix(hash(i, j + b, k + c, seed), hash(i + 1, j + b, k + c, seed), u);
  return mix(mix(edge(0, 0), edge(1, 0), v), mix(edge(0, 1), edge(1, 1), v), w);
}
function rough(x, y, z, seed, octaves) {
  let sum = 0;
  let size = 1;
  let total = 0;
  for (let n = 0; n < octaves; n++) {
    sum += size * noise(x, y, z, seed + n * 101);
    total += size;
    size *= 0.58;
    x *= 2.1;
    y *= 2.1;
    z *= 2.1;
  }
  return sum / total - 0.5;
}

/** 0 深海 1 海 2 浅滩 3 沙地 4 草 5 树 6 密林 7 高地；云是 8 */
function terrain(x, y, z, seed, sea) {
  const e = rough(x, y * 1.35, z, seed, 5) - sea;
  if (e < -0.11) return 0;
  if (e < -0.03) return 1;
  if (e < 0.004) return 2;
  const wet = rough(x * 0.9 + 9, y * 1.1, z * 0.9, seed + 77, 4);
  if (e < 0.022 || wet < -0.13) return 3;
  if (e > 0.2) return 7;
  if (wet > 0.07) return 6;
  return wet > -0.015 ? 5 : 4;
}
/** 前一个阶段岛多，后面的陆地多：看得出换了一块地方 */
const SEA = [0.035, -0.045, 0.01, -0.02];

/**
 * 每颗星球第一次算出来的样子 { N, lobes, kinds, key }。学过的地方以后不能变样：
 * 行数定了就不改，延长、提前做完只在东边加减还没学的瓣。真做时要存进数据库。
 */
const lands = new Map();
function landOf(plan, total, bounds) {
  let land = lands.get(plan.id);
  if (!land) {
    const lobes = Math.max(2, Math.round(Math.sqrt(total * Math.PI) / COLS));
    land = { lobes, N: Math.ceil(total / COLS / lobes) };
    lands.set(plan.id, land);
  }
  const { lobes, N } = land;
  const lobe = COLS * N;
  const M = COLS * Math.max(2, Math.ceil(total / lobe));
  const key = [M, ...bounds].join();
  if (land.key === key) return { M, N, kinds: land.kinds };
  const kinds = new Uint8Array(M * N);
  const scale = 1.2 + N / 48;
  for (let k = 0, stage = 0; k < kinds.length; k++) {
    while (k >= bounds[stage] && stage < bounds.length - 1) stage++;
    // 地形按原来的大小取；多出来的瓣换一片没用过的地方
    const at = place(k, COLS * lobes, N);
    const flat = Math.sqrt(1 - at.y * at.y);
    const far = 5 + 20 * Math.floor(k / lobe / lobes);
    kinds[k] = terrain(
      Math.sin(at.lon) * flat * scale + 5,
      at.y * scale + far,
      Math.cos(at.lon) * flat * scale + 5,
      plan.id * 9176 + 52,
      SEA[stage % 4],
    );
  }
  Object.assign(land, { key, kinds });
  return { M, N, kinds };
}

/** 第 k 分钟在球面上的位置：经度（弧度）和高度 y（1 是北极） */
export function place(k, M, N) {
  const lobe = Math.floor(k / (COLS * N));
  const rest = k - lobe * COLS * N;
  return {
    lon: ((lobe * COLS + (rest % COLS) + 0.5) / M) * 2 * Math.PI,
    y: 1 - (2 * (Math.floor(rest / COLS) + 0.5)) / N,
  };
}

// ---------- 从学习记录算出这颗星球 ----------
let cache = new Map();
/** 数据变了就重算；地形没变的不重算 */
export const forgetWorlds = () => (cache = new Map());

export function worldOf(id) {
  if (!cache.has(id)) cache.set(id, build(store.plan(id)));
  return cache.get(id);
}

function build(plan) {
  let lit = 0;
  const days = plan.days.map((d) => {
    const from = lit;
    lit += Math.floor(d.studied / 60);
    return { date: d.date, from, to: lit, target: d.target };
  });
  let end = 0;
  const stages = plan.stages.map((s) => {
    const from = end;
    const studied = s.start
      ? days
          .filter((d) => d.date >= s.start && d.date <= (s.end ?? store.today))
          .reduce((sum, d) => sum + d.to - d.from, 0)
      : 0;
    // 做完的阶段有多大由实际学了多久定，没做完的先按预估
    end += s.state === 'done' ? studied : Math.max(s.estimate, studied);
    return { ...s, from, to: end };
  });
  const total = Math.max(end, lit, COLS);
  const { M, N, kinds } = landOf(
    plan,
    total,
    stages.map((s) => s.to),
  );
  // 当天超过目标的那些分钟是云
  const cloud = new Uint8Array(M * N + 1440);
  for (const d of days) if (d.target) cloud.fill(1, Math.min(d.to, d.from + d.target), d.to);
  return { id: plan.id, plan, days, stages, total, lit, M, N, kinds, cloud };
}

export const dayIn = (world, date) => world.days.find((d) => d.date === date);
/** 第 k 分钟是哪天学的 */
export const dayAt = (world, k) => world.days.find((d) => k >= d.from && k < d.to);
/** 今天还要亮的有几块 */
export const leftToday = (world) => {
  const today = dayIn(world, store.today);
  return today ? Math.max(0, today.target - (today.to - today.from)) : 0;
};

/** 照最近 14 天的速度，学完 left 分钟要到哪天；最近没学就算不出来 */
export function finishDate(plan, left) {
  const perDay = plan.average / 60;
  return perDay > 1 ? addDays(store.today, Math.ceil(left / perDay)) : null;
}
