// 把植物画到画布上。只有线：粗细随笔势变化，前面的先把后面的擦掉再画，所以叠着也不乱。
import { TODAY } from '../store.js';
import { clamp, mix, radius, seeded } from './geometry.js';

/** 一笔：两头细中间粗，粗细带一点手的起伏 */
function stroke(ctx, pts, width, { head = 0.55, tail = 0.35, seed = 1, gaps = 0 } = {}) {
  const n = pts.length - 1;
  if (n < 1) return;
  const wave = (i) => 1 + 0.22 * Math.sin(i * 0.31 + seed) + 0.14 * Math.sin(i * 0.83 + seed * 2.3);
  const side = (i, s) => {
    const [a, b] = [pts[Math.max(0, i - 1)], pts[Math.min(n, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const t = i / n;
    const ends = t < 0.15 ? mix(head, 1, t / 0.15) : t > 0.6 ? mix(1, tail, (t - 0.6) / 0.4) : 1;
    const w = (width / 2) * ends * wave(i) * s;
    return [pts[i][0] - ((b[1] - a[1]) / l) * w, pts[i][1] + ((b[0] - a[0]) / l) * w];
  };
  // gaps > 0 时断开几处，像树皮上断续的纹
  const runs = [];
  let run = [];
  for (let i = 0; i <= n; i++) {
    if (gaps && Math.sin(i * 0.47 + seed * 5.1) + Math.sin(i * 0.19 + seed * 1.7) > 2 - gaps * 2) {
      if (run.length > 2) runs.push(run);
      run = [];
    } else run.push(i);
  }
  if (run.length > 1) runs.push(run);
  ctx.beginPath();
  for (const list of runs) {
    list.forEach((i, k) => (k ? ctx.lineTo(...side(i, 1)) : ctx.moveTo(...side(i, 1))));
    for (const i of [...list].reverse()) ctx.lineTo(...side(i, -1));
    ctx.closePath();
  }
  ctx.fill();
}

const outlinePath = (ctx, pts) => {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
};

// ---------- 四种叶。都画在自己的坐标里：根在原点，朝上长；r 是大小 ----------
/** 每 10 分钟一笔：松针一根，别的叶一条叶脉 */
export const STEP = 10;
const SHAPES = {
  needles: {
    outline(ctx, r) {
      ctx.moveTo(0, r * 0.12);
      ctx.arc(0, 0, r * 0.98, -Math.PI / 2 - 1.25, -Math.PI / 2 + 1.25);
      ctx.closePath();
    },
    lines(ctx, r, minutes, seed, w) {
      const rand = seeded(seed);
      const n = Math.max(2, Math.ceil(minutes / STEP));
      const part = minutes / STEP - Math.floor(minutes / STEP) || 1;
      // 从中间往两边长，最后一根按进度长到一半
      const order = Array.from({ length: n }, (_, i) => i).sort(
        (a, b) => Math.abs(a - (n - 1) / 2) - Math.abs(b - (n - 1) / 2),
      );
      ctx.beginPath();
      order.forEach((i, k) => {
        const a = (n > 1 ? i / (n - 1) - 0.5 : 0) * 2.42 + (rand() - 0.5) * 0.07;
        const l =
          r *
          mix(0.93, 1.04, rand()) *
          (k === n - 1 ? mix(0.35, 1, part) : 1) *
          (1 - Math.abs(a) * 0.05);
        const bend = a * 0.16;
        const tip = [Math.sin(a + bend) * l, -Math.cos(a + bend) * l];
        const mid = [Math.sin(a - bend) * l * 0.55, -Math.cos(a - bend) * l * 0.55];
        const [nx, ny] = [Math.cos(a) * w * 0.62, Math.sin(a) * w * 0.62];
        const start = r * mix(0.14, 0.3, rand());
        const foot = [Math.sin(a) * start, -Math.cos(a) * start];
        ctx.moveTo(foot[0] - nx * 0.6, foot[1] - ny * 0.6);
        ctx.quadraticCurveTo(mid[0] - nx, mid[1] - ny, tip[0], tip[1]);
        ctx.quadraticCurveTo(mid[0] + nx, mid[1] + ny, foot[0] + nx * 0.6, foot[1] + ny * 0.6);
      });
      ctx.fill();
    },
  },
  lance: {
    outline(ctx, r) {
      const [l, b] = [r * 1.95, r * 0.37];
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-b * 1.1, -l * 0.25, -b * 0.7, -l * 0.7, b * 0.25, -l);
      ctx.bezierCurveTo(b * 0.95, -l * 0.62, b * 0.9, -l * 0.22, 0, 0);
    },
    lines(ctx, r, minutes, seed, w) {
      const l = r * 1.95;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 0);
      ctx.quadraticCurveTo(-r * 0.06, -l * 0.5, r * 0.09, -l * 0.86);
      ctx.quadraticCurveTo(r * 0.0, -l * 0.5, w * 0.5, 0);
      ctx.fill();
    },
  },
  heart: {
    outline(ctx, r) {
      const [l, b] = [r * 1.42, r * 0.92];
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-b * 0.35, -l * 0.3, -b * 1.35, -l * 0.62, -b * 0.72, -l * 0.98);
      ctx.bezierCurveTo(-b * 0.4, -l * 1.12, -b * 0.12, -l * 1.02, 0, -l * 0.84);
      ctx.bezierCurveTo(b * 0.12, -l * 1.02, b * 0.4, -l * 1.12, b * 0.72, -l * 0.98);
      ctx.bezierCurveTo(b * 1.35, -l * 0.62, b * 0.35, -l * 0.3, 0, 0);
    },
    lines(ctx, r, minutes, seed, w) {
      const l = r * 1.42;
      ctx.beginPath();
      ctx.moveTo(-w * 0.5, 0);
      ctx.lineTo(0, -l * 0.8);
      ctx.lineTo(w * 0.5, 0);
      const n = Math.min(4, Math.floor(minutes / STEP / 2) + 1);
      for (let i = 1; i <= n; i++)
        for (const s of [-1, 1]) {
          const y = -l * (0.16 + i * 0.13);
          ctx.moveTo(0, y);
          ctx.quadraticCurveTo(s * r * 0.22, y - l * 0.08, s * r * 0.44, y - l * 0.2);
          ctx.quadraticCurveTo(s * r * 0.2, y - l * 0.07, 0, y - w * 0.8);
        }
      ctx.fill();
    },
  },
  round: {
    outline(ctx, r) {
      const [l, b] = [r * 1.5, r * 0.92];
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-b * 0.9, -l * 0.04, -b * 1.15, -l * 0.86, 0, -l);
      ctx.bezierCurveTo(b * 1.15, -l * 0.86, b * 0.9, -l * 0.04, 0, 0);
    },
    lines(ctx, r, minutes, seed, w) {
      const l = r * 1.5;
      ctx.beginPath();
      ctx.moveTo(-w * 0.6, 0);
      ctx.quadraticCurveTo(r * 0.05, -l * 0.5, 0, -l * 0.9);
      ctx.quadraticCurveTo(r * 0.09, -l * 0.5, w * 0.6, 0);
      const n = Math.min(4, Math.floor(minutes / STEP / 2));
      for (let i = 1; i <= n; i++)
        for (const s of [-1, 1]) {
          const y = -l * (0.1 + i * 0.14);
          ctx.moveTo(0, y);
          ctx.quadraticCurveTo(s * r * 0.3, y - l * 0.05, s * r * 0.55, y - l * 0.2);
          ctx.quadraticCurveTo(s * r * 0.28, y - l * 0.03, 0, y - w * 0.7);
        }
      ctx.fill();
    },
  },
};

