// 画。它也是一块窗格：region 是布局里留给画的那一格，屋脊、晾衣绳、远处的云都跟着它走。
// 绳子上挂的是数据：kind 'day' 横轴是一天的钟点，一段学习一块布；
// kind 'fortnight' 是最近 14 天，一天一块布，越长学得越久。
import { makeClouds, paintClouds } from './clouds.js';
import { randomFrom } from './noise.js';
import { css, nightAt, paletteAt } from './palette.js';
import { BIRD, CAT, CLOUD_WORLD, CLOUDS, hill, roof, town } from './scene-shapes.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const n1 = (v) => v.toFixed(1);
/** 绳子的横轴：早上 6 点到半夜 */
export const DAY_FROM = 360;
const DAY_TO = 1440;
const still = matchMedia('(prefers-reduced-motion: reduce)');

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** 布够不够亮：夜里布暗了，上面的字换成浅色 */
const bright = ([r, g, b]) =>
  0.2126 * (r / 255) ** 2.2 + 0.7152 * (g / 255) ** 2.2 + 0.0722 * (b / 255) ** 2.2 > 0.18;
const quote = (text) =>
  text ? ` data-tip="${text.replace(/[&"<]/g, (c) => `&#${c.charCodeAt(0)};`)}"` : '';
const times = (a, b) => a.map((v, i) => Math.round((v * b[i]) / 255));

