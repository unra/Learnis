// 中间的太空：单计划是一颗从窗口底边升起来的大星球，多计划是大小按总时长排的一组。
// 露出多少由今天学了多少定：没学时只露一截，学够就整颗升起来。
import { useEffect, useRef, useState } from 'react';
import { diffDays, fmt, store } from '../store.js';
import { Minute } from './deck.jsx';
import { facing, globe, locate, sheet } from './paint.js';
import { Button, Icon, Px, openMenu, set, snap, tipAt, ui, useData, useSize } from './ui.jsx';
import { addSessionPop } from './side.jsx';
import { dayAt, dayIn, finishDate, worldOf } from './world.js';

const multi = store.mode === 'multi';
const TILT = 1.45; // 最多看到两极

/** 今天学了几成：0–1；休息日是 null */
const doneToday = (planId) => {
  const e = store.day(store.today).entries.find((it) => it.planId === planId);
  return e?.target ? Math.min(1, e.studied / 60 / e.target) : null;
};

/** 画在一张画布上的几颗球：balls 是 [{ id, cx, cy, view }]，单位都是块 */
function Globes({ w, h, block, balls, turn, onPick, onOpen, onMenu, cursor }) {
  const canvas = useRef(null);
  const hit = useRef(null);
  const drag = useRef(null);
  const size = snap(block);
  const t = store.timer();

  useEffect(() => {
    const out = sheet(canvas.current, w, h);
    out.hit = hit.current = new Int32Array(w * h);
    for (const ball of balls) {
      const day = ui.date === store.today ? null : dayIn(worldOf(ball.id), ui.date);
      globe(out, worldOf(ball.id), {
        ...ball,
        tag: ball.id,
        mark: day && day.to > day.from ? [day.from, day.to] : null,
      });
    }
    out.show();
  });

  const find = (e) => {
    const box = canvas.current.getBoundingClientRect();
    const x = Math.floor((e.clientX - box.left) / size);
    const y = Math.floor((e.clientY - box.top) / size);
    const value = x >= 0 && y >= 0 && x < w && y < h ? hit.current[y * w + x] : 0;
    if (!value) return null;
    const id = value >> 20;
    return { id, k: (value & 0xfffff) - 1, day: dayAt(worldOf(id), (value & 0xfffff) - 1) };
  };
  const move = (e) => {
    const d = drag.current;
    if (d) {
      const [dx, dy] = [e.clientX - d.x, e.clientY - d.y];
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      tipAt(null);
      const R = (worldOf(d.ball.id).N / 2) * size;
      turn(d.ball.id, {
        lon: d.ball.view.lon - dx / R,
        tilt: Math.max(-TILT, Math.min(TILT, d.ball.view.tilt + dy / R)),
      });
      return;
    }
    const at = find(e);
    canvas.current.style.cursor = at ? cursor : '';
    const name = at && multi ? `${store.plan(at.id).name}，` : '';
    tipAt(
      at?.day
        ? `${name}${fmt.dayName(at.day.date)}学了 ${fmt.minutes(at.day.to - at.day.from)}`
        : at
          ? `${name}还没学到`
          : null,
      e.clientX,
      e.clientY,
    );
  };
  const live = balls.find((b) => b.id === t.planId);
  const spot = t.running && live && locate(worldOf(live.id), live, worldOf(live.id).lit);
  return (
    <div className="globes" style={{ width: w * size, height: h * size }}>
      <canvas
        ref={canvas}
        style={{ width: w * size, height: h * size }}
        onPointerMove={move}
        onPointerLeave={() => tipAt(null)}
        onPointerDown={(e) => {
          const at = e.button ? null : find(e);
          if (!at) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const ball = balls.find((b) => b.id === at.id);
          drag.current = { ball, at, x: e.clientX, y: e.clientY };
          e.currentTarget.style.cursor = 'var(--fist, grabbing)';
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          e.currentTarget.style.cursor = cursor;
          if (d && !d.moved) onPick(d.at, e);
        }}
        onDoubleClick={(e) => {
          const at = find(e);
          if (at) onOpen(at);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const at = find(e);
          if (at) onMenu(e, at);
        }}
      />
      {spot && spot[0] >= 0 && spot[0] < w && spot[1] >= 0 && spot[1] < h && (
        <Minute size={block} style={{ left: spot[0] * size, top: spot[1] * size }} />
      )}
    </div>
  );
}

