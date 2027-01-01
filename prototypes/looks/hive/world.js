// 把 store 里的数据变成地图上的格子：形状在打开时定一次，深浅每次数据变了重新算。
import { addDays, diffDays, fmt, range, store, weekdayOf } from '../store.js';
import { AROUND, keyOf, steps, xOf, yOf } from './hex.js';
import { arrange, growLand } from './land.js';

const TODAY = store.today;
const minutesOf = (seconds) => seconds / 60;

/** 学了多少分钟 → 深浅，0 是没学，1 到 6 每级半小时 */
export const levelOf = (minutes) =>
  minutes < 1 ? 0 : Math.min(6, Math.max(1, Math.round(minutes / 30)));

/** 照最近 14 天的平均，还剩 left 分钟的哪天做完 */
export function finishOf(left, averageSeconds) {
  if (left < 1) return TODAY;
  if (averageSeconds < 60) return null;
  return addDays(TODAY, Math.ceil(left / minutesOf(averageSeconds)));
}

/** 1月31日：地方小的时候不带年份 */
export const shortDate = (date) => fmt.date(date).replace(/^\d+年/, '');

/** 「早 49 天」「晚 26 天」「正好」 */
export function pace(finish, due) {
  if (!finish || !due) return null;
  const late = diffDays(due, finish);
  return { late, text: late ? `${late > 0 ? '晚' : '早'} ${Math.abs(late)} 天` : '正好' };
}

/** 某天属于第几个阶段：没写期限的一直到计划结束 */
export const stageAt = (plan, date) => {
  const i = plan.stages.findIndex((s) => date <= (s.end ?? s.due ?? plan.due));
  return i < 0 ? plan.stages.length - 1 : i;
};

// ---------- 形状：只在打开时算一次 ----------
const single = store.mode === 'single';
const first = store.plans();
const grown = first.map((plan) => {
  const learned = new Set(plan.days.filter((d) => d.studied).map((d) => d.date));
  const finish = finishOf(plan.left, plan.average) ?? plan.due;
  // 期限后面多备几格：照现在的速度来不及时，多出来的日子画在岸线外
  const end = addDays(finish > plan.due ? finish : plan.due, 21);
  const dates = range(plan.start, end).filter(
    (d) => plan.weekdays.includes(weekdayOf(d)) || learned.has(d),
  );
  const group = (d) => (d > plan.due ? `${d.slice(0, 7)}+` : d.slice(0, 7));
  return growLand(dates, plan.id * 13, group);
});
const moves = single
  ? [[0, 0]]
  : arrange(
      grown.map((cells, i) => {
        const finish = finishOf(first[i].left, first[i].average) ?? '';
        return cells.filter((c) => c.date <= first[i].due || c.date <= finish);
      }),
      { aspect: 1.24, gap: 3, corner: { cols: 11, rows: 11 } },
    );

/** 每块领地：{ planId, cells: [{ planId, date, q, r, x, y }] }，cells 按日期排好 */
const lands = grown.map((cells, i) => ({
  planId: first[i].id,
  cells: cells.map(({ date, q, r }) => {
    const [a, b] = [q + moves[i][0], r + moves[i][1]];
    return { planId: first[i].id, date, q: a, r: b, x: xOf(a, b), y: yOf(b) };
  }),
}));

/** 休息日临时学了的，在最近那天旁边的岸上补一格；占到给期限后备用的位置就顶掉它 */
function addCell(land, date, due, taken) {
  const near = land.cells.findLast((c) => c.date < date) ?? land.cells[0];
  const own = (q, r) => {
    const c = taken.get(keyOf(q, r));
    return c?.planId === land.planId && c.date <= due;
  };
  for (let n = 1; n < 30; n++)
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++) {
        const [q, r] = [near.q + a, near.r + b];
        const old = taken.get(keyOf(q, r));
        if (steps(a, b) !== n || (old && old.date <= due)) continue;
        if (!AROUND.some(([i, j]) => own(q + i, r + j))) continue;
        const cell = { planId: land.planId, date, q, r, x: xOf(q, r), y: yOf(r), added: true };
        land.cells = [...land.cells.filter((c) => c !== old), cell].sort((m, k) =>
          m.date < k.date ? -1 : 1,
        );
        taken.set(keyOf(q, r), cell);
        return;
      }
}

