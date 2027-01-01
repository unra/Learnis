// 光：现在几点 → 影子朝哪边、多长、什么颜色。
// 人坐在朝南的窗前：早上太阳在左边，影子朝右；中午在正前方，影子朝自己；傍晚影子朝左。
// 一小时正好转 15°，和日晷一样。天黑以后换成台灯，灯绕着桌子走，角度的规矩不变。

// 钟点、照到光的颜色、影子里的颜色、影子是高度的几倍
const DAY = [
  [6.5, [0.97, 0.87, 0.85], [0.64, 0.63, 0.85], 1.9],
  [8, [1, 0.96, 0.91], [0.6, 0.69, 0.93], 1.7],
  [10, [1, 0.99, 0.965], [0.57, 0.7, 0.97], 1.3],
  [12, [1, 1, 1], [0.55, 0.69, 0.98], 1],
  [14, [1, 0.995, 0.98], [0.55, 0.68, 0.97], 1.15],
  [15.5, [1, 0.985, 0.955], [0.56, 0.67, 0.96], 1.4],
  [17, [1, 0.91, 0.82], [0.6, 0.6, 0.88], 1.75],
  [18.5, [0.96, 0.8, 0.74], [0.6, 0.54, 0.79], 1.9],
];
const LAMP = { lit: [0.64, 0.48, 0.32], shade: [0.25, 0.28, 0.4] };
const mix = (a, b, t) => a + (b - a) * t;
const css = (rgb, by = 1) => `rgb(${rgb.map((v) => Math.round(Math.min(1, v * by) * 255))})`;

/** minute：当天第几分钟 */
export function lightAt(minute) {
  const hour = (minute / 60) % 24;
  const turn = ((hour - 12) * Math.PI) / 12;
  const dir = [-Math.sin(turn), Math.cos(turn)];
  if (hour < 6.5 || hour >= 18.5) return { dir, k: 1.5, night: true, ...LAMP };
  const i = Math.max(
    1,
    DAY.findIndex(([h]) => h > hour),
  );
  const [a, b] = [DAY[i - 1], DAY[i]];
  const t = (hour - a[0]) / (b[0] - a[0]);
  const blend = (n) => a[n].map((v, j) => mix(v, b[n][j], t));
  return { dir, k: mix(a[3], b[3], t), night: false, lit: blend(1), shade: blend(2) };
}

/** 浮层不在桌面上，用样式画影子；把同一束光交给样式表 */
export function paintVars({ dir, k, night, lit, shade }) {
  const style = document.documentElement.style;
  style.setProperty('--sx', (dir[0] * k).toFixed(3));
  style.setProperty('--sy', (dir[1] * k).toFixed(3));
  style.setProperty('--paper', css(night ? [0.27, 0.26, 0.27] : lit, 0.985));
  style.setProperty('--side', css(shade, night ? 1.9 : 0.95));
  style.setProperty('--shade', css(shade, night ? 0.35 : 0.72));
  document.documentElement.dataset.night = night ? '1' : '';
}
