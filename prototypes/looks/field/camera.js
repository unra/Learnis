// 镜头：地面坐标和屏幕坐标互换，各页面该看哪里
import { PITCH, dayY } from './plots.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const toScreen = (cam, [x, y]) => {
  const [dx, dy] = [(x - cam.x) * cam.zoom, (y - cam.y) * cam.zoom];
  const [c, s] = [Math.cos(cam.angle), Math.sin(cam.angle)];
  return [dx * c - dy * s + cam.width / 2, dx * s + dy * c + cam.height / 2];
};
export const toWorld = (cam, [x, y]) => {
  const [dx, dy] = [(x - cam.width / 2) / cam.zoom, (y - cam.height / 2) / cam.zoom];
  const [c, s] = [Math.cos(cam.angle), Math.sin(cam.angle)];
  return [dx * c + dy * s + cam.x, dy * c - dx * s + cam.y];
};

/** 整片地放进窗口 */
export function whole(land, size, pad = [18, 18]) {
  const [l, t, r, b] = land.box;
  const zoom = Math.min((size.width - pad[0] * 2) / (r - l), (size.height - pad[1] * 2) / (b - t));
  return { ...size, x: (l + r) / 2, y: (t + b) / 2, zoom, angle: 0 };
}
/** 小地图的大小 */
export const miniOf = ({ width }) =>
  width < 1080 ? { width: 188, height: 68 } : { width: 232, height: 84 };
/** 流域里某一天：把那周的地转正，垄从左往右 */
export function nearDay(land, date, size) {
  const row =
    land.rows.find((r) => r.date === date) ??
    (date < land.rows[0].date ? land.rows[0] : land.rows.at(-1));
  const { field } = row;
  const [p, q] = [field.point(0, field.height / 2), field.point(150, field.height / 2)];
  const angle = -Math.atan2(q[1] - p[1], q[0] - p[0]);
  // 左边留给河和日子，右边留给小地图和「还剩」
  const left = Math.min(270, size.width * 0.2);
  const room = size.width - left - miniOf(size).width - 112;
  const zoom = clamp(
    Math.min(room / 150, (size.height * 0.84) / Math.max(field.height, 60)),
    1.8,
    5.4,
  );
  const [x, y] = field.point((size.width / 2 - left) / zoom, field.height / 2);
  return { ...size, x, y, zoom, angle };
}
/** 并排的地：全宽放下几片，那天在中间偏下 */
export const GUTTER = 68;
export function atDay(land, date, size) {
  const [l, , r] = land.box;
  const zoom = (size.width - GUTTER - 46) / (r - l - 18);
  return {
    ...size,
    x: l + 10 + (size.width / 2 - GUTTER) / zoom,
    y: dayY(date) + PITCH / 2 - (size.height * 0.07) / zoom,
    zoom,
    angle: 0,
  };
}
export function keepInside(cam, land) {
  const [l, t, r, b] = land.wide;
  const least = land.kind === 'beds' ? 0.3 : whole(land, cam).zoom * 0.9;
  const zoom = clamp(cam.zoom, least, 9);
  return { ...cam, zoom, x: clamp(cam.x, l + 120, r - 120), y: clamp(cam.y, t + 80, b - 80) };
}
export const between = (a, b, t) => {
  const turn = ((((b.angle - a.angle) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const mix = (k) => a[k] + (b[k] - a[k]) * t;
  // 缩放按比例走，位置跟着缩放走，拉近时不会先冲过头
  const zoom = a.zoom * (b.zoom / a.zoom) ** t;
  const s =
    Math.abs(b.zoom - a.zoom) < 1e-4 ? t : (1 / a.zoom - 1 / zoom) / (1 / a.zoom - 1 / b.zoom);
  return {
    ...b,
    x: a.x + (b.x - a.x) * s,
    y: a.y + (b.y - a.y) * s,
    zoom,
    angle: t === 1 ? b.angle : a.angle + turn * t,
    width: mix('width'),
    height: mix('height'),
  };
};
