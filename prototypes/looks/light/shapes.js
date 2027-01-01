// 桌上的东西怎么搭：切块数字、台阶、日晷。都只用方块，边缘才利落。

// ---------- 切块数字：一整块料上切出细缝 ----------
// T M B 是三道横，a b 是左边上下两段，c d 是右边上下两段
const GLYPHS = {
  0: 'TBabcd',
  1: 'fcd',
  2: 'TMBcb',
  3: 'TMBcd',
  4: 'Macd',
  5: 'TMBad',
  6: 'TMBabd',
  7: 'Tcd',
  8: 'TMBabcd',
  9: 'TMBacd',
};
const measure = (height) => {
  const stem = Math.round(height * 0.2);
  const slot = Math.max(2, Math.round(height * 0.1));
  const bar = Math.round(height * 0.19);
  return { stem, slot, bar, wide: stem * 2 + slot, gap: Math.max(3, Math.round(height * 0.08)) };
};
const widthOf = (ch, m) =>
  ch === ':' ? Math.round(m.slot * 1.6) : ch === '1' ? m.stem + m.slot + 2 : m.wide;

export const numberWidth = (text, height) => {
  const m = measure(height);
  return [...text].reduce((sum, ch) => sum + widthOf(ch, m) + m.gap, -m.gap);
};

export function drawNumber(pen, text, z, color) {
  const h = pen.h;
  const m = measure(h);
  const { stem, slot, bar, wide, gap } = m;
  const mid = Math.round((h - bar) / 2);
  const right = stem + slot;
  let x = 0;
  const put = (a, b, w, d) => pen.box(x + a, b, w, d, z, color);
  for (const ch of text) {
    if (ch === ':') {
      const dot = Math.round(slot * 1.6);
      put(0, mid - Math.round(dot * 0.9), dot, dot);
      put(0, h - bar - Math.round(dot * 0.4), dot, dot);
    } else if (ch === '+') {
      put(0, mid, wide, bar);
      put(Math.round((wide - stem) / 2), mid - stem, stem, stem * 2 + bar);
    } else if (ch === '1') {
      put(0, 0, slot + 2, bar);
      put(slot + 2, 0, stem, h);
    } else {
      for (const part of GLYPHS[ch]) {
        if (part === 'T') put(0, 0, wide, bar);
        if (part === 'M') put(0, mid, wide, bar);
        if (part === 'B') put(0, h - bar, wide, bar);
        if (part === 'a') put(0, 0, stem, mid + bar);
        if (part === 'b') put(0, mid, stem, h - mid);
        if (part === 'c') put(right, 0, stem, mid + bar);
        if (part === 'd') put(right, mid, stem, h - mid);
      }
    }
    x += widthOf(ch, m) + gap;
  }
}

// ---------- 台阶：学一段高一级，没学的是坑 ----------
/** 一段台阶分几级；每级 { from, to, high }，单位分钟 */
export function stepsOf(target, studied, size) {
  const list = [];
  const end = Math.max(target, studied);
  for (let from = 0; from < end - 0.01;) {
    let to = Math.min(end, (Math.floor(from / size + 0.001) + 1) * size);
    if (from < target - 0.01) to = Math.min(to, target); // 目标那条线总是一级的边
    list.push({ from, to, n: list.length + 1 });
    from = to;
  }
  return list;
}

/**
 * x y 是左后角在桌面上的位置，deep 是前后厚度，px 是一分钟多宽，rise 是一级多高。
 * live 是正在计时：最后一级再抬高 lift。
 */
export function drawSteps(pen, { x, y, deep, px, rise, size, target, studied, live, lift, paint }) {
  for (const { from, to, n } of stepsOf(target, studied, size)) {
    const done = Math.min(to, studied);
    const last = studied > from && studied <= to;
    const left = Math.round(x + from * px);
    const edge = Math.round(x + to * px);
    const cut = Math.round(x + Math.max(from, done) * px);
    if (done > from) {
      pen.box(
        left,
        y,
        Math.max(2, cut - left),
        deep,
        n * rise + (last && live ? lift : 0),
        paint(from, last && live),
      );
    }
    if (edge - cut > 3) pen.box(cut + 2, y + 1, edge - cut - 4, deep - 2, -5);
  }
}

// ---------- 日晷：方盘，一圈二十四小时，针的影子指着现在 ----------
/** 某个时刻在方盘边上的位置：半边长是 1 的方框和影子方向的交点 */
export function onDial(minute) {
  const turn = ((minute / 60 - 12) * Math.PI) / 12;
  const [x, y] = [-Math.sin(turn), Math.cos(turn)];
  const reach = Math.max(Math.abs(x), Math.abs(y));
  return [x / reach, y / reach];
}

/** 一段时间在盘边上占的那条带子，r1 r2 是里外两圈的半边长 */
export function drawArc(pen, cx, cy, r1, r2, from, to, z, color) {
  // 拐角处要断开，不然会切掉一个角
  const cuts = [from, ...[180, 540, 900, 1260].filter((m) => m > from && m < to), to];
  for (let i = 1; i < cuts.length; i++) {
    const [a, b] = [onDial(cuts[i - 1]), onDial(cuts[i])];
    pen.poly(
      [
        [cx + a[0] * r1, cy + a[1] * r1],
        [cx + a[0] * r2, cy + a[1] * r2],
        [cx + b[0] * r2, cy + b[1] * r2],
        [cx + b[0] * r1, cy + b[1] * r1],
      ],
      z,
      color,
    );
  }
}
