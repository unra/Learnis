// 今天：计时器和日晷在上，下面是今天的台阶。
// 单计划是一整段大台阶，每级 15 分钟，写着几点学到的；多计划是几条带子，都朝同一条终点线走。
import { useEffect, useRef, useState } from 'react';
import { TODAY, addDays, diffDays, fmt, store } from '../store.js';
import {
  Icon,
  Chip,
  Key,
  Number3D,
  Switch,
  desk,
  openMenu,
  setText,
  useRelief,
  useSize,
  useTick,
} from './ui.jsx';
import { drawArc, drawSteps, onDial, stepsOf } from './shapes.js';
import {
  clockOf,
  comingUp,
  finishOf,
  hm,
  hours,
  momentOf,
  paint,
  runningId,
  stageName,
} from './plan.js';
import { openRecord } from './side.jsx';
import { HIGH } from './surface.js';
import { Fortnight } from './fortnight.jsx';

const single = store.mode === 'single';
const INK = '#26304a';

// ---------- 计时器 ----------
/** 秒数拆成立起来的「0:37」和平放的「42」 */
const split = (seconds) => [hm(seconds), String(Math.floor(seconds % 60)).padStart(2, '0')];

/** 现在该显示哪个数 */
function readout(t, view) {
  if (!t.target) return { label: '已学', seconds: t.studied, sign: 1 };
  if (t.left <= 0) return { label: '额外学习', seconds: t.extra, plus: true, sign: 1 };
  return view === 'left'
    ? { label: '剩余', seconds: t.left, sign: -1 }
    : { label: '已学', seconds: t.studied, sign: 1 };
}

export function Timer({ height, drag, setDrag }) {
  const [view, setView] = useState('left');
  const [shown, setShown] = useState('');
  const small = useRef(null);
  const grip = useRef(null);
  const t = store.timer();
  const plan = store.plan(t.planId);

  const compute = () => {
    const now = store.timer();
    const studied = Math.max(0, now.studied + drag);
    return readout(
      {
        ...now,
        studied,
        left: Math.max(0, now.target * 60 - studied),
        extra: Math.max(0, studied - now.target * 60),
      },
      view,
    );
  };
  const out = compute();
  // 每秒只改两位秒数；分钟变了才动立体的数字
  useTick(() => {
    const now = compute();
    const [big, tail] = split(now.seconds);
    setText(small.current, tail);
    const text = (now.plus ? '+' : '') + big;
    if (text !== shown) setShown(text);
  });

  const onDown = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = { x: e.clientX, sign: out.sign, studied: t.studied };
  };
  const onMove = (e) => {
    if (!grip.current) return;
    const d = e.clientX - grip.current.x;
    // 慢拖一像素两秒，拖得越远跨得越大
    const seconds = Math.sign(d) * Math.round(Math.abs(d) * 2 + (d * d) / 12);
    setDrag(Math.max(-grip.current.studied, seconds * grip.current.sign));
  };
  const onUp = () => {
    if (!grip.current) return;
    grip.current = null;
    if (Math.abs(drag) >= 1) store.correct(t.planId, drag);
    setDrag(0);
  };

  return (
    <section className="timer" aria-label="计时器">
      <header className="title">
        {!single && <Chip id={plan.id} />}
        <h1>{(single && stageName(plan)) || plan.name}</h1>
        <span>{single && stageName(plan) ? plan.name : stageName(plan) || comingUp(plan)}</span>
      </header>
      <div
        className="dial-number"
        data-tip="左右拖动，调整今天学了多久"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <Number3D text={shown || '0:00'} height={height} raised={t.running} />
        <b ref={small} />
      </div>
      <div className="controls">
        <Key kind="main" onClick={() => store.toggle()} tip="空格">
          {t.running ? <Icon name="pause" /> : <Icon name="play" />}
          {t.running ? '暂停' : '开始'}
        </Key>
        {t.target > 0 && t.left > 0 ? (
          <Switch
            label="显示"
            value={view}
            onChange={setView}
            options={[
              ['left', '剩余'],
              ['studied', '已学'],
            ]}
          />
        ) : (
          <strong>{out.label}</strong>
        )}
        <p>
          {t.running
            ? `${fmt.time(t.since)} 开始`
            : t.otherRunning
              ? `${t.otherRunning.name} 正在计时`
              : t.studied > 0
                ? '已暂停'
                : '还没开始'}
        </p>
      </div>
    </section>
  );
}

