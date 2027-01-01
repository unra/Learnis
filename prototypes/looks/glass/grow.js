// 从数据长出植物。规则只有几条：
//   一天是一簇叶，大小是那天学了多久；该学没学的那天留一个节；这周还没到的日子是小芽苞。
//   一周是一根线，从根一直长到枝头，末端带着这一周的叶。
//   一个阶段是一根大枝；还没学到的部分用虚线留出姿态。
//   主干就是所有的线并在一起，所以学得越多越粗、越高。
import { TODAY, addDays, weekdayOf } from '../store.js';
import { along, path, radius, seeded } from './geometry.js';
import { habitOf } from './habits.js';

/** 把一个阶段的日子按周分开；这周还没到的学习日也算进去，当芽苞 */
function weeksOf(plan, stage, targetOn) {
  const last = stage.end ?? addDays(TODAY, 6 - weekdayOf(TODAY));
  const known = plan.days.filter((d) => d.date >= stage.start && d.date <= last);
  const ahead = [];
  for (let d = addDays(TODAY, 1); !stage.end && d <= last && d <= plan.due; d = addDays(d, 1))
    ahead.push({ date: d, target: targetOn(plan.id, d), studied: 0 });
  const weeks = new Map();
  for (const d of [...known, ...ahead]) {
    if (!d.target && !d.studied) continue;
    const monday = addDays(d.date, -weekdayOf(d.date));
    if (!weeks.has(monday)) weeks.set(monday, []);
    weeks.get(monday).push(d);
  }
  return [...weeks].map(([monday, days]) => ({ monday, days }));
}

/** 挤在一起的叶团互相推开一点：各自当成一个椭圆，来回几轮就稳定，结果每次一样 */
function spread(weeks, gap) {
  for (let round = 0; round < 40; round++)
    for (const a of weeks)
      for (const b of weeks) {
        if (a === b) continue;
        const [p, q] = [a.pad, b.pad];
        const [dx, dy] = [(q.x - p.x) / (p.a + q.a), (q.y - p.y) / (p.b + q.b)];
        const near = Math.hypot(dx, dy);
        if (near >= gap || !near) continue;
        const push = ((gap - near) / near) * 0.12;
        p.y -= dy * push * p.b;
        q.y += dy * push * q.b;
        p.x -= dx * push * p.a * 0.7;
        q.x += dx * push * q.a * 0.7;
      }
}

const kindOf = (d) =>
  d.date > TODAY ? 'bud' : d.date === TODAY ? 'today' : d.studied ? 'leaf' : 'knot';

