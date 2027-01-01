// 大读数：时、分、秒分别上下拖（也能滚轮、方向键），数字一块一块地滚；松手接着走一小段。
import { useEffect, useRef } from 'react';
import { fmt, store } from '../store.js';
import { BIG } from './glyphs.js';
import { sheet } from './paint.js';
import { snap, tipAt, ui, useData, useTick } from './ui.jsx';

const INK = 0xff1a1514;
const ROLL = BIG.height + 2; // 一格数字高几块
const RADIX = [10, 6, 10, 6, 10, 10];
const UNITS = [1, 1, 60, 60, 3600, 3600];

/** 现在该显示什么：{ value 秒, sign 显示变大时已学是多 1 还是少 1, plus 超出目标 } */
export function reading(t) {
  const rest = t.target * 60 - t.studied;
  if (!t.target || ui.shown === 'done') return { value: t.studied, sign: 1, plus: false };
  return rest > 0 ? { value: rest, sign: -1, plus: false } : { value: -rest, sign: 1, plus: true };
}
export const readingText = (t) => {
  const { value, plus } = reading(t);
  return (plus ? '+' : '') + fmt.clock(value);
};

/** 画数字；active 是正在滚的那一栏，shift 是滚过去多少（0–1） */
function draw(canvas, value, plus, active = 0, shift = 0) {
  const digits = [];
  for (let i = 0, rest = Math.floor(value); i < 6; i++) {
    digits.push(rest % RADIX[i]);
    rest = Math.floor(rest / RADIX[i]);
  }
  const count = digits[5] ? 6 : digits[4] ? 5 : 4;
  const slots = []; // 从左到右：数字栏的编号，或 ':' '+'
  if (plus) slots.push('+');
  for (let i = count - 1; i >= 0; i--) {
    slots.push(i);
    if (i && i % 2 === 0) slots.push(':');
  }
  const width = (s) => (s === ':' ? 2 : s === '+' ? 6 : 7) + 1;
  const out = sheet(
    canvas,
    slots.reduce((sum, s) => sum + width(s), -1),
    BIG.height,
  );
  const put = (name, x, y) =>
    BIG.glyphs[name].forEach((row, j) => {
      if (y + j < 0 || y + j >= out.h) return;
      for (let i = 0; i < row.length; i++)
        if (row[i] === '#') out.px[(y + j) * out.w + x + i] = INK;
    });
  const roll = [];
  for (let i = active, carry = shift; i < 6; i++) {
    roll[i] = Math.round(carry * ROLL);
    if (digits[i] !== RADIX[i] - 1) carry = 0;
  }
  let x = 0;
  const map = [];
  for (const s of slots) {
    if (typeof s === 'number') {
      put(digits[s], x, -(roll[s] ?? 0));
      if (roll[s]) put((digits[s] + 1) % RADIX[s], x, ROLL - roll[s]);
    } else put(s, x, 0);
    for (let i = 0; i < width(s); i++) map.push(typeof s === 'number' ? s - (s % 2) : null);
    x += width(s);
  }
  out.show();
  canvas.style.width = `${out.w * snap(8)}px`;
  canvas.style.height = `${out.h * snap(8)}px`;
  canvas.map = map;
}

