// 平铺布局。树的每个节点要么是一块窗格 { id, size? }，要么是一排 / 一列 { dir, kids, size? }。
// size 是沿着父级方向的像素。画（id 'sky'）占掉剩下的地方；没有画的一列排不满时，空出来的也是画。

export const GAP = 6;
const isLeaf = (node) => !!node.id;

/** spec(id) → { hidden, min: [宽, 高], natural: [宽, 高], grow } */
export function createSolver(spec) {
  const live = (node) => (isLeaf(node) ? !spec(node.id).hidden : node.kids.some(live));
  const hasSky = (node) => (isLeaf(node) ? node.id === 'sky' : node.kids.some(hasSky));

  /** 某个方向（0 宽 1 高）上的最小值或合适值 */
  const measure = (node, axis, what) => {
    if (isLeaf(node)) return spec(node.id)[what][axis];
    const along = (node.dir === 'row') === (axis === 0);
    const sizes = node.kids
      .filter(live)
      .map((kid) => (along && what === 'natural' && kid.size) || measure(kid, axis, what));
    return along ? sizes.reduce((a, b) => a + b, GAP * (sizes.length - 1)) : Math.max(...sizes);
  };
  /** 有画的那一支占掉剩下的地方；节点自己写了 grow 就听它的 */
  const growOf = (node) =>
    node.grow ?? (hasSky(node) ? 1000 : isLeaf(node) ? spec(node.id).grow : 0);

  function solve(tree, rect) {
    const panes = new Map();
    const bars = [];
    const walk = (node, box) => {
      if (isLeaf(node)) {
        panes.set(node.id, box);
        return;
      }
      const row = node.dir === 'row';
      const axis = row ? 0 : 1;
      const kids = node.kids.filter(live);
      const room = (row ? box.w : box.h) - GAP * (kids.length - 1);
      const mins = kids.map((kid) => measure(kid, axis, 'min'));
      const sizes = kids.map((kid, i) =>
        Math.max(mins[i], kid.size ?? measure(kid, axis, 'natural')),
      );
      const grows = kids.map(growOf);
      let extra = room - sizes.reduce((a, b) => a + b, 0);
      const share = grows.reduce((a, b) => a + b, 0);
      if (extra > 0 && share)
        grows.forEach((g, i) => {
          sizes[i] += (extra * g) / share;
        });
      // 放不下：先压会伸缩的，再压其余的，都不小于各自的最小值
      for (const flexible of [true, false]) {
        if (extra >= 0) break;
        const spare = sizes.map((s, i) => (grows[i] > 0 === flexible ? s - mins[i] : 0));
        const total = spare.reduce((a, b) => a + b, 0);
        const cut = Math.min(total, -extra);
        if (total) spare.forEach((s, i) => (sizes[i] -= (cut * s) / total));
        extra += cut;
      }
      let at = row ? box.x : box.y;
      kids.forEach((kid, i) => {
        const next = Math.round(at + sizes[i]);
        const from = Math.round(at);
        walk(
          kid,
          row
            ? { x: from, y: box.y, w: next - from, h: box.h }
            : { x: box.x, y: from, w: box.w, h: next - from },
        );
        at += sizes[i] + GAP;
        // 两块之间的窄缝能拖；最后一块后面还有空地时，它的边也能拖
        const last = i === kids.length - 1;
        if (!last || (extra > 2 && !share))
          bars.push({
            row,
            a: kid,
            b: last ? null : kids[i + 1],
            sizes: [sizes[i], last ? extra : sizes[i + 1]],
            mins: [mins[i], last ? 0 : mins[i + 1]],
            rect: row
              ? { x: next, y: box.y, w: GAP, h: box.h }
              : { x: box.x, y: next, w: box.w, h: GAP },
          });
      });
    };
    walk(tree, rect);
    return { panes, bars };
  }
  return solve;
}

// ---------- 改动布局：都返回一棵新树 ----------

function find(node, id, parent = null) {
  if (isLeaf(node)) return node.id === id ? { node, parent } : null;
  for (const kid of node.kids) {
    const hit = find(kid, id, node);
    if (hit) return hit;
  }
  return null;
}

/** 两块对调。大小跟着位置走，不跟着窗格走 */
export function swap(tree, a, b) {
  const next = structuredClone(tree);
  const [x, y] = [find(next, a), find(next, b)];
  if (x && y) [x.node.id, y.node.id] = [b, a];
  return next;
}

/** 把 id 挪到 target 的某一边（left right top bottom） */
export function moveBeside(tree, id, target, side) {
  let next = structuredClone(tree);
  const from = find(next, id);
  from.parent.kids = from.parent.kids.filter((kid) => kid !== from.node);
  next = tidy(next);
  const dir = side === 'left' || side === 'right' ? 'row' : 'col';
  const before = side === 'left' || side === 'top';
  const to = find(next, target);
  const fresh = { id };
  if (to.parent?.dir === dir) {
    to.parent.kids.splice(to.parent.kids.indexOf(to.node) + (before ? 0 : 1), 0, fresh);
    return next;
  }
  const { size } = to.node;
  const old = { id: target };
  const split = { dir, kids: before ? [fresh, old] : [old, fresh], ...(size && { size }) };
  if (!to.parent) return split;
  to.parent.kids[to.parent.kids.indexOf(to.node)] = split;
  return next;
}

/** 只剩一个孩子的排、列去掉一层 */
function tidy(node) {
  if (isLeaf(node)) return node;
  node.kids = node.kids.map(tidy).filter((kid) => isLeaf(kid) || kid.kids.length);
  if (node.kids.length !== 1) return node;
  return { ...node.kids[0], ...(node.size && { size: node.size }) };
}

/** 从 id 往某个方向最近的一块 */
export function neighbour(panes, id, key) {
  const from = panes.get(id);
  if (!from) return null;
  const center = (r) => [r.x + r.w / 2, r.y + r.h / 2];
  const [cx, cy] = center(from);
  let best = null;
  for (const [other, rect] of panes) {
    if (other === id) continue;
    const [x, y] = center(rect);
    const [dx, dy] = [x - cx, y - cy];
    const ahead = { ArrowLeft: -dx, ArrowRight: dx, ArrowUp: -dy, ArrowDown: dy }[key];
    const aside = key === 'ArrowLeft' || key === 'ArrowRight' ? Math.abs(dy) : Math.abs(dx);
    if (ahead <= 4) continue;
    const cost = ahead + aside * 1.6;
    if (!best || cost < best.cost) best = { other, cost };
  }
  return best?.other ?? null;
}
