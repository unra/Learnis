// 光标也是一格一格的：箭头、手掌、握拳。画成 SVG 交给 CSS。
const ART = {
  arrow: `
X..........
XX.........
XoX........
XooX.......
XoooX......
XooooX.....
XoooooX....
XooooooX...
XoooXXXXX..
XoXXoX.....
XX..XoX....
X...XoX....
.....X.....`,
  hand: `
....X.X.X...
...XoXoXoX..
...XoXoXoXX.
...XoXoXoXoX
.X.XoXoXoXoX
XoXXoooooooX
XooXoooooooX
.XoooooooooX
..XooooooooX
..XoooooooX.
...XoooooX..
...XoooooX..
...XXXXXXX..`,
  fist: `
............
............
............
....X.X.X...
...XoXoXoX..
..XXoXoXoXX.
.XoXoooooXoX
.XoooooooooX
..XooooooooX
..XoooooooX.
...XoooooX..
...XoooooX..
...XXXXXXX..`,
};
const HOT = { arrow: [0, 0, 'default'], hand: [10, 10, 'grab'], fist: [10, 10, 'grabbing'] };

for (const [name, art] of Object.entries(ART)) {
  let [ink, fill] = ['', ''];
  art
    .trim()
    .split('\n')
    .forEach((row, y) => {
      for (const { 0: run, index } of row.matchAll(/X+|o+/g)) {
        const bar = `M${index} ${y}h${run.length}v1h-${run.length}z`;
        if (run[0] === 'X') ink += bar;
        else fill += bar;
      }
    });
  const size = `width='20' height='22' viewBox='0 0 12.5 13.75' shape-rendering='crispEdges'`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' ${size}><path fill='white' d='${fill}'/><path d='${ink}'/></svg>`;
  const [x, y, fallback] = HOT[name];
  document.documentElement.style.setProperty(
    `--${name}`,
    `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${fallback}`,
  );
}