const erase = (ctx, fill) => {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  fill();
  ctx.restore();
};

/**
 * 画一簇叶。at：{ x, y, angle, scale }；px：屏幕一个像素在这里有多长。
 * look：{ ink 线色, tint 叶色, body 叶面的浓淡, weight 线的粗细倍数, target 画不画今天目标的虚影 }
 */
export function drawLeaf(ctx, shapeName, leaf, at, look, px = 1) {
  const shape = SHAPES[shapeName];
  const { minutes, target, kind, seed } = leaf;
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(at.angle);
  ctx.scale((at.scale ?? 1) * (at.squash ?? 1), at.scale ?? 1);
  const one = px / (at.scale ?? 1);
  const w = Math.max(0.85 * one, 1.05) * (look.weight ?? 1);
  if (kind === 'knot' || kind === 'bud') {
    // 节：一个小疤；芽苞：一个还没开的小尖
    ctx.beginPath();
    if (kind === 'knot') ctx.ellipse(0, -1, 2.6, 1.9, 0, 0, Math.PI * 2);
    else {
      ctx.moveTo(0, 1);
      ctx.quadraticCurveTo(-3.6, -4, 0, -9.5);
      ctx.quadraticCurveTo(3.6, -4, 0, 1);
    }
    erase(ctx, () => ctx.fill());
    ctx.strokeStyle = look.ink;
    ctx.lineWidth = w * (kind === 'knot' ? 1 : 0.8);
    ctx.stroke();
    ctx.restore();
    return;
  }
  const r = radius(minutes);
  if (look.target && target) {
    // 今天目标有多大：一圈虚线
    ctx.beginPath();
    shape.outline(ctx, radius(target));
    ctx.strokeStyle = look.ink;
    ctx.globalAlpha *= 0.75;
    ctx.lineWidth = w * 0.9;
    ctx.setLineDash([2.5 * one, 3 * one]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha /= 0.75;
  }
  if (r) {
    ctx.beginPath();
    shape.outline(ctx, r);
    erase(ctx, () => ctx.fill());
    if (look.body) {
      ctx.save();
      ctx.globalAlpha *= look.body;
      ctx.fillStyle = look.tint;
      ctx.fill();
      ctx.restore();
    }
    if (shapeName !== 'needles') {
      ctx.strokeStyle = look.tint;
      ctx.lineWidth = w * 1.05;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    ctx.fillStyle = look.tint;
    shape.lines(ctx, r, minutes, seed, w * (shapeName === 'needles' ? 1 : 0.85));
  }
  ctx.restore();
}

/** 一束线（一周）先把底下擦干净 */
function clearBand(ctx, pts, width) {
  erase(ctx, () => {
    outlinePath(ctx, pts);
    ctx.lineWidth = width;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#000';
    ctx.stroke();
  });
}

/**
 * 画一整株（枝干 + 叶）。look：{ ink, tint, accent, until 画到哪一天, hot 突出的一周, only 只画某根大枝, alive 正在计时,
 * leaves 为假时只画枝干, live 换掉正在变的那片叶, rest 画不画还没学到的虚线 }
 * ctx 已经按这一株的位置和大小变换好；px 是屏幕一个像素的长度。
 */
export function drawPlant(ctx, plant, look, px) {
  const { trunkWidth, size, habit } = plant;
  const limbs = look.only ? [look.only] : plant.limbs;
  const weeks = look.only ? look.only.weeks : plant.weeks;
  const until = look.until ?? TODAY;
  const thin = Math.max(px * 0.8, 1.05);
  const shown = (w) => w.days[0].date <= until || (w.days[0].date > TODAY && until === TODAY);
  const paint = (alpha, fn) => {
    ctx.save();
    ctx.globalAlpha *= alpha;
    fn();
    ctx.restore();
  };

  // 地面：主干脚下一条断开的线，外侧的根顺着它散开
  ctx.fillStyle = look.ink;
  if (!look.only) paint(0.7, () => ground(ctx, plant, thin));

  // 还没学到的部分
  for (const limb of limbs)
    if (limb.rest && look.rest !== false)
      paint(0.62, () => {
        outlinePath(ctx, limb.rest);
        ctx.strokeStyle = look.ink;
        ctx.lineWidth = Math.max(px, 1.2);
        ctx.lineCap = 'round';
        ctx.setLineDash([0.1, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      });

  const leavesOf = (list) => {
    if (look.leaves === false) return;
    const all = list
      .flatMap((w) => w.leaves)
      .sort((a, b) => a.week.pad.y - b.week.pad.y || a.week.u - b.week.u || a.z - b.z);
    for (const leaf of all) leafOn(leaf);
  };
  const leafOn = (leaf) => {
    const late = leaf.date > until && !(leaf.kind === 'bud' && until === TODAY);
    const now = leaf.date === until;
    paint(late ? 0.16 : leaf.z < 1 && leaf.kind === 'leaf' && !now ? 0.72 : 1, () => {
      if (leaf.stem) {
        ctx.fillStyle = look.ink;
        stroke(ctx, leaf.stem, thin * 1.1, { seed: leaf.seed % 7 });
      }
      drawLeaf(
        ctx,
        habit.leaf,
        look.live?.(leaf) ?? leaf,
        leaf,
        {
          ink: now ? look.accent : look.ink,
          tint: now ? look.accent : look.tint,
          body: now ? (look.alive || until !== TODAY ? 0.4 : 0.14) : look.body,
          weight: now ? 1.25 : 1,
          target: leaf.date === TODAY && until === TODAY,
        },
        px,
      );
    });
  };
  const strands = (list, part, widthOf, gaps) => {
    for (const w of list) if (shown(w)) clearBand(ctx, w[part], w.width + 1);
    for (const w of list)
      paint(shown(w) ? 1 : 0.16, () => {
        ctx.fillStyle = w === look.hot ? look.accent : look.ink;
        stroke(ctx, w[part], w === look.hot ? thin * 2.2 : widthOf(w), {
          seed: w.u + w.side,
          gaps: w === look.hot ? 0 : gaps(w),
          head: 0.9,
          tail: part === 'twigPart' ? 0.55 : 0.9,
        });
      });
  };

  leavesOf(weeks.filter((w) => !w.front));
  const edge = (w) => clamp(Math.abs(w.limb.offset + w.shift) / (trunkWidth / 2 || 1), 0, 1);
  const side = (w) => clamp(Math.abs(w.shift) / (w.limb.width / 2 || 1), 0, 1);
  if (!look.only)
    strands(
      weeks,
      'trunkPart',
      (w) => thin * mix(0.75, 1.9, edge(w) ** 3),
      (w) => (1 - edge(w)) * 0.55 * Math.min(1, size),
    );
  for (const limb of limbs) {
    strands(
      limb.weeks,
      'limbPart',
      (w) => thin * mix(0.75, 1.6, side(w) ** 2),
      (w) => (1 - side(w)) * 0.35,
    );
    strands(
      limb.weeks,
      'twigPart',
      () => thin * 1.25,
      () => 0,
    );
  }
  leavesOf(weeks.filter((w) => w.front));
}

function ground(ctx, plant, thin) {
  const { trunkWidth: w, size } = plant;
  const reach = Math.max(26, w * 1.9 + 60 * size);
  const wave = (x) => Math.sin(x * 0.045) * 1.1;
  for (const s of [-1, 1]) {
    const line = [];
    for (let x = w * 0.9; x < reach * (s > 0 ? 1.5 : 1.1); x += 5)
      line.push([x * s, 1.5 + wave(x * s)]);
    if (line.length > 2) stroke(ctx, line, thin * 1.1, { head: 1, tail: 0.1, seed: s, gaps: 0.18 });
  }
}