/** 过去或将来的一天：数字是那天的合计，没有在走的东西 */
export function DayHead({ date, height }) {
  const day = store.day(date);
  const future = date > TODAY;
  const text = fmt.hm(future ? day.target : day.studied / 60 + 0.001);
  return (
    <section className="timer" aria-label="这一天">
      <header className="title">
        <h1>{fmt.dayName(date)}</h1>
        <span>{fmt.weekday(date)}</span>
      </header>
      <div className="dial-number still">
        <Number3D text={text} height={height} raised={!future && day.studied > 0} />
      </div>
      <div className="controls">
        {!future && (
          <Key onClick={(e) => openRecord(e, date)} tip="补上没计时的学习">
            补录
          </Key>
        )}
        {(day.target > 0 || day.studied > 0) && <strong>{future ? '目标' : '已学'}</strong>}
        <p>
          {!day.target
            ? day.studied
              ? '休息日，也学了'
              : '休息日，没有安排'
            : future
              ? `${diffDays(TODAY, date)} 天后`
              : `目标 ${fmt.minutes(day.target)}，${day.studied >= day.target * 60 - 30 ? '达标' : `没学够，少 ${fmt.minutes(day.target - day.studied / 60)}`}`}
        </p>
      </div>
    </section>
  );
}

// ---------- 日晷 ----------
export function Dial({ date, size }) {
  const ref = useRef(null);
  const day = store.day(date);
  const half = size / 2;
  const [inner, outer] = [half * 0.6, half * 0.8];
  const light = desk.light;
  useRelief(ref, (pen, z) => {
    pen.box(0, 0, size, size, 3);
    pen.box(half - outer, half - outer, outer * 2, outer * 2, 0);
    pen.box(half - inner, half - inner, inner * 2, inner * 2, 3);
    for (const s of day.sessions)
      drawArc(
        pen,
        half,
        half,
        inner,
        outer,
        s.from,
        Math.max(s.to, s.from + 4),
        s.open ? 12 : 8,
        single ? (s.open ? paint('live') : null) : paint(s.planId),
      );
    // 针够长，影子总能碰到那一圈
    const tall = Math.min(84, (outer + 6) / (light?.night ? 1.3 : (light?.k ?? 1.4)));
    pen.box(half - 2, half - 2, 4, 4, Math.round(tall) + z, INK);
  });
  const labels = [0, 3, 6, 9, 12, 15, 18, 21];
  return (
    <div
      ref={ref}
      data-z=""
      data-pole={date === TODAY ? '' : undefined}
      className="dial"
      style={{ width: size, height: size }}
      data-tip={date > TODAY ? undefined : `影子指着 ${fmt.time(momentOf(date))}`}
    >
      {labels.map((h) => {
        const [x, y] = onDial(h * 60);
        return (
          <span key={h} style={{ left: half + x * (half * 0.9), top: half + y * (half * 0.9) - 3 }}>
            {h}
          </span>
        );
      })}
    </div>
  );
}

// ---------- 单计划：一整段台阶 ----------
function BigSteps({ date, drag }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const day = store.day(date);
  const t = store.timer();
  const entry = day.entries[0] ?? { target: 0, studied: 0, planId: 1 };
  const today = date === TODAY;
  const live = today && t.running;
  const { target } = entry;
  const studied = Math.max(0, entry.studied + (today ? drag : 0)) / 60;
  const size = Math.max(target, studied) > 240 ? 30 : 15;
  const steps = stepsOf(target, studied, size);
  const clock = clockOf(entry.planId, day);
  const now = store.now().minute;

  const pad = 30;
  const goal = 96;
  const deep = Math.round(Math.min(150, h * 0.3));
  const px = (w - pad * 2 - goal) / Math.max(target, studied, 1);
  // 台阶上面留一点空，下面留给影子
  const rise = Math.max(
    3,
    Math.min(26, (h - deep - 34) / (steps.length * 1.45), (HIGH - 12) / Math.max(1, steps.length)),
  );
  const y = Math.round(h - deep - 14 - steps.length * rise * 0.45);
  const line = Math.round(pad + target * px);
  const count = stepsOf(target, target, size).length;
  useRelief(ref, (pen, lift) => {
    if (!w || !steps.length) return;
    // 终点立一根杆，和最后一级一样高
    if (target) pen.box(line + 2, y + deep - 4, 4, 4, Math.round(count * rise) + 4, INK);
    drawSteps(pen, {
      x: pad,
      y,
      deep,
      px,
      rise,
      size,
      target,
      studied,
      live,
      lift,
      paint: (from, last) => (last ? paint('live') : from >= target ? paint('more') : null),
    });
  });

  return (
    <section
      ref={ref}
      data-z=""
      data-on={live ? '1' : ''}
      className="big steps"
      aria-label="今天的台阶"
    >
      {steps.map(({ from, to, n }) => {
        const wide = (to - from) * px;
        const done = studied >= to - 0.01;
        const at = Math.min(to, studied) > from;
        const climbing = at && !done;
        // 现在这一级的坑里写预计几点学到
        const when = done ? clock(to) : live ? now + to - studied : null;
        if (wide < 30 && !climbing) return null;
        return (
          <div
            key={from}
            className={`tread ${done ? '' : climbing ? 'climbing' : 'pit'}`}
            style={{
              left: pad + from * px,
              width: wide,
              top:
                y - (done ? n * rise : climbing && live ? n * rise + 7 : climbing ? n * rise : 0),
              height: deep,
            }}
          >
            {climbing ? <b className="here">{fmt.hm(studied)}</b> : <b>{fmt.hm(to)}</b>}
            {when !== null && !climbing && <small>{fmt.time(when)}</small>}
          </div>
        );
      })}
      {target > 0 && (
        <div className="goal" style={{ left: line + 18, top: y + deep / 2 - 30 }}>
          <span>{today ? '今天目标' : '目标'}</span>
          <b>{fmt.hm(target)}</b>
          {live && studied < target && <small>{fmt.time(now + target - studied)} 学完</small>}
          {today && studied >= target && <small>学完了</small>}
        </div>
      )}
    </section>
  );
}

