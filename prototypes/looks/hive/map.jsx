// 地图：今天页近看，计划页看全图。拖动平移，滚轮缩放，单击选一天，按住 Shift 拖出几天看合计。
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { createChart, ink, NUMBER, sizeCanvas } from './chart.js';
import { TIP, trace } from './hex.js';
import { Callouts } from './stages.jsx';
import { Timer } from './timer.jsx';
import { useDesk, useTick } from './ui.jsx';
import { boundsOf, describe, finishOf, shortDate } from './world.js';

const many = store.mode === 'multi';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 点亮的一片：一个阶段，或者一个月 */
const inZone = (zone, c) => (zone.month ? c.date.startsWith(zone.month) : c.stage === zone.stage);

/** 一块领地里最空的地方，用来放名字 */
function roomiest(cells) {
  const empty = cells.filter((c) => ['ahead', 'spare'].includes(c.kind));
  const list = empty.length > 4 ? empty : cells;
  let best = { score: -1 };
  for (const c of list) {
    const near = list.filter((o) => Math.abs(o.x - c.x) < 3.3 && Math.abs(o.y - c.y) < 1);
    const mid = near.reduce((sum, o) => sum + o.x, 0) / near.length;
    const score = near.length - Math.abs(mid - c.x);
    if (score > best.score) best = { score, x: mid, y: c.y };
  }
  return best;
}

/** 照现在的速度做完的那天插一面小旗 */
function flag(ctx, chart, cell, text) {
  const [x, y, s] = [chart.px(cell.x), chart.py(cell.y), chart.view.s];
  ctx.beginPath();
  trace(ctx, x, y, s - 2);
  ctx.strokeStyle = ink.text;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `12px ${NUMBER}`;
  const w = ctx.measureText(text).width + 14;
  const right = x + w < chart.view.width - 8;
  const top = y - s * TIP - 24;
  ctx.fillStyle = ink.text;
  ctx.fillRect(x - 0.75, top, 1.5, 24);
  ctx.fillRect(right ? x : x - w, top, w, 20);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, (right ? x : x - w) + 7, top + 10.5);
}

/** 计时器里的放大图和地图上今天那一格，用两条切线连起来 */
function beam(chart, hive, box, cell) {
  const view = chart.view;
  const a = {
    x: hive.left - box.left + hive.width / 2,
    y: hive.top - box.top + hive.height / 2,
    w: hive.width * 0.94,
    h: hive.height * 0.94,
  };
  const b = { x: chart.px(cell.x), y: chart.py(cell.y), w: view.s, h: view.s * TIP * 2 };
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const corners = (s) =>
    [
      [0, -0.5],
      [0.5, -0.25],
      [0.5, 0.25],
      [0, 0.5],
      [-0.5, 0.25],
      [-0.5, -0.25],
    ].map(([i, j]) => ({ x: s.x + i * s.w, y: s.y + j * s.h }));
  const side = (list, sign) =>
    list.reduce((m, p) => ((p.x * -dy + p.y * dx) * sign > (m.x * -dy + m.y * dx) * sign ? p : m));
  const [p, q] = [corners(a), corners(b)];
  const [a1, b1, b2, a2] = [side(p, 1), side(q, 1), side(q, -1), side(p, -1)];
  return {
    // 水面上铺一层淡色，到了地上只留两条细线，不改格子的深浅
    fill(ctx) {
      ctx.beginPath();
      for (const c of [a1, b1, b2, a2]) ctx.lineTo(c.x, c.y);
      ctx.fillStyle = ink.now;
      ctx.globalAlpha = 0.14;
      ctx.fill();
      ctx.globalAlpha = 1;
    },
    lines(ctx) {
      ctx.beginPath();
      ctx.moveTo(a1.x, a1.y);
      ctx.lineTo(b1.x, b1.y);
      ctx.moveTo(a2.x, a2.y);
      ctx.lineTo(b2.x, b2.y);
      ctx.strokeStyle = ink.now;
      ctx.lineWidth = 1;
      ctx.stroke();
    },
  };
}

