// 画点：整扇窗口只有一张画布，所有的点都归它管。
// 各页只交出「哪些点该在哪里」，点按自己的 key 从原来的位置走过去，所以换页、翻日子都是同一批点在重新排队。

/** 亮度层级。橙红只给正在进行的那一刻 */
export const C = {
  hot: [255, 82, 32],
  white: [255, 255, 255],
  lit: [184, 184, 189], // 学过的
  old: [112, 112, 118], // 已经做完的阶段里学过的
  need: [58, 58, 62], // 还要学的
  next: [74, 74, 79], // 还要学的，选中的那个计划
  add: [148, 148, 154], // 调入的
  speck: [46, 46, 50], // 空着的一刻钟
  hole: [82, 82, 88], // 该学没学的
};

const still = matchMedia('(prefers-reduced-motion: reduce)');
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const mix = (a, b, t) => a + (b - a) * t;

/** 点的直径：跟着间距走，取整，保证同一片点一模一样 */
export const sizeOf = (pitch, ratio = 0.72) => Math.max(2, Math.round(pitch * ratio));

export class DotLayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.live = new Map(); // key → { now, from, to, start, time }
    this.list = [];
    this.frame = 0;
    this.resize();
  }

  resize() {
    this.dpr = devicePixelRatio || 1;
    this.canvas.width = Math.round(innerWidth * this.dpr);
    this.canvas.height = Math.round(innerHeight * this.dpr);
    this.paint();
  }

  /** 点的中心对齐物理像素：直径是单数落在半格，双数落在整格 */
  snap(value, d) {
    const px = value * this.dpr;
    return (Math.round(d * this.dpr) % 2 ? Math.floor(px) + 0.5 : Math.round(px)) / this.dpr;
  }

  /**
   * 每个点：{ k 身份, x, y 中心, d 直径, c 颜色, f 填了多少（0–1，不写就是实心）, b 没填部分的颜色, ring 空心, m 悬停时说什么 }
   * time：走多久，0 是立刻到位；spread：从左到右错开多少毫秒
   */
  set(dots, { time = 180, spread = 0 } = {}) {
    const t = performance.now();
    const quick = still.matches || document.hidden || !time;
    const seen = new Set();
    this.list = dots;
    for (const dot of dots) {
      seen.add(dot.k);
      const to = {
        x: this.snap(dot.x, dot.d),
        y: this.snap(dot.y, dot.d),
        d: dot.d,
        c: dot.c,
        f: dot.f ?? 1,
        b: dot.b ?? null,
        ring: !!dot.ring,
      };
      const old = this.live.get(dot.k);
      if (!old) {
        const from = { ...to, d: 0 };
        this.live.set(
          dot.k,
          quick
            ? { now: to, to }
            : { now: from, from, to, start: t + (dot.x / innerWidth) * spread, time },
        );
        continue;
      }
      const a = old.to;
      const same =
        a.x === to.x && a.y === to.y && a.d === to.d && a.c === to.c && a.b === to.b && !old.gone;
      if (same && a.ring === to.ring) {
        // 只是多填了一点：不用动画
        old.to = to;
        if (!old.start) old.now = to;
      } else if (quick) this.live.set(dot.k, { now: to, to });
      else {
        const start = t + (dot.x / innerWidth) * spread;
        this.live.set(dot.k, { now: old.now, from: old.now, to, start, time });
      }
    }
    for (const [k, it] of this.live) {
      if (seen.has(k) || it.gone) continue;
      if (quick) this.live.delete(k);
      else
        Object.assign(it, {
          from: it.now,
          to: { ...it.now, d: 0 },
          start: t,
          time: time * 0.6,
          gone: true,
        });
    }
    this.play();
  }

  play() {
    cancelAnimationFrame(this.frame);
    const step = (t) => {
      let moving = false;
      for (const [k, it] of this.live) {
        if (!it.start) continue;
        const p = Math.min(1, Math.max(0, (t - it.start) / it.time));
        if (p >= 1) {
          if (it.gone) this.live.delete(k);
          else {
            it.now = it.to;
            it.start = 0;
          }
          continue;
        }
        moving = true;
        const [e, a, b] = [ease(p), it.from, it.to];
        it.now = {
          x: mix(a.x, b.x, e),
          y: mix(a.y, b.y, e),
          d: mix(a.d, b.d, e),
          c: a.c === b.c ? b.c : a.c.map((v, i) => Math.round(mix(v, b.c[i], e))),
          f: mix(a.f, b.f, e),
          b: b.b,
          ring: b.ring,
        };
      }
      this.paint();
      if (moving) this.frame = requestAnimationFrame(step);
    };
    step(performance.now());
  }

  paint() {
    const { ctx, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    // 同色的点合成一笔画
    const groups = new Map();
    const push = (color, x, y, r) => {
      if (r <= 0) return;
      const name = color.join();
      if (!groups.has(name)) groups.set(name, new Path2D());
      const path = groups.get(name);
      path.moveTo(x + r, y);
      path.arc(x, y, r, 0, 7);
    };
    const rings = new Map();
    for (const { now } of this.live.values()) {
      const r = now.d / 2;
      if (now.ring) {
        const name = now.c.join();
        if (!rings.has(name)) rings.set(name, new Path2D());
        const line = Math.max(1, now.d / 9);
        rings.get(name).moveTo(now.x + r - line / 2, now.y);
        rings.get(name).arc(now.x, now.y, Math.max(0, r - line / 2), 0, 7);
        continue;
      }
      if (now.f < 1 && now.b) push(now.b, now.x, now.y, r);
    }
    for (const { now } of this.live.values())
      if (!now.ring) push(now.c, now.x, now.y, (now.d / 2) * Math.sqrt(Math.max(0, now.f)));
    for (const [color, path] of groups) {
      ctx.fillStyle = `rgb(${color})`;
      ctx.fill(path);
    }
    ctx.lineWidth = 1;
    for (const [color, path] of rings) {
      ctx.strokeStyle = `rgb(${color})`;
      ctx.stroke(path);
    }
  }

  /** 离这个位置最近、有话可说的点 */
  hit(x, y) {
    let best = null;
    let near = Infinity;
    for (const dot of this.list) {
      if (!dot.m) continue;
      const far = Math.hypot(dot.x - x, dot.y - y);
      if (far < near && far <= (dot.reach ?? Math.max(7, dot.d * 0.8))) [best, near] = [dot, far];
    }
    return best;
  }
}
