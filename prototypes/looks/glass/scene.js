// 画布：同一批叶子有三种排法——长成树（今天）、按日子摊开（月历）、拆开来比（计划）。
// 换页时叶子从一种排法移到另一种。只在有变化时画，不空转。
import { TODAY } from '../store.js';
import { clamp, ease, mix, radius } from './geometry.js';
import { drawLeaf, drawPlant } from './draw.js';

const MOVE = 380; // 换排法的时长
const quiet = matchMedia('(prefers-reduced-motion: reduce)');
const smooth = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** 一株占着的地方：叶子和枝干上的一串点 */
const bodyOf = (plant) => [
  ...plant.leaves.map(({ x, y }) => [x, y]),
  ...plant.weeks.flatMap((w) =>
    [...w.trunkPart, ...w.limbPart, ...w.twigPart].filter((_, i) => i % 16 === 0),
  ),
];

/** 几株放在一起：大的先站定，小的找空当，少占宽、少互相压、牌子不打架。株数不变就不再挪 */
const places = new Map();
function arrange(plants) {
  const known = plants.map((p) => `${p.plan.id}:${p.weeks.length}`).join();
  const order = [...plants].sort((a, b) => b.plan.studied - a.plan.studied);
  if (!places.has(known)) places.set(known, findPlaces(order));
  for (const [i, plant] of order.entries()) Object.assign(plant, places.get(known)[i]);
  return order;
}
function findPlaces(order) {
  const placed = [];
  for (const [rank, plant] of order.entries()) {
    const body = bodyOf(plant);
    const near = (x) => {
      let cost = 0;
      const [l, r] = [
        Math.min(...placed.map((p) => p.gx + p.box.left), x + plant.box.left),
        Math.max(...placed.map((p) => p.gx + p.box.right), x + plant.box.right),
      ];
      cost += r - l;
      for (const p of placed) {
        cost += Math.max(0, 150 - Math.abs(p.gx - x)) * 6;
        for (const a of p.body)
          for (const b of body)
            if ((a[0] + p.gx - b[0] - x) ** 2 + (a[1] - b[1]) ** 2 < 576) cost += 9;
      }
      return cost;
    };
    let best = 0;
    if (placed.length)
      for (let x = -420, low = Infinity; x < 900; x += 10) {
        const cost = near(x);
        if (cost < low) [low, best] = [cost, x];
      }
    placed.push({ gx: best, gy: rank > 1 ? 14 + rank * 4 : 0, box: plant.box, body }); // 小的站前面一点
  }
  return placed.map(({ gx, gy }) => ({ gx, gy }));
}