/** 只看得到一部分时，右下角给一张全图 */
function Overview({ chart, world, rect, shown, onMove }) {
  const ref = useRef(null);
  const b = useMemo(() => boundsOf(world.cells), [world]);
  const k = Math.min(132 / (b.x1 - b.x0), 104 / (b.y1 - b.y0));
  const [w, h] = [(b.x1 - b.x0) * k + 12, (b.y1 - b.y0) * k + 12];
  useEffect(() => {
    if (!shown) return;
    const draw = () => {
      const ctx = sizeCanvas(ref.current, w, h);
      ctx.fillStyle = ink.sea;
      ctx.fillRect(0, 0, w, h);
      for (const c of world.cells) {
        if (c.kind === 'late') continue;
        ctx.beginPath();
        trace(ctx, (c.x - b.x0) * k + 6, (c.y - b.y0) * k + 6, k + 0.4);
        ctx.fillStyle =
          c.kind === 'now' ? ink.now : c.level ? ink.level[c.level - 1] : ink.shore[0];
        ctx.fill();
      }
      const v = chart.view;
      ctx.strokeStyle = ink.text;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        (v.x - v.width / 2 / v.s - b.x0) * k + 6,
        (v.y - v.height / 2 / v.s - b.y0) * k + 6,
        (v.width / v.s) * k,
        (v.height / v.s) * k,
      );
    };
    draw();
    return chart.onDraw(draw);
  }, [chart, world, shown, b, k, w, h]);
  const jump = (e) => {
    if (!e.buttons) return;
    const box = ref.current.getBoundingClientRect();
    onMove({
      s: chart.view.s,
      x: (e.clientX - box.left - 6) / k + b.x0,
      y: (e.clientY - box.top - 6) / k + b.y0,
    });
  };
  return (
    <canvas
      ref={ref}
      hidden={!shown}
      className="overview"
      style={{ width: w, height: h, left: rect.width - w - 12, top: rect.height - h - 12 }}
      aria-label="全图"
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        jump(e);
      }}
      onPointerMove={(e) => (e.stopPropagation(), jump(e))}
    />
  );
}