/** onShift(秒)：拖动中已学多了几秒，停下时给 0 */
export function Reading({ onShift }) {
  useData();
  const canvas = useRef(null);
  const hold = useRef(null); // 正在拖或滑行：{ base, studied, field, n, speed … }
  const paint = () => {
    const now = reading(store.timer());
    const h = hold.current;
    if (!h) return draw(canvas.current, now.value, now.plus);
    const unit = UNITS[h.field];
    const at = Math.floor(h.base / unit) + h.n;
    const whole = Math.floor(at + 1e-6);
    // 比拖的这一栏小的栏不动
    draw(
      canvas.current,
      whole * unit + Math.floor(h.base % unit),
      h.plus,
      h.field,
      Math.max(0, at - whole),
    );
  };
  useEffect(paint);
  useTick(() => hold.current || paint());

  const limit = (h) => {
    // 今天合计不低于 0、不超过今天已经过去的时长
    const unit = UNITS[h.field];
    const most = store.now().minute * 60 - h.studied;
    const [lo, hi] = h.sign > 0 ? [-h.studied, most] : [-most, h.studied];
    const least = Math.max(Math.ceil(lo / unit), -Math.floor(h.base / unit));
    h.n = Math.max(least, Math.min(Math.floor(hi / unit), h.n));
  };
  const grab = (field) => {
    const t = store.timer();
    const { value, sign, plus } = reading(t);
    return { field, base: value, sign, plus, studied: t.studied, planId: t.planId, n: 0, speed: 0 };
  };
  const commit = () => {
    const h = hold.current;
    hold.current = null;
    onShift(0);
    const moved = Math.round(h.n) * UNITS[h.field] * h.sign;
    // 按住时不计时：从按下那一刻的时长算起
    if (moved) store.correct(h.planId, h.studied + moved - store.timer().studied);
    else paint();
  };
  const moved = () => {
    const h = hold.current;
    limit(h);
    onShift(h.n * UNITS[h.field] * h.sign);
    paint();
  };

  const down = (e) => {
    if (e.button) return;
    const box = e.currentTarget.getBoundingClientRect();
    const field = canvas.current.map[Math.floor((e.clientX - box.left) / snap(8))];
    if (field == null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    tipAt(null);
    hold.current = { ...grab(field), y: e.clientY, at: e.timeStamp };
  };
  const drag = (e) => {
    const h = hold.current;
    if (!h || h.y === undefined || e.clientY === h.y) return;
    const px = h.y - e.clientY;
    const ms = Math.max(4, e.timeStamp - h.at);
    // 慢拖一格 26px，越快一格越短
    const step = (px / 26) * (1 + Math.min(7, (Math.abs(px) / ms) * 1.6));
    h.speed = h.speed * 0.6 + (step / ms) * 0.4;
    h.n += step;
    Object.assign(h, { y: e.clientY, at: e.timeStamp });
    moved();
  };
  const up = (e) => {
    const h = hold.current;
    if (!h || h.y === undefined) return;
    h.y = undefined;
    if (e.timeStamp - h.at > 80) h.speed = 0;
    // 滑行：速度衰减，落到前进方向的下一整格
    const far = h.n + h.speed * 260;
    const goal = h.speed > 0 ? Math.ceil(far) : h.speed < 0 ? Math.floor(far) : Math.round(far);
    const [from, start] = [h.n, performance.now()];
    const length = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 420;
    const glide = (now) => {
      if (hold.current !== h) return;
      const t = length ? Math.min(1, Math.max(0, now - start) / length) : 1;
      h.n = from + (goal - from) * (1 - (1 - t) ** 3);
      if (t === 1) {
        limit(h);
        return commit();
      }
      moved();
      requestAnimationFrame(glide);
    };
    requestAnimationFrame(glide);
  };
  const nudge = (field, n) => {
    if (hold.current) return;
    hold.current = { ...grab(field), n };
    limit(hold.current);
    hold.current.n = Math.trunc(hold.current.n);
    commit();
  };

  const t = store.timer();
  return (
    <canvas
      ref={canvas}
      className="reading"
      tabIndex={0}
      role="spinbutton"
      aria-label={reading(t).plus ? '额外学习' : ui.shown === 'left' && t.target ? '剩余' : '已学'}
      aria-valuetext={fmt.clock(reading(t).value)}
      data-tip="上下拖动，调整今天学了多久"
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      onWheel={(e) =>
        nudge(
          canvas.current.map[Math.floor(e.nativeEvent.offsetX / snap(8))] ?? 2,
          e.deltaY < 0 ? 1 : -1,
        )
      }
      onKeyDown={(e) => {
        const n = { ArrowUp: 1, ArrowDown: -1 }[e.key];
        if (!n) return;
        e.preventDefault();
        e.stopPropagation();
        nudge(2, n);
      }}
    />
  );
}
