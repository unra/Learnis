// 点阵数字：7×11，一笔只有一个点宽，转角切掉一个点，圆而不肿。
import { sizeOf } from './dots.js';

const shapes = {
  0: '..###.. .#...#. #.....# #.....# #.....# #.....# #.....# #.....# #.....# .#...#. ..###..',
  1: '...#... ..##... .#.#... ...#... ...#... ...#... ...#... ...#... ...#... ...#... ...#...',
  2: '..###.. .#...#. #.....# ......# ......# .....#. ....#.. ...#... ..#.... .#..... #######',
  3: '..###.. .#...#. #.....# ......# .....#. ..###.. .....#. ......# #.....# .#...#. ..###..',
  4: '.....#. ....##. ...#.#. ..#..#. .#...#. #....#. #....#. ####### .....#. .....#. .....#.',
  5: '####### #...... #...... #...... #.###.. ##...#. ......# ......# #.....# .#...#. ..###..',
  6: '..###.. .#...#. #...... #...... #.###.. ##...#. #.....# #.....# #.....# .#...#. ..###..',
  7: '####### ......# ......# .....#. .....#. ....#.. ....#.. ...#... ...#... ..#.... ..#....',
  8: '..###.. .#...#. #.....# #.....# .#...#. ..###.. .#...#. #.....# #.....# .#...#. ..###..',
  9: '..###.. .#...#. #.....# #.....# #.....# .#...## ..###.# ......# ......# .#...#. ..###..',
  ':': '. . . # . . . # . . .',
  '.': '. . . . . . . . . . #',
  '+': '..... ..... ..... ..#.. ..#.. ##### ..#.. ..#.. ..... ..... .....',
};
const cells = Object.fromEntries(
  Object.entries(shapes).map(([char, text]) => {
    const rows = text.split(' ');
    const list = rows.flatMap((row, y) => [...row].flatMap((v, x) => (v === '#' ? [[x, y]] : [])));
    return [char, { width: rows[0].length, list }];
  }),
);
const GAP = 2; // 字和字之间空两个点
export const ROWS = 11;
export const columnsOf = (text) =>
  [...text].reduce((sum, char) => sum + cells[char].width + GAP, -GAP);

/** 在 (x, y) 左上角写一串数字。从右往左认位置，位数变了，后面的字不用重排 */
export function write(text, { x, y, pitch, color, key, m }) {
  const chars = [...text];
  const d = sizeOf(pitch, 0.76);
  let left = x;
  const marks = [];
  const dots = chars.flatMap((char, i) => {
    const { width, list } = cells[char];
    marks.push({ char, from: left, to: left + width * pitch });
    const base = left;
    left += (width + GAP) * pitch;
    return list.map(([cx, cy]) => ({
      k: `${key}:${chars.length - i}:${cx}:${cy}`,
      x: base + (cx + 0.5) * pitch,
      y: y + (cy + 0.5) * pitch,
      d,
      c: color,
      m,
    }));
  });
  return { dots, marks, width: left - x - GAP * pitch };
}