/** 多计划时写在每块领地空处的名字 */
function Names({ world, page, labels }) {
  const desk = useDesk();
  const timer = store.timer();
  const today = store.day(store.today);
  return world.islands.map(({ plan, pace, finish }, i) => {
    const entry = today.entries.find((e) => e.planId === plan.id);
    const running = timer.running && timer.planId === plan.id;
    return (
      <div
        key={plan.id}
        ref={(el) => (labels.current[i] = el)}
        className={`name ${timer.planId === plan.id ? 'sel' : ''}`}
        onDoubleClick={() => desk.toggle(plan.id)}
      >
        <b>{plan.name}</b>
        {page === 'today' ? (
          <span className={running ? 'on' : ''}>
            {!entry.target
              ? entry.studied || running
                ? `已学 ${fmt.hm(entry.studied / 60)}`
                : '今天休息'
              : entry.left > 30
                ? `差 ${fmt.hm(Math.ceil(entry.left / 60))}`
                : '今天学完了'}
          </span>
        ) : (
          <>
            <span>
              {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时
            </span>
            <span>{finish && `${shortDate(finish)}做完，${pace.text}`}</span>
          </>
        )}
      </div>
    );
  });
}

export function MapView({ page, world }) {
  const desk = useDesk();
  const box = useRef(null);
  const [base, top, timerBox, pulse] = [useRef(null), useRef(null), useRef(null), useRef(null)];
  const labels = useRef([]);
  const callouts = useRef([]);
  const [chart, setChart] = useState(null);
  const [rect, setRect] = useState({ width: 0, height: 0 });
  const [cut, setCut] = useState(null);
  const [picked, setPicked] = useState([]);
  const [hover, setHover] = useState(null);
  const [partial, setPartial] = useState(false);
  const touched = useRef(false);
  const shownPage = useRef(null);
  const baseKey = useRef([null]);
  const { zone, setZone } = desk;
  const timer = store.timer();
  const small = rect.width < 720 || rect.height < 600;

  useLayoutEffect(() => {
    const made = createChart(base.current, top.current);
    setChart(made);
    desk.chart.current = made;
    const watch = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      made.resize(width, height);
      setRect({ width, height });
    });
    watch.observe(box.current);
    return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 计时器占住的地方
  useLayoutEffect(() => {
    if (page !== 'today') return setCut(null);
    const el = timerBox.current;
    const measure = () =>
      setCut({ x: -40, y: -40, width: el.offsetWidth + 52, height: el.offsetHeight + 50 });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [page, small]);

  const planId = timer.planId;
  const today = world.cells.find((c) => c.kind === 'now' && c.planId === planId);
  const chosen =
    world.cells.find((c) => c.date === desk.date && c.planId === planId) ??
    (desk.date !== store.today && world.cells.find((c) => c.date === desk.date));
  const all = useMemo(() => {
    const b = boundsOf(world.cells);
    return many ? { ...b, x0: Math.min(0, b.x0), y0: Math.min(-0.6, b.y0) } : b;
  }, [world]);

  /** 这一页默认怎么看 */
  const home = () => {
    const { width, height } = rect;
    if (page === 'today' && !many) {
      const at = chosen || world.cells.findLast((c) => c.date <= store.today);
      const s = Math.max(54, Math.min(90, (width - 300) / 8.2));
      return {
        s,
        // 今天放在计时器右边；右边已经是水面时多露一点地
        x: Math.min(at.x - 150 / s + 0.5, all.x1 + 1.2 - width / 2 / s),
        y: at.y - (small ? 0.2 : -0.1) * 2,
      };
    }
    if (page === 'plans' && !many)
      return chart.frame(all, { x: 250, y: 22, width: width - 274, height: height - 44 });
    return chart.frame(all, { x: 14, y: 12, width: width - 34, height: height - 30 });
  };
  useEffect(() => {
    if (!chart || !rect.width || (page === 'today' && !cut)) return;
    const turned = shownPage.current !== page;
    if (turned) touched.current = false;
    if (!touched.current) chart.moveTo(home(), turned && shownPage.current !== null);
    shownPage.current = page;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, page, rect, cut]);
  desk.home.current = () => {
    touched.current = false;
    chart.moveTo(home(), true);
  };
  desk.zoom.current = (k) => {
    touched.current = true;
    chart.zoomAt(rect.width / 2, rect.height / 2, k);
  };

  // 选中的格子不在眼前就挪过去
  useEffect(() => {
    if (!chart || !chosen || !rect.width) return;
    const [x, y] = [chart.px(chosen.x), chart.py(chosen.y)];
    const inCut = cut && x < cut.x + cut.width && y < cut.y + cut.height;
    if (x > 30 && y > 30 && x < rect.width - 30 && y < rect.height - 30 && !inCut) return;
    touched.current = true;
    const shift = page === 'today' ? 140 / chart.view.s : 0;
    chart.moveTo({ s: chart.view.s, x: chosen.x - shift, y: chosen.y }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desk.date, planId]);

  useEffect(() => chart?.setWorld(world), [chart, world]);
  const overviewShown = partial && page === 'today';
  useEffect(() => {
    if (!chart) return;
    const plans = world.islands;
    // 只有这几样变了才重画底图，悬停、选中只动上层
    const key = [page, world, cut, overviewShown, zone, planId];
    const same = baseKey.current.every((v, i) => v === key[i]);
    baseKey.current = key;
    const link = () => {
      const hive = page === 'today' && timerBox.current?.querySelector('.hive');
      if (!hive || !today) return null;
      const from = hive.getBoundingClientRect();
      return beam(chart, from, box.current.getBoundingClientRect(), today);
    };
    const look = {
      layer: page,
      cutouts: [cut, overviewShown && cornerOf(rect)].filter(Boolean),
      marked: picked.length ? picked : chosen && page === 'today' ? [chosen] : [],
      hover,
      active: (c) => c.planId === planId,
      coast: many ? planId : null,
      zone: zone && page === 'plans' ? (c) => inZone(zone, c) : null,
      staged: !many || page === 'plans',
      water: (ctx) => link()?.fill(ctx),
      land: (ctx) => link()?.lines(ctx),
      over: (ctx) => {
        if (page !== 'plans' || many) return;
        const { plan, finish, cells } = plans[0];
        for (const [i, el] of callouts.current.entries()) {
          if (!el) continue;
          // 每个阶段从左边的说明引一条线到它的地界
          const from = { x: el.offsetWidth + 20, y: el.offsetTop + 46.5 };
          const own = cells.filter((c) => c.stage === i && c.kind !== 'late');
          if (!own.length) continue;
          const near = own.reduce((m, c) => {
            const [x, y] = [chart.px(c.x), chart.py(c.y)];
            // 尽量不从别的阶段上面跨过去
            let d = Math.hypot(x - from.x, y - from.y);
            for (let k = 0.05; k < 1; k += 0.05) {
              const over = chart.hit(from.x + (x - from.x) * k, from.y + (y - from.y) * k);
              if (over && over.stage !== i) d += 40;
            }
            return !m || d < m.d ? { d, x, y } : m;
          }, null);
          const to = { x: near.x - chart.view.s * 0.36, y: near.y };
          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);
          ctx.strokeStyle = ink.sea;
          ctx.lineWidth = 4;
          ctx.stroke();
          ctx.strokeStyle = ink.text;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(to.x, to.y, 3.5, 0, 7);
          ctx.fillStyle = ink.text;
          ctx.fill();
          ctx.strokeStyle = '#fff';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        const end = finish && cells.findLast((c) => c.date <= finish);
        if (end && finish > store.today) flag(ctx, chart, end, `${shortDate(finish)}全部做完`);
        const now = plan.current;
        const next = now && plan.staged && finishOf(now.left, plan.average);
        const stop = next && cells.findLast((c) => c.date <= next);
        if (stop && next > store.today) flag(ctx, chart, stop, `${shortDate(next)}${now.name}做完`);
      },
    };
    chart.setLook(look, same);
  });

  // 名字、脉冲跟着镜头走
  const rooms = useMemo(() => world.islands.map((i) => roomiest(i.cells)), [world]);
  useEffect(() => {
    if (!chart) return;
    const place = () => {
      const v = chart.view;
      labels.current.forEach((el, i) => {
        if (!el) return;
        el.style.transform = `translate(${chart.px(rooms[i].x)}px, ${chart.py(rooms[i].y)}px) translate(-50%, -50%)`;
        el.hidden = v.s > 46;
      });
      if (pulse.current && today) {
        pulse.current.style.transform = `translate(${chart.px(today.x)}px, ${chart.py(today.y)}px)`;
        pulse.current.style.setProperty('--s', `${v.s}px`);
      }
      const fit = Math.min(v.width / (all.x1 - all.x0), v.height / (all.y1 - all.y0));
      setPartial(v.s > fit * 1.12);
    };
    place();
    return chart.onDraw(place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, rooms, today, all]);
  useTick((reason) => {
    // 每秒只更新今天那一格
    if (reason !== 'tick' || !today || !chart) return;
    const next = store.timer();
    // 十秒亮一下，不一直动：一直动显卡会多忙很多
    if (pulse.current && Math.floor(next.studied) % 10 === 0 && !calm.matches)
      pulse.current.animate(
        [
          { opacity: 0.7, scale: 1 },
          { opacity: 0, scale: 1.45 },
        ],
        { duration: 1100, easing: 'ease-out' },
      );
    const before = today.minutes;
    today.minutes = next.studied / 60;
    if (Math.floor(before * 4) !== Math.floor(today.minutes * 4)) chart.redraw(true);
  });

  // ---------- 鼠标 ----------
  const at = (e) => {
    const r = box.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const hit = (e) => chart.hit(...at(e));
  const down = (e) => {
    if (e.button === 2 || e.target.closest('.timer, .callouts, button')) return;
    const el = box.current;
    el.setPointerCapture(e.pointerId);
    const brush = e.shiftKey && e.button === 0;
    const first = hit(e);
    let [x, y, moved] = [e.clientX, e.clientY, false];
    const list = new Set(brush && first ? [first] : []);
    if (brush) setPicked([...list]);
    const move = (m) => {
      if (!moved && Math.hypot(m.clientX - x, m.clientY - y) < 4) return;
      moved = true;
      if (brush) {
        const c = hit(m);
        if (c && !list.has(c)) setPicked([...list.add(c)]);
        return;
      }
      el.classList.add('panning');
      touched.current = true;
      chart.pan(m.clientX - x, m.clientY - y);
      [x, y] = [m.clientX, m.clientY];
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.classList.remove('panning');
      if (moved || brush) return;
      setPicked([]);
      // 别的领地：先切过去，再点才是选那一天
      if (first && first.planId !== planId) store.select(first.planId);
      else if (first) desk.setDate(first.date);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  useEffect(() => {
    // 滚轮要拦住默认动作，React 的 onWheel 拦不了
    const el = box.current;
    const wheel = (e) => {
      if (!chart || e.target.closest('.digits')) return;
      e.preventDefault();
      touched.current = true;
      const r = el.getBoundingClientRect();
      chart.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0014));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [chart]);
  useEffect(() => {
    desk.note(
      picked.length > 1
        ? sumOf(picked)
        : hover
          ? describe(hover, store.plan(hover.planId))
          : chosen && desk.date !== store.today
            ? describe(chosen, store.plan(chosen.planId))
            : '',
      picked.length > 1,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover, picked, chosen]);
  desk.clearPick.current = () => {
    if (!picked.length && !zone) return false;
    setPicked([]);
    setZone(null);
    return true;
  };

  return (
    <div
      ref={box}
      className={`map ${page}`}
      onPointerDown={down}
      onPointerMove={(e) => {
        if (!chart || e.buttons) return;
        const c = e.target.closest('.timer, .callouts, .overview') ? null : hit(e);
        if (c !== hover) setHover(c);
      }}
      onPointerLeave={() => setHover(null)}
      onDoubleClick={(e) => {
        const c = e.target.closest('.timer, .callouts, .name, .overview') ? null : hit(e);
        if (!c) return;
        if (page === 'plans') return desk.go('today', c.date, c.planId);
        if (c.kind === 'now') return desk.toggle(c.planId);
        touched.current = true;
        chart.moveTo({ s: Math.max(72, chart.view.s), x: c.x - 120 / 72, y: c.y }, true);
      }}
      onContextMenu={(e) => {
        const c = e.target.closest('.timer, .callouts, .overview') ? null : hit(e);
        if (!c) return e.preventDefault();
        desk.cellMenu(e, c);
      }}
    >
      <canvas ref={base} />
      <canvas ref={top} />
      {today && timer.running && page === 'today' && (
        <svg ref={pulse} className="pulse" viewBox="-10 -11.55 20 23.1" aria-hidden="true">
          <path d="M0 -5.77L5 -2.89V2.89L0 5.77L-5 2.89V-2.89Z" />
        </svg>
      )}
      {many && <Names world={world} page={page} labels={labels} />}
      {page === 'plans' && !many && (
        <Callouts refs={callouts} world={world} zone={zone} setZone={setZone} small={small} />
      )}
      {chart && rect.width > 0 && (
        <Overview
          chart={chart}
          world={world}
          rect={rect}
          shown={overviewShown}
          onMove={(next) => {
            touched.current = true;
            chart.moveTo(next, false);
          }}
        />
      )}
      {page === 'today' && (
        <div ref={timerBox} className="corner">
          <Timer small={small} />
        </div>
      )}
    </div>
  );
}

/** 小地图占住的右下角 */
const cornerOf = ({ width, height }) => ({
  x: width - 158,
  y: height - 136,
  width: 200,
  height: 200,
});

function sumOf(cells) {
  const past = cells.filter((c) => c.date <= store.today);
  const days = new Set(cells.map((c) => c.date)).size;
  const minutes = past.reduce((sum, c) => sum + c.minutes, 0);
  const target = cells.reduce((sum, c) => sum + c.target, 0);
  return `选中 ${days} 天　已学 ${fmt.minutes(minutes)}　目标 ${fmt.minutes(target)}`;
}