export function growPlant(plan, targetOn) {
  const habit = habitOf(plan.id);
  const rand = seeded(plan.id * 101);
  const size = Math.sqrt(plan.studied / 3600 / habit.hours); // 相对这种植物「标准大小」的倍数
  const sized = (pts) => pts.map(([x, y]) => [x * size, y * size]);
  const grown = plan.stages.filter((s) => s.start && s.start <= TODAY);

  // 一、各阶段的周，按学的多少分主干的粗细
  const limbs = plan.stages.map((stage, index) => ({
    stage,
    index,
    weeks: grown.includes(stage) ? weeksOf(plan, stage, targetOn) : [],
  }));
  const weeks = limbs.flatMap((l) => l.weeks);
  const minutesOf = (w) => w.days.reduce((sum, d) => sum + d.studied / 60, 0);
  const root = weeks.reduce((sum, w) => sum + Math.sqrt(minutesOf(w) + 60), 0);
  const trunkWidth = habit.trunkWidth * size;
  for (const w of weeks) w.width = (trunkWidth * Math.sqrt(minutesOf(w) + 60)) / root;

  // 二、主干和大枝的走向
  const trunk = path(sized(habit.trunk), [0, -1]);
  let left = -trunkWidth / 2;
  let right = trunkWidth / 2;
  for (const limb of limbs) {
    const form = habit.limb(limb.index);
    limb.form = form;
    limb.width = limb.weeks.reduce((sum, w) => sum + w.width, 0);
    // 往左去的大枝占主干靠左的线，往右去的占右边，互不交叉
    const offset =
      form.side < 0
        ? (left += limb.width) - limb.width / 2
        : (right -= limb.width) + limb.width / 2;
    limb.offset = grown.length > 1 ? offset : 0;
    limb.at = form.at * trunk.length;
    const p = trunk.at(limb.at);
    const start = [p.x + p.normal[0] * limb.offset, p.y + p.normal[1] * limb.offset];
    limb.axis = path(
      [start, ...sized(form.points).map(([x, y]) => [start[0] + x, start[1] + y])],
      p.dir,
    );
  }

  // 三、每周从大枝上分出去，末端排开这一周的日子
  for (const limb of limbs) {
    const { weeks: list, form } = limb;
    const step = (form.step ?? habit.step) * size;
    const first = (form.first ?? habit.first) * size;
    list.forEach((w, i) => {
      w.limb = limb;
      w.u = first + i * step;
      w.side = habit.sideOf(i, form);
      w.radius = Math.max(...w.days.map((d) => radius(Math.max(d.target, d.studied / 60))));
    });
    // 早分出去的线在外侧，留在最里面的走得最远，所以谁也不穿过谁
    const edge = { [-1]: 0, 1: 0 };
    for (const w of [...list].reverse()) {
      w.shift = w.side * (edge[w.side] + w.width / 2);
      edge[w.side] += w.width;
    }
    const lean = (edge[1] - edge[-1]) / 2; // 两侧不一样粗时，整束挪回正中
    for (const w of list) w.shift -= lean;
    limb.tip = list.length ? list.at(-1).u : 0;
  }
  for (const limb of limbs)
    for (const w of limb.weeks) {
      const p = limb.axis.at(w.u);
      const from = [p.x + p.normal[0] * w.shift, p.y + p.normal[1] * w.shift];
      w.from = from;
      w.dir = p.dir;
      w.pad = habit.pad({ ...w, size, rand, count: w.days.length });
    }
  if (habit.gap) spread(weeks, habit.gap);
  for (const w of weeks) Object.assign(w.pad, habit.lay({ ...w, size }));

  // 四、把线和叶落成坐标
  const leaves = [];
  for (const limb of limbs)
    for (const w of limb.weeks) {
      const { twig, slots, front } = w.pad;
      // 根部散开，像伸出去的根
      const flare = (u) => 1 + 1.7 * Math.exp(-u / (trunkWidth * 0.42)) * habit.flare;
      w.trunkPart = along(trunk, 0, limb.at, (u) => (limb.offset + w.shift) * flare(u), 3);
      w.limbPart = along(limb.axis, 0, w.u, w.shift);
      w.twigPart = twig;
      w.front = front;
      w.leaves = w.days.map((d, i) => {
        const slot = slots[i];
        const leaf = {
          ...slot, // x, y, angle, z（同一周里谁在前面）, stem（叶柄）
          planId: plan.id,
          date: d.date,
          minutes: d.studied / 60,
          target: d.target,
          kind: kindOf(d),
          seed: Math.floor(rand() * 1e6),
          front,
          week: w,
          limb,
        };
        leaves.push(leaf);
        return leaf;
      });
    }

  // 五、还没学到的部分：顺着大枝的走向接着画虚线，长度照预估时长
  for (const limb of limbs) {
    const { stage, axis, form, weeks: list } = limb;
    const perWeek =
      list.length > 1 ? stage.studied / 60 / list.length : plan.daily * plan.weekdays.length;
    const more =
      stage.state === 'done' ? 0 : Math.max(0, stage.estimate - stage.studied / 60) / perWeek;
    const from = list.length ? limb.tip + 8 * size : 0;
    const to = Math.min(from + more * (form.step ?? habit.step) * size, axis.length * 1.02);
    limb.rest = to - from > 12 ? along(axis, from, to, 0) : null;
    limb.label = axis.at(limb.tip * (form.labelAt ?? 0.6) || axis.length * 0.5);
  }

  const box = { left: 0, right: 0, top: 0, bottom: 10 };
  for (const { x, y, minutes, target } of leaves) {
    const r = radius(Math.max(minutes, target));
    box.left = Math.min(box.left, x - r);
    box.right = Math.max(box.right, x + r);
    box.top = Math.min(box.top, y - r);
  }
  return { plan, habit, size, trunk, trunkWidth, limbs, weeks, leaves, box };
}