export function createScene(root) {
  root.innerHTML = `
    <div class="sky"></div>
    <svg class="heaven"><g class="stars"></g><g class="orb"></g></svg>
    <canvas class="clouds"></canvas>
    <svg class="land">
      <g class="far"></g>
      <g class="near"></g>
      <g class="line"></g>
    </svg>`;
  const part = (name) => root.querySelector(`.${name}`);
  const [sky, stars, orb, canvas, far, near, line] = [
    'sky',
    'stars',
    'orb',
    'clouds',
    'far',
    'near',
    'line',
  ].map(part);

  let size = { w: 0, h: 0 };
  let region = null;
  let minute = 720;
  let colors = paletteAt(minute);
  let field = null;
  let painted = '';
  let cloudScale = 1;
  let hung = { kind: 'day', items: [] };
  let wind = 0;
  let windAt = 0;

  /** 屋脊的高度：画越高，露出来的瓦越多 */
  const ridge = () => Math.round(region.y + region.h - clamp(region.h * 0.17, 40, 110));

  function resize(w, h) {
    if (w === size.w && h === size.h) return;
    size = { w, h };
    const wide = Math.ceil(w * 1.5);
    const t = town(wide);
    far.innerHTML = `
      <path class="hill-far" d="${hill(wide, 120, 0.0042, 3.1)}"/>
      <path class="hill-near" d="${hill(wide, 74, 0.0075, 9.7)}"/>
      <path class="town-wires" d="${t.wires}"/>
      <path class="town" d="${t.shape}"/>
      <path class="windows" d="${t.windows}"/>`;
    near.innerHTML = `
      ${roof(w, h + 60)
        .map(
          (row) =>
            `<path class="tile" d="${row.fill}"/><path class="tile-odd" d="${row.odd}"/><path class="tile-edge" d="${row.edge}"/>`,
        )
        .join('')}
      <rect class="ridge" x="-10" y="0" width="${w + 20}" height="24"/>
      <path class="ridge-lit" d="M-10 1h${w + 20}"/>
      <path class="ridge-foot" d="M-10 24.5h${w + 20}"/>
      <g class="cat-seat" transform="translate(150 0)">
        <path class="cat" d="${CAT.body}"/><path class="cat-tail" d="${CAT.tail}"/><path class="cat-lit" d="${CAT.lit}"/>
      </g>`;
    const rand = randomFrom(77);
    stars.innerHTML = Array.from({ length: Math.round((w * h) / 9000) }, () => {
      const r = rand() ** 3 * 1.1 + 0.5;
      return `<circle cx="${n1(rand() * w)}" cy="${n1(rand() * h * 0.8)}" r="${n1(r)}"/>`;
    }).join('');

    // 算云要两三百毫秒：第一次马上算，之后等窗口停止缩放再算
    clearTimeout(later);
    if (field) later = setTimeout(gather, 180);
    else gather();
    if (region) place(region);
  }
  let later = 0;
  function gather() {
    const scale = Math.max(clamp(size.h / 1180, 0.58, 1), (size.w * 1.12) / CLOUD_WORLD.width);
    if (field && Math.abs(scale - cloudScale) < 0.01) return;
    cloudScale = scale;
    // 多算一点再缩小，边缘就不毛；高分屏封顶，免得一次算太久
    const sharp = Math.min(1.15, cloudScale * devicePixelRatio * 1.35);
    field = makeClouds(CLOUD_WORLD.width, CLOUD_WORLD.height, sharp, CLOUDS);
    canvas.style.width = `${CLOUD_WORLD.width * cloudScale}px`;
    painted = '';
    light(minute);
  }

  /** 换到某个时刻的天色；颜色同时写进 CSS 变量，窗格也用 */
  function light(at) {
    minute = at;
    colors = paletteAt(at);
    const style = document.documentElement.style;
    for (const [key, value] of Object.entries(colors)) style.setProperty(`--${key}`, css(value));
    style.setProperty('--night', nightAt(at).toFixed(2));
    // 云只在颜色真的变了时重新上色
    const look = JSON.stringify([colors.c1, colors.c2, colors.c3, colors.c4]);
    if (field && look !== painted) {
      painted = look;
      const lean = clamp((at - 740) / 420, -1, 1) * 0.55;
      paintClouds(canvas, field, [colors.c1, colors.c2, colors.c3, colors.c4], [lean, -0.86]);
    }
    if (region) place(region);
  }

  /** 画的那一格挪了位置或变了大小 */
  function place(next) {
    region = next;
    if (!size.w) return;
    const y = ridge();
    const cx = region.x + region.w / 2;
    const away = cx - size.w / 2;
    sky.style.transform = `translateY(${y - size.h}px)`;
    const drift = ((minute - 720) / 720) * 60;
    const span = CLOUD_WORLD.width * cloudScale;
    const left = clamp(
      cx - region.w * 0.13 - 1100 * cloudScale - away * 0.15 + drift,
      size.w - span,
      0,
    );
    canvas.style.transform = `translate(${left}px, ${y - CLOUD_WORLD.base * cloudScale}px)`;
    far.setAttribute('transform', `translate(${n1(-size.w * 0.25 + away * 0.4)} ${y})`);
    near.setAttribute('transform', `translate(0 ${y})`);
    drawOrb(y);
    drawLine(y);
  }

  const axis = () => ({ from: region.x + 46, to: region.x + region.w - 46 });
  const xOf = (at) => {
    const { from, to } = axis();
    return from + (clamp(at, DAY_FROM, DAY_TO) - DAY_FROM) * ((to - from) / (DAY_TO - DAY_FROM));
  };

  /** 太阳和月亮的横向位置就是「现在」在绳子上的位置 */
  function drawOrb(y) {
    const sun = (minute - 385) / (1050 - 385);
    const moon = (minute - 1090) / (1440 - 1090);
    const tall = y - region.y;
    if (sun >= -0.05 && sun <= 1.05) {
      const up = Math.sin(clamp(sun, 0, 1) * Math.PI) * tall * 0.82 - 10;
      orb.innerHTML = `<g transform="translate(${n1(xOf(minute))} ${n1(y - up - 24)})"><circle class="glow" r="46"/><circle class="sun" r="28"/></g>`;
    } else if (moon > 0) {
      const up = tall * (0.3 + 0.56 * Math.sin(clamp(moon, 0, 1) * Math.PI * 0.5));
      orb.innerHTML = `<g transform="translate(${n1(xOf(minute))} ${n1(y - up)}) rotate(-24)"><path class="moon" d="M0 -20A20 20 0 1 0 20 0A15.6 15.6 0 1 1 0 -20Z"/></g>`;
    } else orb.innerHTML = '';
  }

  /** 一块布。w 宽 h 长，左上角在绳上；风越大下摆甩得越开 */
  function cloth(item, x, y0, y1, w, h) {
    const seed = item.seed * 1.7;
    const blow = wind * Math.sin(windAt * 7 + seed) * h * 0.16;
    const lift = Math.abs(blow) * 0.25;
    const fill = times(hexToRgb(item.color), colors.cloth);
    const dark = css(times(fill, [214, 204, 222]));
    const pale = css(fill.map((v, i) => Math.round(v + (colors.cloth[i] - v) * 0.62)));
    const waves = Math.max(1, Math.round(w / 34));
    const hem = (t) =>
      h - lift + Math.sin(t * waves * Math.PI * 2 + seed + windAt * 5 * wind) * Math.min(3, w / 14);
    const bottom = Array.from({ length: waves * 6 + 1 }, (_, i) => {
      const t = 1 - i / (waves * 6);
      return `L${n1(x + w * t + blow)} ${n1(y0 + (y1 - y0) * t + hem(t))}`;
    }).join('');
    const outline = `M${n1(x)} ${n1(y0)}Q${n1(x + w / 2)} ${n1((y0 + y1) / 2 + Math.min(5, w / 18))} ${n1(x + w)} ${n1(y1)}Q${n1(x + w + 1.5)} ${n1(y1 + h * 0.5)} ${bottom.slice(1)}Q${n1(x - 1)} ${n1(y0 + h * 0.5)} ${n1(x)} ${n1(y0)}Z`;
    // 褶子：几道窄窄的暗面，加上背光的一侧
    const folds = Array.from({ length: waves }, (_, i) => {
      const t = (i + 0.36 + Math.sin(seed + i * 2.4) * 0.16) / waves;
      const fx = x + w * t;
      const fw = Math.min(5, (w / waves) * 0.16);
      return `M${n1(fx)} ${n1(y0 + h * 0.1)}h1.4L${n1(fx + fw + blow)} ${n1(y0 + h + 6)}h${n1(-fw * 1.3)}Z`;
    }).join('');
    const side = Math.min(8, w * 0.16);
    const shade = `M${n1(x + w - side * 0.6)} ${n1(y1 - 4)}h${n1(side + 6)}L${n1(x + w + 8 + blow)} ${n1(y1 + h + 8)}H${n1(x + w - side + blow)}Z`;
    // 每个计划的布花纹不同，不只靠颜色分
    const id = `cloth${item.seed}`;
    const bands = {
      0: `M${n1(x - 20)} ${n1(y0 + h * 0.76)}h${n1(w + 40)}v${n1(h * 0.05)}h${n1(-w - 40)}ZM${n1(x - 20)} ${n1(y0 + h * 0.85)}h${n1(w + 40)}v${n1(h * 0.03)}h${n1(-w - 40)}Z`,
      1: Array.from(
        { length: Math.ceil(w / 12) },
        (_, i) => `M${n1(x + 5 + i * 12)} ${n1(y0 - 4)}h3v${n1(h + 14)}h-3Z`,
      ).join(''),
      2: Array.from(
        { length: Math.ceil(h / 13) },
        (_, i) => `M${n1(x - 20)} ${n1(y0 + 6 + i * 13)}h${n1(w + 40)}v2.4h${n1(-w - 40)}Z`,
      ).join(''),
      3: `M${n1(x - 20)} ${n1(y0 + h * 0.72)}h${n1(w + 40)}v${n1(h * 0.4)}h${n1(-w - 40)}Z`,
    }[item.pattern ?? 0];
    const label =
      item.label && w > item.label.length * 6.6 + 2
        ? `<text class="cloth-text ${bright(fill) ? '' : 'is-pale'}" x="${n1(x + w / 2 + blow * 0.35)}" y="${n1((y0 + y1) / 2 + Math.min(h * 0.45, 40) + 4)}">${item.label}</text>`
        : '';
    const pegs = [x + 3, x + w - 5]
      .slice(0, w < 14 ? 1 : 2)
      .map(
        (px) => `<rect class="peg" x="${n1(px)}" y="${n1(yOn(px) - 4)}" width="2.6" height="9"/>`,
      )
      .join('');
    return `<g class="cloth" data-cloth="${item.id}"${quote(item.tip)}>
      <clipPath id="${id}"><path d="${outline}"/></clipPath>
      <path d="${outline}" fill="${css(fill)}"/>
      <g clip-path="url(#${id})"><path d="${bands}" fill="${pale}"/><path d="${folds}${shade}" fill="${dark}"/></g>
      ${label}</g>${pegs}`;
  }

  let lineDrawn = '';
  let yOn = () => 0; // 绳子在某个横坐标的高度

  function drawLine(y) {
    const fortnight = hung.kind === 'fortnight';
    const up = clamp(region.h * (fortnight ? 0.62 : 0.43), 84, fortnight ? 520 : 330);
    const [l, r] = [region.x + 22, region.x + region.w - 22];
    const top = y - up;
    const sag = clamp((r - l) * 0.018, 4, 20);
    yOn = (x) => {
      const t = clamp((x - l) / (r - l), 0, 1);
      return top + sag * 4 * t * (1 - t);
    };
    const pole = (x) =>
      `<rect class="pole" x="${x - 2.5}" y="${n1(top - 12)}" width="5" height="${n1(up + 14)}"/><rect class="pole-lit" x="${x - 2.5}" y="${n1(top - 12)}" width="1.5" height="${n1(up + 12)}"/><rect class="pole" x="${x - 14}" y="${n1(top - 3)}" width="28" height="4"/>`;
    const rope = `<path class="rope" d="M${l} ${n1(top)}Q${n1((l + r) / 2)} ${n1(top + sag * 2)} ${r} ${n1(top)}"/>`;
    const drawn = pole(l) + pole(r) + rope + (fortnight ? hangFortnight(y, up) : hangDay(y, up));
    // 没变就不动它：每秒重写一遍，悬停提示会断
    if (drawn !== lineDrawn) line.innerHTML = lineDrawn = drawn;
  }

  function hangDay(y, up) {
    const h = clamp(up * 0.42, 34, 104);
    const { now, items } = hung;
    const cloths = items
      .map((item) => {
        const x0 = xOf(item.from);
        const w = Math.max(3, Math.round(xOf(item.to) - x0));
        return cloth(item, x0, yOn(x0), yOn(x0 + w), w, h);
      })
      .join('');
    const nowX = now === null || now === undefined ? null : Math.round(xOf(now));
    const hours = [6, 9, 12, 15, 18, 21, 24]
      .map((hour) => ({ hour, x: xOf(hour * 60) }))
      .map(
        ({ hour, x }) =>
          `<path class="notch" d="M${n1(x)} 2v4"/>${nowX !== null && Math.abs(x - nowX) < 34 ? '' : `<text class="hour" x="${n1(x)}" y="17">${hour}</text>`}`,
      )
      .join('');
    const mark =
      nowX === null
        ? ''
        : `<g transform="translate(${n1(nowX)} ${y})"><path class="now" d="M-21 4H-4L0 -1L4 4H21V21H-21Z"/><text class="now-text" y="17">${hung.nowText}</text></g>
           <g class="bird" transform="translate(${n1(nowX + 9)} ${n1(yOn(nowX + 9))}) scale(1.15)"><path class="bird-body" d="${BIRD.body}"/><path class="bird-belly" d="${BIRD.belly}"/></g>`;
    return `${cloths}<g transform="translate(0 ${y})">${hours}</g>${mark}`;
  }

  function hangFortnight(y, up) {
    const { from, to } = axis();
    const slot = (to - from) / hung.items.length;
    const w = Math.min(64, slot * 0.7);
    const most = Math.max(1, ...hung.items.map((d) => Math.max(d.studied / 60, d.target)));
    const long = (minutes) => (minutes / most) * (up - 26);
    return hung.items
      .map((day, i) => {
        const x = from + slot * i + (slot - w) / 2;
        const label = `<text class="hour ${day.today ? 'is-now' : ''}" x="${n1(x + w / 2)}" y="${y + 17}">${day.name}</text>`;
        const h = long(day.studied / 60);
        const goal = day.target
          ? `<path class="goal" d="M${n1(x - 4)} ${n1(yOn(x + w / 2) + long(day.target))}h${n1(w + 8)}"/>`
          : '';
        const piece =
          h > 2
            ? cloth(day, x, yOn(x), yOn(x + w), w, h)
            : `<rect class="peg" x="${n1(x + w / 2)}" y="${n1(yOn(x + w / 2) - 4)}" width="2.6" height="9"/>`;
        return piece + goal + label;
      })
      .join('');
  }

  /** 换上另一组布 */
  function hang(next) {
    hung = next;
    // 14 天的布垂得低，猫会被挡住，先让开
    root.classList.toggle('is-fortnight', next.kind === 'fortnight');
    hung.items = hung.items.map((item, i) => ({ seed: i + 1, ...item }));
    if (region && size.w) drawLine(ridge());
  }

  /** 吹一阵风：开始、换计划、挂上新的一组时，动一下就停 */
  function gust(strength = 1) {
    if (still.matches) return;
    const from = performance.now();
    const step = (t) => {
      windAt = (t - from) / 1000;
      wind = strength * Math.exp(-windAt * 2.6);
      if (wind < 0.02) wind = 0;
      drawLine(ridge());
      if (wind) requestAnimationFrame(step);
    };
    if (!wind) requestAnimationFrame(step);
    else wind = strength;
  }

  /** 窗格挡到猫就让它走开，免得只剩半只 */
  function makeRoom(rects) {
    const y = ridge();
    const hit = rects.some((r) => r.x < 196 && r.x + r.w > 126 && r.y < y && r.y + r.h > y - 70);
    root.classList.toggle('no-cat', hit);
  }

  return { resize, light, place, hang, gust, makeRoom };
}
