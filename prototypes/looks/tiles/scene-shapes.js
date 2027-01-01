// 画里各样东西的形状。坐标都以屋脊顶端为 y = 0，向上为负。
import { fbm, randomFrom } from './noise.js';

/** 云的世界多大；BASE 是云底，贴着屋脊后面 */
export const CLOUD_WORLD = { width: 2500, height: 800, base: 760 };

/** 云的骨架：bones 每项是 [横向偏移, 离云底多高, 半径, 前后] */
// prettier-ignore
export const CLOUDS = [
  // 主角：从山后面涨起来的大积雨云，左边高、右边拖着一条肩
  { x: 1100, base: 760, bones: [
    [440, 40, 90, 60], [310, 96, 112, 40], [170, 160, 124, 20], [10, 190, 160, 0],
    [-190, 180, 150, 10], [-350, 120, 124, 40], [-490, 56, 92, 60], [80, 340, 108, -40],
    [-70, 400, 140, -60], [-230, 350, 116, -40], [0, 540, 96, -90], [-130, 580, 108, -100],
    [-280, 500, 72, -80], [-340, 262, 86, -20],
  ] },
  // 右边一团，压得低
  { x: 1860, base: 740, z: -200, bones: [
    [200, 20, 70, 10], [90, 64, 92], [-40, 96, 110, -10], [-170, 54, 88, 10], [20, 200, 70, -30],
    [-76, 226, 60, -40], [-270, 16, 54, 20],
  ] },
  // 两头的，窗格往边上挪时才看得到
  { x: 2350, base: 750, z: -100, bones: [
    [170, 40, 90], [40, 110, 124, -10], [-110, 70, 96, 10], [-20, 260, 86, -30], [90, 220, 70, -20],
  ] },
  { x: 300, base: 745, z: -150, bones: [
    [210, 24, 66, 10], [100, 70, 96], [-40, 110, 118, -10], [-190, 70, 100, 10], [-70, 250, 82, -30],
  ] },
  // 高处的碎云
  { x: 1640, base: 300, bones: [[96, 2, 20], [52, 14, 32], [0, 24, 40], [-54, 12, 30], [-100, 2, 20]] },
  { x: 1940, base: 170, bones: [[36, 2, 14], [0, 10, 24], [-40, 2, 15]] },
  { x: 540, base: 330, bones: [[80, 2, 20], [34, 16, 32], [-20, 20, 34], [-70, 4, 20]] },
];

/** 一道山脊 */
export function hill(width, height, frequency, seed) {
  const step = 8;
  let d = `M0 40`;
  for (let x = 0; x <= width; x += step)
    d += `L${x} ${(-height * (0.35 + fbm(x * frequency + seed, seed) * 1.1)).toFixed(1)}`;
  return `${d}L${width} 40Z`;
}

/** 屋脊后面的镇子：房子、水箱、树、电线杆。返回 { town, windows } 两段路径 */
export function town(width) {
  const rand = randomFrom(31);
  let shape = '';
  let windows = '';
  let x = -20;
  let sincePole = 0;
  const poles = [];
  while (x < width) {
    const w = 26 + rand() * 46;
    const h = 16 + rand() * rand() * 44;
    const kind = rand();
    if (kind < 0.3) {
      // 一丛树
      const n = 3 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i += 1) {
        const r = 9 + rand() * 9;
        const cx = x + (i + 0.5) * (w / n);
        const cy = -h * 0.35 - rand() * 8;
        shape += `M${(cx - r).toFixed(1)} ${cy.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${(r * 2).toFixed(1)} 0V20h${(-r * 2).toFixed(1)}Z`;
      }
    } else {
      const roof = kind < 0.72 ? 7 + rand() * 7 : 0;
      const [l, r, t] = [x.toFixed(1), (x + w).toFixed(1), (-h).toFixed(1)];
      shape += roof
        ? `M${(x - 4).toFixed(1)} ${t}L${(x + w * 0.22).toFixed(1)} ${(-h - roof).toFixed(1)}H${(x + w * 0.78).toFixed(1)}L${(x + w + 4).toFixed(1)} ${t}H${r}V20H${l}V${t}Z`
        : `M${l} ${t}H${r}V20H${l}Z`;
      // 平屋顶上的水箱、天线
      if (!roof && rand() < 0.6)
        shape += `M${(x + w * 0.55).toFixed(1)} ${(-h - 9).toFixed(1)}h11v9h-11Z`;
      if (rand() < 0.45) {
        const ax = x + w * 0.3;
        shape += `M${ax.toFixed(1)} ${(-h - roof - 16).toFixed(1)}h1.4v${(roof + 18).toFixed(1)}h-1.4ZM${(ax - 5).toFixed(1)} ${(-h - roof - 14).toFixed(1)}h11.4v1.3h-11.4ZM${(ax - 3.4).toFixed(1)} ${(-h - roof - 10.5).toFixed(1)}h8.2v1.3h-8.2Z`;
      }
      for (let wx = x + 5; wx < x + w - 7; wx += 9)
        for (let wy = -h + 5; wy < -6; wy += 9)
          if (rand() < 0.5) windows += `M${wx.toFixed(1)} ${wy.toFixed(1)}h3.6v4.4h-3.6Z`;
    }
    x += w * (0.86 + rand() * 0.3);
    sincePole += w;
    if (sincePole > 250) {
      sincePole = 0;
      poles.push(x);
      shape += `M${x.toFixed(1)} -84h2.6V20h-2.6ZM${(x - 11).toFixed(1)} -78h24.6v2h-24.6ZM${(x - 8).toFixed(1)} -69h18.6v2h-18.6Z`;
    }
  }
  const wires = poles
    .slice(1)
    .flatMap((to, i) =>
      [
        [-9, -78],
        [12, -78],
        [-6, -69],
      ].map(
        ([dx, y]) =>
          `M${(poles[i] + dx).toFixed(1)} ${y}Q${((poles[i] + to) / 2 + dx).toFixed(1)} ${y + 22} ${(to + dx).toFixed(1)} ${y}`,
      ),
    )
    .join('');
  return { shape, windows, wires };
}