export function createScene(canvas, on) {
  const ctx = canvas.getContext('2d');
  const s = {
    plants: [],
    look: null, // { ink, accent, tints: { planId: 颜色 } }
    focus: null, // 选中的计划
    running: null, // 正在计时的计划
    waiting: null, // 今天还要学的几个；别的淡下去
    until: TODAY,
    hover: null,
    mode: 'tree',
    spots: null, // 月历和计划页给的位置
    insets: { left: 0, right: 0, top: 0, bottom: 0 },
    cam: { x: 0, y: 0, z: 1 },
    fitted: 'all', // 'all' 全部、计划 id、null 用户自己动过
    preview: null, // 拖动读数时今天的叶跟着变
    pins: new Set(),
  };
  let from = null; // 换排法时上一种的样子
  let started = 0;
  let flight = null; // 镜头在移动
  let frame = 0;
  let [width, height, dpr] = [0, 0, 1];

  const invalidate = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  // ---------- 镜头 ----------
  const toScreen = (x, y, cam = s.cam) => [cam.x + x * cam.z, cam.y + y * cam.z];
  function fitTo(boxes, limit = 1.25) {
    const [l, r] = [Math.min(...boxes.map((b) => b.left)), Math.max(...boxes.map((b) => b.right))];
    const [t, b] = [Math.min(...boxes.map((b) => b.top)), Math.max(...boxes.map((b) => b.bottom))];
    const { insets: i } = s;
    // 单计划时虚线尽头还有阶段的名字，两边给它留地方；多计划时脚下有牌子
    const [label, plate] = s.plants.length === 1 ? [44, 0] : [0, 66];
    const [w, h] = [width - i.left - i.right, height - i.top - i.bottom - plate];
    const z = clamp(Math.min((w - label) / (r - l), h / (b - t)), 0.15, limit);
    return {
      z,
      x: i.left + (w - (l + r) * z) / 2,
      y: i.top + (h - (t + b) * z) / 2 + ((b - t) * z < h ? (h - (b - t) * z) * 0.3 : 0),
    };
  }
  const boxOf = (p, whole) => {
    const rest = p.limbs.flatMap((limb) => (whole && limb.rest) || []);
    return {
      left: p.gx + Math.min(p.box.left, ...rest.map(([x]) => x)) - 12,
      right: p.gx + Math.max(p.box.right, ...rest.map(([x]) => x)) + 12,
      top: p.gy + Math.min(p.box.top, ...rest.map(([, y]) => y)) - 14,
      bottom: p.gy + p.box.bottom,
    };
  };
  function fitCam() {
    const one = s.plants.find((p) => p.plan.id === s.fitted);
    if (one) return fitTo([boxOf(one, true)], 1.9);
    return fitTo(s.plants.map((p) => boxOf(p, s.plants.length === 1)));
  }
  function fly(to, ms = 260) {
    if (quiet.matches || !width) s.cam = to;
    else flight = { from: s.cam, to, start: performance.now(), ms };
    invalidate();
  }
  /** 重新对准；now 为真时直接到位（改窗口大小时） */
  const refit = (now) => {
    if (!s.plants.length || !width || !s.fitted) return invalidate();
    if (now) {
      flight = null;
      s.cam = fitCam();
      invalidate();
    } else fly(fitCam());
  };
  function zoomAt(factor, px, py, ms) {
    const now = flight?.to ?? s.cam;
    const z = clamp(now.z * factor, 0.2, 6);
    const k = z / now.z;
    s.fitted = null;
    const to = { z, x: px - (px - now.x) * k, y: py - (py - now.y) * k };
    if (ms) fly(to, ms);
    else {
      flight = null;
      s.cam = to;
      invalidate();
    }
  }

  // ---------- 每片叶在各种排法里的位置 ----------
  const live = (leaf) =>
    s.preview && leaf.kind === 'today' && leaf.planId === s.preview.planId
      ? { ...leaf, minutes: s.preview.minutes }
      : leaf;
  function placeIn(mode, leaf, plant, spots = s.spots) {
    if (mode === 'tree') {
      const [x, y] = toScreen(plant.gx + leaf.x, plant.gy + leaf.y);
      return { x, y, angle: leaf.angle, scale: s.cam.z, squash: leaf.squash ?? 1 };
    }
    if (mode === 'month') {
      const spot = spots?.leaf(leaf);
      return spot && { squash: 1, ...spot };
    }
    const spot = spots?.part(plant, leaf.limb);
    return (
      spot && {
        x: spot.x + (leaf.x - spot.ox) * spot.scale,
        y: spot.y + (leaf.y - spot.oy) * spot.scale,
        angle: leaf.angle,
        scale: spot.scale,
        squash: leaf.squash ?? 1,
      }
    );
  }
  const lookOf = (plant) => ({
    ink: s.look.ink,
    accent: s.look.accent,
    tint: s.look.tints[plant.plan.id],
    body: s.look.body,
    until: s.until,
    alive: s.running === plant.plan.id,
  });
  const leafLook = (leaf, look) => {
    const now = leaf.date === (s.mode === 'month' ? TODAY : s.until);
    return {
      ink: now ? look.accent : look.ink,
      tint: now ? look.accent : look.tint,
      body: now ? (look.alive ? 0.4 : 0.14) : look.body,
      weight: 1,
      target: leaf.date === TODAY,
    };
  };

  function woodIn(mode, alpha, spots = s.spots) {
    if (mode === 'month' || alpha <= 0) return;
    for (const plant of s.plants) {
      const look = lookOf(plant);
      const parts =
        mode === 'tree'
          ? [
              {
                x: toScreen(plant.gx, 0)[0],
                y: toScreen(0, plant.gy)[1],
                scale: s.cam.z,
                ox: 0,
                oy: 0,
              },
            ]
          : (spots?.parts(plant) ?? []);
      for (const part of parts) {
        ctx.save();
        ctx.setTransform(
          dpr * part.scale,
          0,
          0,
          dpr * part.scale,
          dpr * (part.x - part.ox * part.scale),
          dpr * (part.y - part.oy * part.scale),
        );
        ctx.globalAlpha =
          alpha *
          (part.alpha ?? 1) *
          (mode === 'tree' &&
          s.waiting?.length &&
          !s.waiting.includes(plant.plan.id) &&
          s.focus !== plant.plan.id
            ? 0.45
            : 1);
        drawPlant(
          ctx,
          plant,
          {
            ...look,
            hot: s.hover?.week,
            live,
            only: part.limb,
            leaves: !from,
            rest: mode !== 'tree' || s.plants.length === 1 || s.fitted === plant.plan.id,
          },
          1 / part.scale,
        );
        ctx.restore();
      }
    }
  }

  // ---------- 画一帧 ----------
  function draw(time) {
    frame = 0;
    if (!s.look || !width) return;
    if (flight) {
      const t = clamp((time - flight.start) / flight.ms, 0, 1);
      const k = ease(t);
      const [a, b] = [flight.from, flight.to];
      const z = a.z * (b.z / a.z) ** k;
      // 位置跟着缩放走，放大时不会甩出去
      const f = Math.abs(b.z - a.z) > 1e-4 ? (z - a.z) / (b.z - a.z) : k;
      s.cam = { z, x: mix(a.x, b.x, f), y: mix(a.y, b.y, f) };
      if (t === 1) flight = null;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const t = from ? clamp((time - started) / MOVE, 0, 1) : 1;
    if (t === 1) from = null;
    if (from) {
      // 换排法：枝干先淡出，叶子搬家，新的枝干再淡入
      woodIn(from.mode, 1 - t * 2.6, from.spots);
      woodIn(s.mode, t * 2.2 - 1.2);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const plant of s.plants) {
        const look = lookOf(plant);
        for (const raw of plant.leaves) {
          const leaf = live(raw);
          const [a, b] = [
            placeIn(from.mode, leaf, plant, from.spots),
            placeIn(s.mode, leaf, plant),
          ];
          if (!a && !b) continue;
          const [p, q] = [a ?? { ...b, scale: 0.01 }, b ?? { ...a, scale: 0.01 }];
          const late = (leaf.seed % 100) / 100;
          const k = smooth(clamp(t * 1.3 - late * 0.3, 0, 1));
          ctx.globalAlpha = 1;
          drawLeaf(
            ctx,
            plant.habit.leaf,
            leaf,
            {
              x: mix(p.x, q.x, k),
              y: mix(p.y, q.y, k) - Math.sin(k * Math.PI) * 18,
              angle: mix(p.angle, q.angle, k),
              scale: mix(p.scale, q.scale, k),
              squash: mix(p.squash, q.squash, k),
            },
            leafLook(leaf, look),
          );
        }
      }
    } else if (s.mode === 'month') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const plant of s.plants)
        for (const raw of plant.leaves) {
          const spot = placeIn('month', raw, plant);
          if (!spot) continue;
          ctx.globalAlpha = spot.alpha ?? 1;
          drawLeaf(ctx, plant.habit.leaf, live(raw), spot, leafLook(raw, lookOf(plant)));
        }
    } else woodIn(s.mode, 1);
    for (const pin of s.pins) pin(toScreen, s.cam);
    on.frame?.(s.cam);
    if (flight || from) invalidate();
  }

  // ---------- 鼠标 ----------
  /** 鼠标下面是哪片叶；没有叶时看离哪株近 */
  function leafAt(px, py) {
    let best = null;
    for (const plant of s.plants)
      for (const raw of plant.leaves) {
        if (raw.date > s.until && raw.kind !== 'bud') continue;
        const p = placeIn('tree', raw, plant);
        const r =
          Math.max(
            raw.kind === 'leaf' || raw.kind === 'today' ? radius(Math.max(raw.minutes, 20)) : 7,
            7 / p.scale,
          ) * p.scale;
        const long =
          plant.habit.leaf === 'lance' ? 0.95 : plant.habit.leaf === 'needles' ? 0.45 : 0.7;
        const [cx, cy] = [p.x + Math.sin(p.angle) * r * long, p.y - Math.cos(p.angle) * r * long];
        const d = Math.hypot(px - cx, py - cy) / (r * 0.85);
        if (d < 1 && (!best || d < best.d - (raw.front ? 0.2 : 0)))
          best = { d, leaf: raw, plant, x: cx, y: p.y - r * 1.05 };
      }
    return best;
  }
  function plantAt(px, py) {
    const hit = leafAt(px, py);
    if (hit) return hit.plant;
    return s.plants.find((p) => {
      const [x, y] = toScreen(p.gx, p.gy);
      const w = Math.max(16, p.trunkWidth * s.cam.z);
      return Math.abs(px - x) < w && py < y + 6 && py > y + p.box.top * 0.6 * s.cam.z;
    });
  }
  let press = null;
  const local = (e) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (s.mode !== 'tree' || e.button === 2) return;
    const [x, y] = local(e);
    press = { x, y, cam: { ...(flight?.to ?? s.cam) }, moved: false };
    canvas.setPointerCapture(e.pointerId);
    canvas.focus({ preventScroll: true });
  });
  canvas.addEventListener('pointermove', (e) => {
    if (s.mode !== 'tree') return;
    const [x, y] = local(e);
    if (press) {
      if (!press.moved && Math.hypot(x - press.x, y - press.y) < 4) return;
      press.moved = true;
      canvas.style.cursor = 'grabbing';
      flight = null;
      s.fitted = null;
      setHover(null);
      s.cam = { z: press.cam.z, x: press.cam.x + x - press.x, y: press.cam.y + y - press.y };
      return invalidate();
    }
    setHover(leafAt(x, y));
  });
  canvas.addEventListener('pointerup', (e) => {
    canvas.style.cursor = '';
    if (!press) return;
    const { moved } = press;
    press = null;
    if (moved) return;
    const [x, y] = local(e);
    const hit = leafAt(x, y);
    on.pick?.(hit?.leaf ?? null, hit?.plant ?? plantAt(x, y) ?? null);
  });
  canvas.addEventListener('dblclick', (e) => {
    const plant = plantAt(...local(e));
    on.zoom?.(plant ?? null);
  });
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const [x, y] = local(e);
    const hit = leafAt(x, y);
    on.menu?.(e, hit?.leaf ?? null, hit?.plant ?? plantAt(x, y) ?? null);
  });
  canvas.addEventListener('pointerleave', () => !press && setHover(null));
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (s.mode !== 'tree') return;
      e.preventDefault();
      setHover(null);
      zoomAt(Math.exp(-clamp(e.deltaY, -120, 120) * 0.0016), ...local(e));
    },
    { passive: false },
  );
  function setHover(hit) {
    if (hit?.leaf === s.hover?.leaf) return;
    s.hover = hit && { ...hit, week: hit.leaf.week };
    on.hover?.(hit);
    invalidate();
  }

  new ResizeObserver(() => {
    dpr = devicePixelRatio;
    [width, height] = [canvas.clientWidth, canvas.clientHeight];
    [canvas.width, canvas.height] = [Math.round(width * dpr), Math.round(height * dpr)];
    refit(true);
    draw(performance.now());
  }).observe(canvas);

  return {
    state: s,
    invalidate,
    refit,
    zoomAt,
    toScreen,
    /** 标签不钻到面板底下：half 是标签宽度的一半 */
    within: (x, half) =>
      clamp(x, s.insets.left + half, Math.max(s.insets.left + half, width - s.insets.right - half)),
    center: () => [
      s.insets.left + (width - s.insets.left - s.insets.right) / 2,
      s.insets.top + (height - s.insets.top - s.insets.bottom) / 2,
    ],
    setPlants(plants) {
      const first = !s.plants.length;
      s.plants = arrange(plants); // 大的在后面，先画
      s.hover = null;
      refit(first);
    },
    set(patch) {
      Object.assign(s, patch);
      invalidate();
    },
    /** 对准全部（'all'）或某一株 */
    fit(what) {
      s.fitted = what;
      refit();
    },
    setMode(mode, spots) {
      if (mode !== s.mode) {
        setHover(null);
        if (!quiet.matches) {
          from = { mode: s.mode, spots: s.spots };
          started = performance.now();
        }
        s.mode = mode;
      }
      s.spots = spots;
      canvas.style.pointerEvents = mode === 'tree' ? '' : 'none';
      invalidate();
    },
    setInsets(insets) {
      const same = Object.keys(insets).every((k) => insets[k] === s.insets[k]);
      s.insets = insets;
      if (!same) refit();
    },
  };
}