/** 现在这张图：格子、每格的状态、每块领地的概况 */
export function survey() {
  const at = new Map();
  for (const land of lands) for (const c of land.cells) at.set(keyOf(c.q, c.r), c);
  const timer = store.timer();
  const islands = store.plans().map((plan, i) => {
    const live = timer.running && timer.planId === plan.id;
    const land = lands[i];
    const finish = finishOf(plan.left, plan.average);
    const days = new Map(plan.days.map((d) => [d.date, d]));
    for (const d of plan.days)
      if ((d.studied || (live && d.date === TODAY)) && !land.cells.some((c) => c.date === d.date))
        addCell(land, d.date, plan.due, at);
    for (const c of land.cells) {
      const day = days.get(c.date);
      c.minutes = day ? minutesOf(day.studied) : 0;
      c.target =
        day?.target ??
        (c.date > plan.due
          ? plan.daily
          : (store.day(c.date).entries.find((e) => e.planId === plan.id)?.target ?? 0));
      c.level = c.date === TODAY ? 0 : levelOf(c.minutes);
      c.stage = stageAt(plan, c.date);
      // past 过去、now 今天、ahead 还没到、spare 照现在的速度用不上、late 期限后还要学、none 不画
      c.kind =
        c.added && !c.minutes && !live
          ? 'none'
          : c.date < TODAY
            ? 'past'
            : c.date === TODAY
              ? 'now'
              : c.date <= plan.due
                ? finish && c.date > finish
                  ? 'spare'
                  : 'ahead'
                : finish && c.date <= finish
                  ? 'late'
                  : 'none';
      c.met = c.target > 0 && c.minutes >= c.target - 0.5;
    }
    const shown = land.cells.filter((c) => c.kind !== 'none');
    return { plan, finish, pace: pace(finish, plan.due), cells: shown };
  });
  for (const [k, c] of at) if (c.kind === 'none') at.delete(k);
  const cells = islands.flatMap((i) => i.cells);
  return { islands, cells, at };
}

/** 一组格子的外框（世界坐标） */
export function boundsOf(cells) {
  const [xs, ys] = [cells.map((c) => c.x), cells.map((c) => c.y)];
  return {
    x0: Math.min(...xs) - 0.5,
    x1: Math.max(...xs) + 0.5,
    y0: Math.min(...ys) - 0.58,
    y1: Math.max(...ys) + 0.58,
  };
}

/** 格子的一句话，状态栏和提示共用 */
export function describe(cell, plan) {
  const head = `${fmt.date(cell.date)} ${fmt.weekdayShort(cell.date)}`;
  const name = store.mode === 'single' ? '' : `　${plan.name}`;
  if (cell.kind === 'late') return `${head}${name}　期限后，照现在的速度还要学到这天`;
  if (cell.kind === 'ahead' || cell.kind === 'spare')
    return `${head}${name}　要学 ${fmt.minutes(cell.target)}${cell.kind === 'spare' ? '　照现在的速度那时已经做完' : ''}`;
  if (!cell.target) return `${head}${name}　休息日，学了 ${fmt.minutes(cell.minutes)}`;
  const gap = cell.target - cell.minutes;
  const tail = cell.minutes < 1 ? '没学' : `已学 ${fmt.hm(cell.minutes)} / ${fmt.hm(cell.target)}`;
  return `${head}${name}　${tail}${gap >= 1 && cell.minutes >= 1 ? `　差 ${fmt.minutes(Math.ceil(gap))}` : ''}`;
}
