// 缩放和让位用的短动画；系统关掉动画时直接到位
const still = matchMedia('(prefers-reduced-motion: reduce)');
export const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/** 在 ms 毫秒里把 step 从 0 走到 1；返回停止函数 */
export function tween(ms, step, done) {
  if (still.matches) {
    step(1);
    done?.();
    return () => {};
  }
  let id = 0;
  const from = performance.now();
  const frame = (now) => {
    const t = Math.min(1, Math.max(0, (now - from) / ms));
    step(t);
    if (t < 1) id = requestAnimationFrame(frame);
    else done?.();
  };
  id = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(id);
}