/** 用户转过的角度；换一天、点「转回现在」时作废 */
function useTurn() {
  const [turned, setTurned] = useState({});
  return [
    turned.date === ui.date ? turned.views : {},
    (id, view, date = ui.date) =>
      setTurned((was) => ({
        date,
        views: { ...(was.date === ui.date ? was.views : {}), [id]: view },
      })),
    () => setTurned({}),
  ];
}
/** 换了朝向时很快转过去；拖着转时直接跟手 */
function useGlide(goal, direct) {
  const at = useRef(goal);
  const [view, setView] = useState(goal);
  useEffect(() => {
    const from = at.current;
    const far = Math.abs(goal.lon - from.lon) + Math.abs(goal.tilt - from.tilt) > 0.05;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const around = 2 * Math.PI;
    const turn = goal.lon - from.lon - Math.round((goal.lon - from.lon) / around) * around;
    const start = performance.now();
    let frame;
    const step = (now) => {
      const t = direct || still || !far ? 1 : Math.min(1, Math.max(0, now - start) / 180);
      const ease = 1 - (1 - t) ** 2;
      at.current =
        t === 1
          ? goal
          : { lon: from.lon + turn * ease, tilt: from.tilt + (goal.tilt - from.tilt) * ease };
      setView(at.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只看朝向的数值有没有变
  }, [goal.lon, goal.tilt, direct]);
  return direct ? goal : view;
}
const dayMenu = (e, at, extra = []) =>
  openMenu(e, [
    ...extra,
    ['打开这天', at.day ? () => set({ date: at.day.date }) : null],
    [
      '补录',
      at.day
        ? () => {
            const anchor = {
              getBoundingClientRect: () => ({ left: e.clientX, bottom: e.clientY }),
            };
            addSessionPop({ currentTarget: anchor }, at.day.date);
          }
        : null,
    ],
  ]);

// ---------- 单计划 ----------
/** 哪个块大小能让星球又大又露得出来 */
const BLOCKS = [12, 10, 8, 6, 5, 4];

export function SingleSpace() {
  useData();
  const box = useRef(null);
  const size = useSize(box);
  return (
    <div className="space night" ref={box}>
      {size && <Single width={size[0]} height={size[1]} />}
    </div>
  );
}
function Single({ width, height }) {
  const { planId } = store.timer();
  const world = worldOf(planId);
  const { N } = world;
  const [turned, turn, reset] = useTurn();
  const [direct, setDirect] = useState(false); // 正跟着手转
  const block = BLOCKS.find((b) => N * b <= height * 1.5 && N * b <= width * 1.02) ?? 4;
  const w = Math.ceil(width / snap(block));
  const h = Math.ceil(height / snap(block));
  const most = Math.min(N, h - 3);
  const shown = Math.round(N * 0.5 + (most - N * 0.5) * (doneToday(planId) ?? 0));
  const day = ui.date === store.today ? null : dayIn(world, ui.date);
  const view = useGlide(
    turned[planId] ?? facing(world, shown, day?.to > day?.from ? day.from : world.lit),
    direct && planId in turned,
  );
  // 星球让开左上的阶段列表：列表最下面那一行的高度上，球的左边要在文字右边
  const cy = h - shown + N / 2;
  const foot = (72 + world.stages.length * 56) / snap(block);
  const half = Math.sqrt(Math.max(0, (N / 2) ** 2 - Math.max(0, cy - foot) ** 2));
  const clear = (innerWidth < 1120 ? 212 : 244) / snap(block) + half;
  const cx = Math.round(Math.max(w * 0.63, Math.min(w * 0.8, clear))) + (N % 2) / 2;
  return (
    <>
      <Globes
        w={w}
        h={h}
        block={block}
        balls={[{ id: planId, cx, cy, view }]}
        turn={(id, next) => {
          setDirect(true);
          turn(id, next);
        }}
        cursor="var(--hand, grab)"
        onPick={(at) => {
          if (!at.day) return;
          turn(planId, view, at.day.date); // 就在眼前，不用再转
          set({ date: at.day.date });
        }}
        onOpen={() => {}}
        onMenu={(e, at) => dayMenu(e, at)}
      />
      <Stages
        world={world}
        look={(k) => {
          setDirect(false);
          turn(planId, facing(world, N * 0.6, k));
        }}
        turned={planId in turned}
        reset={() => {
          setDirect(false);
          reset();
        }}
      />
    </>
  );
}

/** 左上角：计划走到哪一段 */
function Stages({ world, look, turned, reset }) {
  const { plan, stages } = world;
  /** 照现在的速度哪天做完，和期限差几天 */
  const finish = (left, due) => {
    const date = finishDate(plan, left);
    if (!date) return '最近没学，算不出哪天做完';
    const late = due ? diffDays(due, date) : 0;
    const gap = late ? `，${late > 0 ? '晚' : '早'} ${Math.abs(late)} 天` : '';
    return `照现在的速度\n${fmt.date(date)}做完${gap}`;
  };
  let ahead = 0;
  return (
    <div className="stages">
      <h1>{plan.name}</h1>
      <p>{plan.goal}</p>
      {stages.map((s) => {
        ahead += s.left;
        const line =
          s.state === 'done'
            ? `${fmt.date(s.end)}做完`
            : s.state === 'current' && s.start > store.today
              ? '明天开始'
              : s.state === 'current'
                ? finish(ahead, s.due ?? (s === stages.at(-1) ? plan.due : null))
                : '还没开始';
        return (
          <button
            key={s.id}
            type="button"
            className={`stage ${s.state}`}
            data-tip="转到这一段"
            onClick={() => look(s.state === 'current' ? world.lit : s.from + (s.to - s.from) / 2)}
          >
            {plan.staged && <span>{s.name}</span>}
            <span className="push">
              {s.state !== 'upcoming' && <Px t={fmt.hours(s.studied / 60)} />}
              {s.state !== 'done' && (
                <em>
                  <Px t={`${s.state === 'current' ? '/' : ''}${s.estimate / 60}`} />
                </em>
              )}
            </span>
            <small>{line}</small>
          </button>
        );
      })}
      {turned && <Button onClick={reset}>转回现在</Button>}
    </div>
  );
}

// ---------- 多计划 ----------
export function MultiSpace() {
  useData();
  const box = useRef(null);
  const size = useSize(box);
  return (
    <div className="space night" ref={box}>
      {size && <Multi width={size[0]} height={size[1]} />}
    </div>
  );
}
function Multi({ width, height }) {
  const [turned, turn] = useTurn();
  const t = store.timer();
  /** 看别的日子时，把那天转到正面 */
  const spotOf = (world) => {
    const day = ui.date !== store.today && dayIn(world, ui.date);
    return day && day.to > day.from ? day.from : world.lit;
  };
  const worlds = store.plans().map((p) => worldOf(p.id));
  const tall = Math.max(...worlds.map((it) => it.N));
  const LABEL = 108;
  const block = [8, 6, 5, 4, 3, 2].find(
    (b) =>
      tall * b <= height - LABEL + 16 &&
      worlds.reduce((sum, it) => sum + Math.max(it.N * b + 16, 120), 0) <= width * 1.15,
  );
  const size = snap(block ?? 2);
  const w = Math.ceil(width / size);
  const h = Math.ceil(height / size);
  // 每颗一栏，宽度跟着直径走；放不下时最大的那颗往外挪，多出来时平分
  const need = worlds.map((it) => Math.max(it.N * size + 16, 124));
  const spare = width - need.reduce((a, b) => a + b, 0);
  const biggest = worlds.findIndex((it) => it.N === tall);
  const cols = need.map((n, i) =>
    spare > 0 ? n + spare / need.length : i === biggest ? n + spare : n,
  );
  let x = 0;
  const places = worlds.map((world, i) => {
    const left = Math.round(x / 8) * 8;
    x += cols[i];
    const right = i === worlds.length - 1 ? width : Math.round(x / 8) * 8;
    const done = doneToday(world.id);
    const shown = Math.round(world.N * (done === null ? 0.25 : 0.5 + 0.5 * done));
    const middle =
      spare > 0 || i !== biggest ? (left + right) / 2 : right - (world.N / 2) * size - 8;
    return {
      world,
      left,
      width: right - left,
      shown,
      top: h - shown,
      ball: {
        id: world.id,
        cx: Math.round(middle / size) + (world.N % 2) / 2,
        cy: h - shown + world.N / 2,
        view: turned[world.id] ?? facing(world, shown, spotOf(world)),
      },
    };
  });
  return (
    <>
      <Globes
        w={w}
        h={h}
        block={block ?? 2}
        balls={places.map((p) => p.ball)}
        turn={turn}
        cursor="var(--hand, grab)"
        onPick={(at) => store.select(at.id)}
        onOpen={(at) => store.start(at.id)}
        onMenu={(e, at) =>
          dayMenu(e, at, [
            t.running && t.planId === at.id
              ? ['暂停', store.pause, '空格']
              : ['开始', () => store.start(at.id), '双击'],
            null,
          ])
        }
      />
      {places.map(({ world, left, width: wide, top, ball }) => (
        <PlanLabel
          key={world.id}
          id={world.id}
          t={t}
          style={{ left, width: wide }}
          line={{ left: Math.floor(ball.cx) * size - left, height: top * size - LABEL - 8 }}
        />
      ))}
    </>
  );
}

/** 星球上方的一栏：名字、还剩多少、开始 */
function PlanLabel({ id, t, style, line }) {
  const e = store.day(store.today).entries.find((it) => it.planId === id);
  const on = t.planId === id;
  const running = (on && t.running) || t.otherRunning?.id === id;
  const left = e.target ? Math.ceil(e.left / 60 - 0.01) : 0;
  return (
    <div
      className={`plan-label ${on ? 'on' : ''} ${running ? 'running' : ''}`}
      style={style}
      onClick={() => store.select(id)}
      onDoubleClick={() => store.start(id)}
    >
      <div className="line">
        <b className="cut">{e.plan.name}</b>
      </div>
      <div className="line big">
        {e.target > 0 && left > 0 && <Px t={fmt.hm(left)} m size={2} />}
        {e.target > 0 && !left && <Px t={fmt.hm(e.studied / 60)} m size={2} />}
        {!e.target && <span className="rest">休息</span>}
        <button
          type="button"
          className="push play"
          data-tip={running ? '暂停' : '开始'}
          aria-label={`${running ? '暂停' : '开始'}${e.plan.name}`}
          onClick={(ev) => {
            ev.stopPropagation();
            if (running) store.pause();
            else store.start(id);
          }}
          onDoubleClick={(ev) => ev.stopPropagation()}
        >
          <Icon name={running ? 'pause' : 'play'} />
        </button>
      </div>
      <small>
        {!e.target
          ? e.studied
            ? `已学 ${fmt.seconds(e.studied)}`
            : ''
          : left
            ? `还剩　目标 ${fmt.hm(e.target)}`
            : e.extra >= 60
              ? `额外 ${fmt.seconds(e.extra)}`
              : '学完了'}
      </small>
      {line.height > 12 && <i style={line} />}
    </div>
  );
}