/** 单计划脚下的一条：最近 14 天怎么学过来的，照这个速度哪天做完 */
function Recent({ goDay }) {
  const plan = store.plans()[0];
  const stage = plan.current;
  const end = stage ? finishOf(plan, stage.left, stage.due) : null;
  return (
    <section className="recent">
      <div className="facts">
        <h2>{stage && plan.staged ? stage.name : plan.name}</h2>
        {stage ? (
          <>
            <p>
              <b>{hours(stage.studied)}</b> / {fmt.hours(stage.estimate)} 小时
            </p>
            <p>
              {comingUp(plan)
                ? `${fmt.dayName(stage.start)}开始`
                : end
                  ? `照最近的速度 ${fmt.date(end.date)}做完`
                  : stage.left
                    ? '最近没怎么学，算不出哪天做完'
                    : '预估的时间学满了'}
            </p>
            {end?.text && !comingUp(plan) && (
              <p className={end.late > 0 ? 'late' : ''}>
                {end.late === 0 ? '和期限同一天' : `比期限${end.text}`}
              </p>
            )}
          </>
        ) : (
          <p>现在没有进行中的阶段</p>
        )}
      </div>
      <Fortnight plan={plan} goDay={goDay} />
    </section>
  );
}

// ---------- 多计划：几条带子，同一条终点线 ----------
function Lane({ entry, px, end, width, date, drag, openPlan }) {
  const ref = useRef(null);
  const today = date === TODAY;
  const t = store.timer();
  const plan = store.plan(entry.planId);
  const live = today && runningId() === plan.id;
  const chosen = today && t.planId === plan.id;
  const studied = Math.max(0, entry.studied + (chosen ? drag : 0)) / 60;
  const left = Math.max(0, entry.target - studied);
  const rest = !entry.target && !studied;
  useRelief(ref, (pen, lift) => {
    if (rest) return;
    pen.box(end + 1, 0, 2, pen.h + 1, -4); // 每行接起来就是一条终点线
    const deep = Math.round(Math.min(40, pen.h * 0.3));
    drawSteps(pen, {
      x: end - entry.target * px,
      y: pen.h - deep - 20,
      deep,
      px,
      rise: Math.max(2, Math.min(8, (pen.h - deep - 34) / 11)),
      size: 15,
      target: entry.target,
      studied,
      live,
      lift,
      paint: (from) => paint(from >= entry.target ? 'more' : plan.id),
    });
  });
  const start = () => (live ? store.pause() : store.start(plan.id));
  const menu = (e) =>
    openMenu(e, [
      ...(today ? [[live ? '暂停' : '开始', start]] : []),
      ...(date > TODAY ? [] : [['补录', () => openRecord(e, date, plan.id)]]),
      null,
      ['查看计划', () => openPlan(plan.id)],
    ]);
  return (
    <div
      role="option"
      aria-selected={chosen}
      tabIndex={chosen ? 0 : -1}
      data-z=""
      className={`lane ${rest ? 'rest' : ''}`}
      onClick={() => today && store.select(plan.id)}
      onDoubleClick={() => today && !live && store.start(plan.id)}
      onContextMenu={menu}
    >
      <div className="name">
        <Chip id={plan.id} />
        <b>{plan.name}</b>
        <span>
          {rest ? '休息日' : stageName(plan) || comingUp(plan) || `目标 ${fmt.hm(entry.target)}`}
        </span>
      </div>
      <div ref={ref} data-z="" data-on={live ? '1' : ''} className="steps" style={{ width }}>
        {studied > 0 && entry.target > 0 && (
          <small style={{ left: Math.max(0, end - entry.target * px) }}>{fmt.hm(studied)}</small>
        )}
      </div>
      <div className="owe">
        {rest ? null : left > 0.5 ? (
          <>
            <b>{fmt.hm(Math.ceil(left - 0.001))}</b>
            <span>{date < TODAY ? '没学够' : date > TODAY ? '目标' : '还差'}</span>
          </>
        ) : (
          <>
            <b>{studied - entry.target >= 1 ? `+${fmt.hm(studied - entry.target)}` : ''}</b>
            <span>达标</span>
          </>
        )}
      </div>
      {today && (
        <Key
          kind={live ? 'round on' : 'round'}
          tip={live ? '暂停' : runningId() ? `换成${plan.name}` : '开始'}
          aria-label={live ? '暂停' : `开始${plan.name}`}
          onClick={(e) => {
            e.stopPropagation();
            start();
          }}
        >
          {live ? <Icon name="pause" /> : <Icon name="play" />}
        </Key>
      )}
    </div>
  );
}

