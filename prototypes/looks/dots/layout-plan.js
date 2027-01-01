// 计划：同一批点按量码起来，从下往上填。单计划一座是一个阶段，一行 5 小时；多计划一座是一个计划，一行是一周的量
import { store, TODAY } from '../store.js';
import { C, sizeOf } from './dots.js';
import { ahead, fills, need, QUARTER, sequence } from './model.js';
import { studiedDots } from './layout-today.js';

const multi = store.mode === 'multi';
const PER = 20; // 单计划一行 20 个点
const HOUR = 4; // 每 4 个点（1 小时）留一道缝

const HOT_BASE = [196, 66, 28];
const running = (planId) => {
  const t = store.timer();
  return (t.otherRunning?.id ?? (t.running ? t.planId : null)) === planId;
};

/** 一个阶段的点：学过的在前，还要学的在后 */
function stageDots(plan, stage, rest, active) {
  const days = stage.start
    ? plan.days.filter((d) => d.date >= stage.start && d.date <= (stage.end ?? TODAY))
    : [];
  const done = sequence(days);
  const dots = done.map(({ date, i, f }, n) => {
    const hot = n === done.length - 1 && date === TODAY && running(plan.id);
    const color =
      date === TODAY ? C.white : stage.state === 'done' || (multi && !active) ? C.old : C.lit;
    return {
      k: `${plan.id}:${date}:${i}`,
      c: hot ? C.hot : color,
      b: hot ? HOT_BASE : C.need,
      f: hot ? Math.max(0.05, f) : f,
      m: { kind: 'studied', planId: plan.id, date, i },
    };
  });
  const total = Math.ceil(stage.estimate / QUARTER);
  const used = studiedDots(
    plan.id,
    TODAY,
    plan.days.find((d) => d.date === TODAY)?.studied ?? 0,
  ).length;
  for (const { date, n } of rest.filter((r) => r.stageId === stage.id))
    for (let i = 0; i < n && dots.length < total; i += 1) {
      const late = date > plan.due;
      dots.push({
        k: `${plan.id}:${date}:${date === TODAY ? used + i : i}`,
        c: late ? C.hole : date === TODAY ? C.add : multi && active ? C.next : C.need,
        ring: late,
        m: {
          kind: late ? 'late' : 'ahead',
          planId: plan.id,
          date,
          stage: plan.staged ? stage.name : '',
        },
      });
    }
  return { dots, total };
}

const WIDE = multi ? 1 : 2; // 最近 14 天里，一天并排放几个点
const tallest = (plan) =>
  Math.max(...plan.recent.map((it) => Math.max(need(it.target), fills(it.studied).length + 1)));

/** 最近 14 天：一天一堆，从下往上码。各计划的点一样大，才能比 */
function recent(plan, rect, { step, pitch }, active) {
  const d = sizeOf(pitch, 0.74);
  return plan.recent.flatMap((it, n) => {
    const studied = studiedDots(plan.id, it.date, it.studied);
    return Array.from({ length: Math.max(studied.length, need(it.target)) }, (_, i) => {
      const dot = studied[i];
      const color = it.date === TODAY ? C.white : multi && !active ? C.old : C.lit;
      return {
        k: `r:${plan.id}:${it.date}:${i}`,
        x: rect.left + n * step + ((i % WIDE) + 0.5) * pitch,
        y: rect.bottom - (Math.floor(i / WIDE) + 0.5) * pitch,
        d: dot || it.date === TODAY ? d : Math.max(2, Math.round(d * 0.4)),
        ...(dot
          ? { c: dot.hot ? C.hot : color, b: dot.hot ? HOT_BASE : C.need, f: dot.f }
          : { c: it.date === TODAY ? C.need : C.hole }),
        m: dot
          ? { kind: 'studied', planId: plan.id, date: it.date, i }
          : {
              kind: it.date === TODAY ? 'today' : 'missed',
              planId: plan.id,
              date: it.date,
              left: it.target - it.studied / 60,
            },
      };
    });
  });
}

export function layout(ui, rectOf) {
  const plans = store.plans();
  const active = multi ? store.timer().planId : plans[0].id;
  // 每一座：{ rect, per, groups: 从下往上的各段 }
  const towers = plans.flatMap((plan) => {
    const rest = ahead(plan);
    const parts = plan.stages.map((stage) => ({
      stage,
      ...stageDots(plan, stage, rest, plan.id === active),
    }));
    return multi
      ? [
          {
            plan,
            rect: rectOf(`tower-${plan.id}`),
            per: need(plan.daily) * plan.weekdays.length,
            parts,
          },
        ]
      : parts.map((part) => ({
          plan,
          rect: rectOf(`tower-${part.stage.id}`),
          per: PER,
          parts: [part],
          stage: part.stage,
        }));
  });
  // 超出预估的另起一行，中间空一行；阶段之间也空一行
  for (const t of towers) {
    let row = 0;
    t.spots = t.parts.flatMap(({ dots, total }) => {
      const over = !multi && dots.length > total;
      const spots = dots.map((dot, n) => {
        const out = over && n >= total;
        const at = out ? n - total : n;
        return {
          dot,
          col: at % t.per,
          row: row + Math.floor(at / t.per) + (out ? Math.ceil(total / t.per) + 1 : 0),
        };
      });
      row = Math.max(row, ...spots.map((s) => s.row + 1)) + 1;
      return spots;
    });
    t.rows = row - 1;
  }
  const rows = Math.max(...towers.map((t) => t.rows));
  const gapOf = (p) => (multi ? 0 : Math.max(2, Math.round(p * 0.45)));
  let pitch = 16;
  const fits = (p) =>
    towers.every((t) => t.per * p + (t.per / HOUR - 1) * gapOf(p) <= t.rect.width) &&
    rows * p <= towers[0].rect.height;
  while (pitch > 3 && !fits(pitch)) pitch -= 1;
  let line = pitch;
  while (multi && line < pitch * 1.5 && rows * (line + 1) <= towers[0].rect.height) line += 1;
  const d = sizeOf(pitch, multi ? 0.76 : 0.72);
  const gap = gapOf(pitch);
  const dots = towers.flatMap((t) =>
    t.spots.map(({ dot, col, row }) => ({
      ...dot,
      d,
      x: t.rect.left + (col + 0.5) * pitch + Math.floor(col / HOUR) * gap,
      y: t.rect.bottom - (row + 0.5) * line,
    })),
  );
  const boxes = plans.map((plan) => rectOf(`recent-${plan.id}`));
  const step = Math.min(multi ? 20 : 30, ...boxes.map((r) => Math.floor(r.width / 14)));
  const high = Math.ceil(Math.max(...plans.map(tallest)) / WIDE);
  const size = {
    step,
    pitch: Math.min(Math.floor((step - 1) / WIDE), Math.floor(boxes[0].height / high)),
  };
  return [
    { dots },
    ...plans.map((plan, i) => ({ dots: recent(plan, boxes[i], size, plan.id === active) })),
  ];
}

/** 方向键在各计划之间走 */
export function step(by) {
  if (!multi) return;
  const ids = store.plans().map((p) => p.id);
  const next = ids[ids.indexOf(store.timer().planId) + by];
  if (next) store.select(next);
}