/** 屋脊下面一排排瓦，越往下越大。每排一条路径，从下往上画，上一排压着下一排 */
export function roof(width, height) {
  const rand = randomFrom(5);
  const rows = [];
  let y = 16;
  let h = 11;
  while (y < height) {
    rows.push({ y, h });
    y += h;
    h = Math.min(30, h * 1.1);
  }
  return rows
    .map((row, n) => {
      const w = row.h * 1.62;
      const from = -(n % 2 ? w / 2 : 0) - w;
      let edge = '';
      let odd = '';
      for (let x = from; x < width + w; x += w) {
        const arc = `a${(w / 2).toFixed(2)} ${(row.h * 0.72).toFixed(2)} 0 0 0 ${w.toFixed(2)} 0`;
        edge += arc;
        if (rand() < 0.09)
          odd += `M${x.toFixed(1)} ${(row.y + row.h * 0.62).toFixed(1)}${arc}l${(-w / 2).toFixed(2)} ${(-row.h * 0.9).toFixed(1)}Z`;
      }
      const start = `M${from.toFixed(1)} ${(row.y + row.h * 0.62).toFixed(1)}${edge}`;
      return { fill: `${start}V${row.y - 30}H${from.toFixed(1)}Z`, edge: start, odd };
    })
    .reverse();
}

/** 停在绳上的鸟，脚在 (0, 0)，脸朝左 */
export const BIRD = {
  body: 'M-9.5 -10.6C-9 -14.6 -4.6 -16 -1.8 -13.6C1.6 -12.6 5 -9.4 6.6 -6.4L14.6 -1.2L12.6 0.6L4.4 -2.4C1.6 -0.4 -2.6 -0.6 -5 -3.2C-7 -5.2 -7.4 -7.4 -7.2 -9.2L-11.6 -9.4Z',
  belly: 'M-7 -8.4C-6 -5 -3.6 -1.6 0 -1.4C-2.6 -0.6 -5.4 -2.4 -6.4 -5C-7 -6.6 -7.2 -7.6 -7 -8.4Z',
};

/** 坐在屋脊上的猫，背对着我们，脸朝右边的鸟；坐在 (0, 0) 上，尾巴搭到瓦上 */
export const CAT = {
  body: 'M-17 1C-23 -8 -21 -25 -12 -34C-9.6 -36.4 -9.4 -38.6 -10 -41C-11 -44.6 -10.8 -47 -9.6 -50L-9.8 -61.6L-1.4 -56.4C0.8 -57 3 -57 5.2 -56.4L12.6 -62L13.2 -50.6C14.4 -48.4 14.8 -46 14.4 -43.8L15.8 -41.6L13 -40C12 -37.6 11.6 -36 13 -33.6C21 -24 22 -9 17 1Z',
  tail: 'M13 -4C29 -5 35 8 31 22C28.6 31 34 38 42 35',
  lit: 'M12.6 -60L13 -50.4C14.2 -48.2 14.6 -46 14.2 -43.8M14 -32.4C20.4 -23.4 21.4 -10 17.4 -1',
};
