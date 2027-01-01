// 计时读数：时、分、秒三组，各自能上下拖。慢拖一格一格，快拖跨得大，松手后顺势滚一段再接着走
import { fmt } from '../store.js';
import { tween } from './motion.js';
import { clamp } from './paint.js';

const UNITS = [3600, 60, 1];
const wrap = (v, n) => ((v % n) + n) % n;

export class Readout {
  /**
   * read() 返回 { seconds, up, sign }：up 是往上拖时已学该加（1）还是减（-1）。
   * onChange(seconds) 把改动记下来；held(seconds | null) 告诉外面正在改多少。
   */
  constructor(root, { read, onChange, held }) {
    Object.assign(this, { root, read, onChange, held });
    root.innerHTML = `<span class="sign"></span>${['时', '分', '秒']
      .map(
        (name, i) =>
          `${i ? '<span class="colon">:</span>' : ''}<span class="group" tabindex="0" role="spinbutton" aria-label="${name}">${'<span class="digit"><i><b></b><b></b></i></span>'.repeat(2)}</span>`,
      )
      .join('')}`;
    this.sign = root.querySelector('.sign');
    this.groups = [...root.querySelectorAll('.group')];
    this.groups.forEach((el, i) => this.listen(el, i));
    this.update(true);
  }

  /** 每秒叫一次：跟上计时器。正在拖就不动 */
  update(jump) {
    if (this.drag) return;
    const { seconds, sign } = this.read();
    this.sign.textContent = sign ?? '';
    const next = Math.floor(seconds);
    const last = this.shown;
    this.shown = next;
    if (jump || last === undefined || last === next) return this.paint(next);
    // 平时走一秒：只滚变了的那几位
    const digits = fmt.clockFull(next).replaceAll(':', '');
    const old = fmt.clockFull(last).replaceAll(':', '');
    const from = next > last ? 100 : -100;
    this.paint(next);
    this.root.querySelectorAll('.digit').forEach((cell, i) => {
      if (digits[i] === old[i] || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const [a, b] = cell.querySelectorAll('b');
      const strip = cell.firstChild;
      // 往上走时旧数字在上面，往下走时在下面
      strip.style.transform = '';
      if (from > 0) [a.textContent, b.textContent] = [old[i], digits[i]];
      else [a.textContent, b.textContent] = [digits[i], old[i]];
      const [start, end] = from > 0 ? ['none', 'translateY(-50%)'] : ['translateY(-50%)', 'none'];
      strip.animate([{ transform: start }, { transform: end }], {
        duration: 170,
        easing: 'ease-out',
      }).onfinish = () => !this.drag && this.shown === next && this.paint(next);
      strip.style.transform = end;
    });
  }

  /** 画出 seconds；拖动时 unit 那一组带小数，数字停在两格之间 */
  paint(seconds, unit = 2, extra = 0) {
    const U = UNITS[unit];
    const at = Math.floor(seconds / U) + extra;
    const whole = Math.floor(at);
    const frac = at - whole;
    const total = whole * U + (seconds % U);
    const parts = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    // 小数只推动这一组，以及它进位时上面的组
    let roll = frac;
    for (let i = 2; i >= 0; i -= 1) {
      const cells = this.groups[i].children;
      const v = parts[i];
      const part = i > unit ? 0 : roll;
      this.cell(cells[1], v % 10, ((v + 1) % (i ? 60 : 100)) % 10, part);
      const carry = v % 10 === 9 ? part : 0;
      this.cell(cells[0], Math.floor(v / 10), Math.floor(((v + 1) % (i ? 60 : 100)) / 10), carry);
      if (i <= unit) roll = i && v === 59 ? part : 0;
      this.groups[i].setAttribute('aria-valuenow', v);
    }
  }
  cell(el, digit, next, part) {
    const [a, b] = el.querySelectorAll('b');
    a.textContent = digit;
    b.textContent = next;
    el.firstChild.style.transform = part ? `translateY(${-part * 50}%)` : '';
  }

  listen(el, i) {
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      el.setPointerCapture(e.pointerId);
      this.stop?.();
      const now = this.read();
      const base = this.drag?.base ?? Math.floor(now.seconds);
      this.drag = {
        i,
        base,
        studied: now.studied,
        up: now.up,
        n: 0,
        y: e.clientY,
        at: e.timeStamp,
        v: 0,
      };
      this.root.classList.add('held');
    });
    el.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (!d || !el.hasPointerCapture(e.pointerId)) return;
      const dt = Math.max(1, e.timeStamp - d.at);
      const dy = d.y - e.clientY;
      const speed = Math.abs(dy) / dt;
      const gain = 1 + clamp((speed - 0.25) * 5, 0, 7);
      const step = (dy / (el.clientHeight * 0.42)) * gain * [0.5, 1, 1][i];
      this.turn(d.n + step);
      d.v = d.v * 0.6 + (step / dt) * 0.4;
      Object.assign(d, { y: e.clientY, at: e.timeStamp });
    });
    el.addEventListener('pointerup', (e) => {
      const d = this.drag;
      if (!d) return;
      if (e.timeStamp - d.at > 80) d.v = 0;
      // 顺势滑到最近的整格
      const from = d.n;
      const goal = this.limit(Math.round(from + d.v * 160));
      const ms = clamp(Math.abs(goal - from) * 60 + 90, 90, 520);
      this.stop = tween(
        ms,
        (t) => this.turn(from + (goal - from) * (1 - (1 - t) ** 3)),
        () => this.finish(goal),
      );
    });
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.nudge(i, e.deltaY < 0 ? 1 : -1);
      },
      { passive: false },
    );
    el.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      e.preventDefault();
      e.stopPropagation();
      this.nudge(i, e.key === 'ArrowUp' ? 1 : -1);
    });
  }
  /** 读数不小于 0，已学也不小于 0 */
  limit(n) {
    const { base, i, up, studied } = this.drag;
    const lowest = up > 0 ? -studied : -base;
    const highest = up > 0 ? 24 * 3600 - base : studied;
    return clamp(n, Math.ceil(lowest / UNITS[i]), Math.floor(highest / UNITS[i]));
  }
  turn(n) {
    const d = this.drag;
    d.n = this.limit(n);
    this.paint(d.base, d.i, d.n);
    this.held(d.n * UNITS[d.i] * d.up);
  }
  finish(n) {
    const d = this.drag;
    this.drag = null;
    this.root.classList.remove('held');
    this.held(null);
    // 拖的时候计时器还在走，那几秒不算学习时间
    const passed = Math.round(this.read().studied - d.studied);
    this.shown = undefined;
    const change = n * UNITS[d.i] * d.up;
    if (change) this.onChange(change - passed, change);
    this.update(true);
  }
  nudge(i, step) {
    if (this.drag) return;
    const now = this.read();
    this.drag = { i, base: Math.floor(now.seconds), studied: now.studied, up: now.up };
    const n = this.limit(step);
    this.drag = null;
    if (n) this.onChange(n * UNITS[i] * now.up, n * UNITS[i] * now.up);
  }
}
