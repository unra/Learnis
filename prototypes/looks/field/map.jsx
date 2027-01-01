// 地图：画布在下面，标注和选中的亮边在上面。平时不重画，计时中只补画今天那一垄。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Compass, Crosshair, Maximize, Minus, Plus } from 'lucide-react';
import { fmt, store } from '../store.js';
import { createLand } from './gl.js';
import { basin, rowState, rowTitle, stageSpans } from './land.js';
import { beds, dayY, farm, grid } from './plots.js';
import { atDay, between, keepInside, miniOf, nearDay, toScreen, toWorld, whole } from './camera.js';
import { Icon, pick, preview } from './ui.jsx';
import { Labels, outline, reach } from './labels.jsx';

const single = store.mode === 'single';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const CELL = { zoom: 1.7, band: 11.5 };

/** 每页对应的地。流域的树多，算一次要 0.1 秒，阶段没变就留着，只刷新每垄的状态 */
let kept = null;
function makeLand(page, month, size) {
  if (page === 'calendar') {
    const m = store.month(...month);
    const weeks = Math.ceil((m.offset + m.days.length) / 7);
    return grid(
      store.plans(),
      m,
      [size.width / 7 / CELL.zoom, size.height / weeks / CELL.zoom],
      CELL.band,
    );
  }
  if (!single && page === 'plans') {
    const plans = store.plans();
    return farm(plans, plans, size.width / size.height);
  }
  const plans = store.plans();
  const key = JSON.stringify(single ? stageSpans(plans[0]) : 0);
  if (kept?.key === key)
    for (const r of kept.rows) Object.assign(r, rowState(r.planId, r.date, r.ripen));
  else kept = { ...(single ? basin(plans[0]) : beds(plans)), key };
  return { ...kept };
}
const home = (land, page, date, size) =>
  land.kind === 'grid'
    ? {
        ...size,
        x: size.width / 2 / CELL.zoom,
        y: size.height / 2 / CELL.zoom,
        zoom: CELL.zoom,
        angle: 0,
      }
    : land.kind === 'beds'
      ? atDay(land, date, size)
      : land.kind === 'farm'
        ? whole(land, size, [14, 14])
        : page === 'today'
          ? nearDay(land, date, size)
          : whole(land, size, [22, 40]);

/** 这一天已经在画面里就不用挪镜头 */
function onScreen(land, cam, date) {
  if (!cam || land.kind === 'farm') return true;
  const rows = land.rows.filter((r) => r.date === date);
  const points =
    land.kind === 'beds'
      ? [land.beds[0].point(0, dayY(date) + 7)]
      : rows.flatMap((r) => [r.point(0, 0), r.point(150, 0)]);
  return points.every((p) => {
    const [x, y] = toScreen(cam, p);
    return x > 0 && x < cam.width && y > 90 && y < cam.height - 24;
  });
}

/** 屏幕上的点落在哪一垄 */
function rowAt(land, p) {
  const hit = (r) => {
    r.hull ??= outline(r, 0, reach(r));
    let inside = false;
    for (let i = 0, j = r.hull.length - 1; i < r.hull.length; j = i++) {
      const [[a, b], [c, d]] = [r.hull[i], r.hull[j]];
      if (b > p[1] !== d > p[1] && p[0] < ((c - a) * (p[1] - b)) / (d - b) + a) inside = !inside;
    }
    return inside;
  };
  return land.rows.find(hit) ?? land.rests?.find(hit) ?? null;
}