/** 今天要学的在前，休息的在后 */
const inOrder = (day) =>
  [...day.entries].sort((a, b) => !(a.target || a.studied) - !(b.target || b.studied));

function Lanes({ date, drag, openPlan }) {
  const ref = useRef(null);
  const { w } = useSize(ref);
  const day = store.day(date);
  const order = inOrder(day);
  const narrow = w < 760;
  const width = Math.max(120, w - (narrow ? 150 : 190) - (narrow ? 84 : 100) - 46 - 40);
  const longest = Math.max(60, ...order.map((e) => e.target));
  const more = Math.max(0, ...order.map((e) => (e.target ? e.studied / 60 - e.target : 0)));
  const px = (width - 20) / (longest + more);
  const end = Math.round(10 + longest * px);
  return (
    <section className={`lanes ${narrow ? 'narrow' : ''}`} ref={ref} aria-label="今天的安排">
      <header>
        <h2>{date === TODAY ? '今天的安排' : '这天的安排'}</h2>
        <span>
          {fmt.hm(day.studied / 60)} / {fmt.hm(day.target)}
        </span>
        <em style={{ left: (narrow ? 150 : 190) + 20 + end }}>目标</em>
      </header>
      <div role="listbox" aria-label="计划">
        {order.map((entry) => (
          <Lane key={entry.planId} {...{ entry, px, end, width, date, drag, openPlan }} />
        ))}
      </div>
    </section>
  );
}

// ---------- 页 ----------
export function TodayPage({ date, goDay, openPlan }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const [drag, setDrag] = useState(0);
  const height = Math.round(Math.max(66, Math.min(124, h * 0.135)));
  const dial = Math.round(Math.max(132, Math.min(214, h * 0.245)));
  useEffect(() => {
    const keys = (e) => {
      if (e.target.closest?.('input, textarea, [role=menu], [role=dialog]')) return;
      if (e.key === 'ArrowLeft') goDay(addDays(date, -1));
      if (e.key === 'ArrowRight') goDay(addDays(date, 1));
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (by && !single && date === TODAY) {
        e.preventDefault();
        const ids = inOrder(store.day(date)).map((it) => it.planId);
        const next = ids[ids.indexOf(store.timer().planId) + by];
        if (next) store.select(next);
      }
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  }, [date, goDay]);
  return (
    <main ref={ref} className={`today ${single ? 'one' : 'many'}`}>
      <div className="head">
        {date === TODAY ? (
          <Timer height={height} drag={drag} setDrag={setDrag} />
        ) : (
          <DayHead date={date} height={height} />
        )}
        {w > 0 && <Dial date={date} size={dial} />}
      </div>
      {single ? (
        <>
          <BigSteps date={date} drag={drag} />
          <Recent goDay={goDay} />
        </>
      ) : (
        <Lanes date={date} drag={drag} openPlan={openPlan} />
      )}
    </main>
  );
}