export function MapView({ page, month, date, picked, version, fly, on }) {
  const box = useRef(null);
  const canvas = useRef(null);
  const mini = useRef(null);
  const gl = useRef(null);
  const [size, setSize] = useState(null);
  const [land, setLand] = useState(null);
  const [cam, setCam] = useState(null);
  const [hover, setHover] = useState(null);
  const [, move] = useState(0); // 犁往前走了
  const now = useRef({});
  now.current = { land, cam, size, page, date };
  const flight = useRef(0);

  // 画布跟着区域大小走
  useLayoutEffect(() => {
    const fit = () => setSize({ width: box.current.clientWidth, height: box.current.clientHeight });
    const watch = new ResizeObserver(fit);
    watch.observe(box.current);
    fit();
    gl.current = createLand(canvas.current);
    const lost = (e) => e.preventDefault();
    const back = () => {
      gl.current = createLand(canvas.current);
      setLand((v) => v && { ...v });
    };
    canvas.current.addEventListener('webglcontextlost', lost);
    canvas.current.addEventListener('webglcontextrestored', back);
    return () => watch.disconnect();
  }, []);

  const go = useCallback((to, instant) => {
    cancelAnimationFrame(flight.current);
    const from = now.current.cam;
    if (!from || instant || calm.matches) return setCam(to);
    const began = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - began) / 420);
      setCam(between(from, to, t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2));
      if (t < 1) flight.current = requestAnimationFrame(step);
    };
    step();
  }, []);

  // 换页、换月、数据变了：重新排地
  const last = useRef({});
  useLayoutEffect(() => {
    if (!size?.width) return;
    const was = last.current;
    const { cam: c } = now.current;
    const resized = was.size !== size;
    // 流域和并排的地不随窗口变，只改大小时不用重排
    const keep = was.page === page && was.version === version && /basin|beds/.test(was.land?.kind);
    const next = keep ? was.land : makeLand(page, month, size);
    if (!keep) {
      gl.current?.build(next);
      setLand(next);
      setHover(null);
    }
    const same = was.land?.kind === next.kind;
    if (!same || next.kind === 'grid') setCam(home(next, page, date, size));
    else if (was.page !== page || (was.date !== date && !onScreen(next, c, date)))
      go(home(next, page, date, size));
    else if (resized && c) {
      // 看的还是默认位置就跟着窗口重新摆，自己挪过的只改大小
      const at = home(next, page, was.date, c);
      const moved = Math.hypot(at.x - c.x, at.y - c.y) > 2 || Math.abs(at.zoom - c.zoom) > 0.01;
      setCam(moved ? { ...c, ...size } : home(next, page, date, size));
    }
    if (!same && was.land && !calm.matches)
      canvas.current.animate([{ opacity: 0.2 }, { opacity: 1 }], 180);
    last.current = { page, version, date, size, land: next };
    // eslint-disable-next-line
  }, [page, month[0], month[1], date, version, size]);

  // 外面要求飞到某处（阶段、整片、今天）
  useEffect(() => {
    const { land: l, size: s } = now.current;
    if (!fly || !l || !s) return;
    if (fly.to === 'all') return go(whole(l, s, [22, 40]));
    if (fly.to === 'home') return go(home(l, page, date, s));
    const rows = l.rows.filter((r) => r.stage?.id === fly.to);
    if (!rows.length) return;
    const points = rows.flatMap((r) => [r.point(0, 0), r.point(180, 0)]);
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    go(
      whole(
        { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] },
        s,
        [60, 46],
      ),
    );
    // eslint-disable-next-line
  }, [fly]);

  // 整张画一次；小地图也趁这时画好存成一张图
  useLayoutEffect(() => {
    const g = gl.current;
    if (!g || !land || !cam) return;
    const ratio = Math.min(2, devicePixelRatio);
    const [w, h] = [Math.round(cam.width * ratio), Math.round(cam.height * ratio)];
    if (canvas.current.width !== w || canvas.current.height !== h)
      Object.assign(canvas.current, { width: w, height: h });
    const m = mini.current;
    if (m && m.land !== land) {
      m.land = land;
      const s = { width: m.clientWidth, height: m.clientHeight };
      Object.assign(m, { width: s.width * ratio, height: s.height * ratio });
      g.draw({ ...whole(land, s, [3, 3]), width: cam.width, height: cam.height });
      m.getContext('2d').drawImage(
        canvas.current,
        (w - m.width) / 2,
        (h - m.height) / 2,
        m.width,
        m.height,
        0,
        0,
        m.width,
        m.height,
      );
    }
    g.draw(cam);
  }, [land, cam]);

  // 走动：犁挪了看得出的一点，才补画今天那几垄所在的一小块
  useEffect(() => {
    let last = '';
    const step = () => {
      const { land: l, cam: c } = now.current;
      if (document.hidden || !l || !c || (l.kind !== 'basin' && l.kind !== 'beds')) return;
      const rows = l.rows.filter((r) => r.live);
      const at = (r) => rowState(r.planId, r.date, r.ripen).done + preview.of(r.planId) / 60;
      const mark = rows.map((r) => Math.round(Math.max(0, at(r)) * c.zoom * 2)).join();
      if (mark === last) return;
      const first = !last;
      last = mark;
      if (first) return;
      for (const r of rows) {
        Object.assign(r, rowState(r.planId, r.date, r.ripen), {
          done: Math.max(0, at(r)),
          hull: null,
        });
        if (r.state === 2 && r.done < r.goal) r.state = 4;
      }
      gl.current?.patch(rows);
      const p = rows
        .flatMap((r) => outline(r, -3, Math.max(r.goal, r.done) + 12))
        .map((q) => toScreen(c, q));
      const [x, y] = [
        Math.max(0, Math.min(...p.map((q) => q[0])) - 8),
        Math.max(0, Math.min(...p.map((q) => q[1])) - 8),
      ];
      const [x1, y1] = [
        Math.min(c.width, Math.max(...p.map((q) => q[0])) + 8),
        Math.min(c.height, Math.max(...p.map((q) => q[1])) + 8),
      ];
      if (x1 > x && y1 > y) gl.current?.draw(c, [x, y, x1 - x, y1 - y]);
      move((n) => n + 1);
    };
    const off = store.on((reason) => reason === 'tick' && step());
    preview.fns.add(step);
    document.addEventListener('visibilitychange', step);
    return () => {
      off();
      preview.fns.delete(step);
      document.removeEventListener('visibilitychange', step);
    };
  }, []);

  // ---------- 鼠标 ----------
  const local = (e) => {
    const r = box.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const press = useRef(null);
  const fixed = land?.kind === 'grid';
  const find = (e) => {
    if (fixed) {
      const [x, y] = toWorld(cam, local(e));
      const c = land.cells.find(
        (v) =>
          x >= v.x &&
          x < v.x + size.width / 7 / CELL.zoom &&
          y >= v.y &&
          y < v.y + size.height / land.weeks / CELL.zoom,
      );
      return c ? { date: c.date, cell: c } : null;
    }
    return rowAt(land, toWorld(cam, local(e)));
  };
  const down = (e) => {
    if (e.button > 1 || !cam) return;
    cancelAnimationFrame(flight.current);
    press.current = { x: e.clientX, y: e.clientY, cam, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const drag = (e) => {
    const p = press.current;
    if (!p) {
      if (!cam || !land) return;
      const row = find(e);
      if (row?.date !== hover?.date || row?.planId !== hover?.planId) {
        setHover(row);
        on.hover(row);
      }
      return;
    }
    const [dx, dy] = [e.clientX - p.x, e.clientY - p.y];
    if (!p.moved && Math.hypot(dx, dy) < 4) return;
    p.moved = true;
    if (fixed) return;
    const [x, y] = toWorld(p.cam, [p.cam.width / 2 - dx, p.cam.height / 2 - dy]);
    setCam(keepInside({ ...p.cam, x, y }, land));
  };
  const up = (e) => {
    const p = press.current;
    press.current = null;
    if (p && !p.moved && e.type === 'pointerup') on.pick(find(e));
  };
  const zoomAt = (k, at) => {
    if (fixed || !cam) return;
    cancelAnimationFrame(flight.current);
    const next = keepInside({ ...cam, zoom: cam.zoom * k }, land);
    const [a, b] = [toWorld(cam, at), toWorld(next, at)];
    setCam(keepInside({ ...next, x: next.x + a[0] - b[0], y: next.y + a[1] - b[1] }, land));
  };
  const wheel = useRef(null);
  wheel.current = (e) => {
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.0014), local(e));
  };
  useEffect(() => {
    const el = box.current;
    const fn = (e) => wheel.current(e);
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, []);
  const middle = size && [size.width / 2, size.height / 2];
  const free = land && !fixed;

  return (
    <div
      ref={box}
      className="map"
      data-kind={land?.kind}
      onPointerDown={down}
      onPointerMove={drag}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={() => {
        setHover(null);
        on.hover(null);
      }}
      onDoubleClick={(e) => cam && on.open(find(e))}
      onContextMenu={(e) => cam && on.menu(e, find(e))}
    >
      <canvas ref={canvas} />
      {land && cam && <Labels {...{ land, cam, size, page, date, picked, hover, on }} />}
      {land?.kind === 'basin' && page === 'today' && cam?.zoom > 1.7 && (
        <MiniMap
          canvas={mini}
          land={land}
          cam={cam}
          go={(p) => go(keepInside({ ...cam, x: p[0], y: p[1] }, land), true)}
        />
      )}
      {free && (
        <div
          className="tools"
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {land.kind === 'basin' && cam?.angle !== 0 && (
            <button
              className="icon"
              aria-label="转回上北下南"
              data-tip="转回上北下南"
              onClick={() => go({ ...cam, angle: 0 })}
            >
              <Compass
                size={16}
                strokeWidth={1.75}
                style={{ transform: `rotate(${cam.angle - Math.PI / 4}rad)` }}
              />
            </button>
          )}
          <Icon as={Plus} tip="放大" onClick={() => zoomAt(1.4, middle)} />
          <Icon as={Minus} tip="缩小" onClick={() => zoomAt(1 / 1.4, middle)} />
          {land.kind !== 'beds' && (
            <Icon as={Maximize} tip="看整片" onClick={() => go(whole(land, size, [22, 40]))} />
          )}
          <Icon
            as={Crosshair}
            tip={page === 'today' ? '回到这一天' : '恢复原来的位置'}
            onClick={() => go(home(land, page, date, size))}
          />
        </div>
      )}
      {free && cam && <Scale kind={land.kind} zoom={cam.zoom} />}
    </div>
  );
}

/** 比例尺：垄长就是时间；按总时长分地时，面积是时间 */
function Scale({ kind, zoom }) {
  if (kind === 'farm')
    return (
      <div className="scale area">
        <i style={{ width: 28 * zoom, height: 28 * zoom }} />1 小时
      </div>
    );
  const minutes = [5, 15, 30, 60, 120].find((m) => m * zoom > 46) ?? 300;
  return (
    <div className="scale" data-kind={kind}>
      <i style={{ width: minutes * zoom }} />
      {fmt.minutes(minutes)}
    </div>
  );
}

/** 整个流域的小图，框出现在看的地方，点哪儿去哪儿 */
function MiniMap({ canvas, land, cam, go }) {
  const size = miniOf(cam);
  const view = whole(land, size, [3, 3]);
  const frame = [
    [0, 0],
    [cam.width, 0],
    [cam.width, cam.height],
    [0, cam.height],
  ].map((p) => toScreen(view, toWorld(cam, p)));
  const jump = (e) => {
    e.stopPropagation();
    if (e.type === 'pointermove' && !e.buttons) return;
    const r = e.currentTarget.getBoundingClientRect();
    go(toWorld(view, [e.clientX - r.left, e.clientY - r.top]));
  };
  return (
    <div
      className="mini"
      onPointerDown={jump}
      onPointerMove={jump}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <canvas ref={canvas} style={size} />
      <svg {...size}>
        <path d={`M${frame.map((p) => p.map((v) => v.toFixed(1))).join('L')}Z`} />
      </svg>
    </div>
  );
}
export const describe = (row) => {
  if (!row) return '';
  const day = store.day(row.date);
  const title = rowTitle(row);
  const e = row.planId ? pick(day, row.planId) : null;
  const [studied, target] = e ? [e.studied, e.target] : [day.studied, day.target];
  const name = !single && e ? `${e.plan.name}　` : '';
  if (!target && !studied) return `${title}　${name}休息日`;
  const goal = target ? `目标 ${fmt.minutes(target)}` : '没有安排';
  return `${title}　${name}${row.date > store.today ? goal : `学了 ${fmt.seconds(studied)}，${goal}`}`;
};
