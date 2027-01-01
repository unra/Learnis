// 计时器：地图左上角的图名栏。大数字能拖，下面是今天这一格的放大图，一小格一分钟。
import { Pause, Play, Undo2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { ink, sizeCanvas } from './chart.js';
import { drawMinutes, extent } from './hive.js';
import { Btn, Digits, IconBtn, useDesk, useTick } from './ui.jsx';

/** 计时器上的读数：剩余 / 已学；目标学完以后都显示额外学习 */
export function reading(timer, show, shift = 0) {
  const studied = Math.max(0, timer.studied + shift);
  const target = timer.target * 60;
  if (target && studied >= target)
    return { text: fmt.clock(studied - target), plus: true, studied };
  const value = show === 'left' && target ? target - studied : studied;
  return { text: fmt.clock(value), plus: false, studied };
}

/** 拖动读数：往上拖数字变大，慢拖一格一格走，快拖跨得远；滚轮也行 */
function useAdjust(timer, show) {
  const [round, setRound] = useState(null); // { shift 已经拖了几秒, total 这一轮合计, held }
  const end = useRef(0);
  const planId = timer.planId;
  const sign = show === 'left' && timer.studied < timer.target * 60 ? -1 : 1;
  const now = store.now().minute * 60;
  const clamp = (shift) =>
    Math.round(Math.max(-timer.studied, Math.min(now - timer.studied, shift)));

  const settle = (shift) => {
    if (shift) store.correct(planId, shift);
    setRound((r) => ({ shift: 0, total: (r?.total ?? 0) + shift, held: false, planId }));
    clearTimeout(end.current);
    end.current = setTimeout(() => setRound(null), 5000);
  };
  const onPointerDown = (e) => {
    if (e.button) return;
    const unit = Number(e.target.closest('[data-unit]')?.dataset.unit ?? 60);
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    clearTimeout(end.current);
    let [y, time, sum] = [e.clientY, e.timeStamp, 0];
    const held = timer.studied;
    const move = (m) => {
      const dy = y - m.clientY;
      const speed = Math.abs(dy) / Math.max(1, m.timeStamp - time);
      [y, time] = [m.clientY, m.timeStamp];
      // 慢的时候 14 像素走一格，越快一格越短
      sum += (dy / 14) * (1 + Math.min(4, speed * 2.2)) * unit;
      const shift = clamp(Math.round(sum / unit) * unit * sign);
      setRound((r) => ({ shift, total: r?.planId === planId ? r.total : 0, held, planId }));
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const passed = store.timer().studied - held; // 拖动时停表，这几秒不算
      const shift = clamp(Math.round(sum / unit) * unit * sign);
      if (shift) settle(shift - passed);
      else setRound((r) => (r?.total ? { ...r, shift: 0, held: false } : null));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const onWheel = (e) => {
    const unit = Number(e.target.closest('[data-unit]')?.dataset.unit ?? 60);
    settle(clamp(-Math.sign(e.deltaY) * unit * sign));
  };
  const undo = () => {
    store.correct(planId, -round.total);
    setRound(null);
  };
  useEffect(() => () => clearTimeout(end.current), []);
  return { round: round?.planId === planId ? round : null, undo, onPointerDown, onWheel };
}

/** 今天这一格的放大图。每分钟重画一次，每秒只动正在填的那一小格 */
function Hive({ timer, shift, unit }) {
  const ref = useRef(null);
  const sessions = store.day(store.today).sessions.filter((s) => s.planId === timer.planId);
  const count = Math.max(timer.target || 60, Math.ceil((timer.studied + shift) / 60) + 1);
  const size = extent(count);
  const [width, height] = [size.width * unit, size.height * unit];
  useLayoutEffect(() => {
    const ctx = sizeCanvas(ref.current, width, height);
    ctx.clearRect(0, 0, width, height);
    drawMinutes(ctx, ink, {
      cx: width / 2,
      cy: height / 2,
      unit,
      studied: Math.max(0, timer.studied + shift),
      target: timer.target,
      parts: sessions.map((s) => s.to - s.from),
      running: timer.running,
    });
  });
  return (
    <canvas
      ref={ref}
      className="hive"
      style={{ width, height }}
      role="img"
      aria-label={`今天已学 ${fmt.seconds(timer.studied)}`}
    />
  );
}

export function Timer({ small }) {
  const desk = useDesk();
  const [timer, setTimer] = useState(store.timer);
  useTick(() => setTimer(store.timer()));
  const { show, setShow } = desk;
  const { round, undo, ...drag } = useAdjust(timer, show);
  // 按住时显示停住，松手后从调好的数接着走
  const held = round?.held === false || !round ? timer : { ...timer, studied: round.held };
  const shift = round?.shift ?? 0;
  const read = reading(held, show, shift);
  const change = (round?.total ?? 0) + shift;
  const stage = timer.plan.stages.length > 1 && store.plan(timer.planId).current;
  const session = timer.since !== null && timer.running;

  return (
    <section className={`timer ${small ? 'compact' : ''}`} aria-label="计时">
      <header>
        <h1>{timer.plan.name}</h1>
        {stage && <span>{stage.name}</span>}
      </header>
      <div className={`read ${read.plus ? 'plus' : ''} ${timer.running ? 'on' : ''}`}>
        {read.plus && <i aria-hidden="true">+</i>}
        <Digits
          text={read.text}
          height={(small ? 44 : 58) * (read.text.length > 6 ? 0.82 : 1)}
          data-adjust=""
          {...drag}
        />
        {round && (
          <span className={`badge ${change < 0 ? 'less' : ''}`}>
            {change > 0 ? '+' : change < 0 ? '−' : '±'}
            {fmt.clock(change)}
            {change !== 0 && !round.held && (
              <IconBtn label="撤销这次调整" onClick={undo}>
                <Undo2 size={13} />
              </IconBtn>
            )}
          </span>
        )}
      </div>
      <div className="body">
        <Hive timer={held} shift={shift} unit={small ? 8 : 10.5} />
        <div className="side">
          {read.plus ? (
            <p>额外学习</p>
          ) : timer.target ? (
            <div className="switch" role="radiogroup" aria-label="读数">
              {[
                ['left', '剩余'],
                ['done', '已学'],
              ].map(([key, name]) => (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={show === key}
                  onClick={() => setShow(key)}
                >
                  {name}
                </button>
              ))}
            </div>
          ) : (
            <p>今天休息</p>
          )}
          <dl>
            <dt>今天目标</dt>
            <dd>{timer.target ? fmt.hm(timer.target) : '没有'}</dd>
            <dt>{show === 'done' && !read.plus ? '剩余' : '已学'}</dt>
            <dd>
              {fmt.hm(
                show === 'done' && !read.plus
                  ? Math.max(0, timer.target - read.studied / 60)
                  : read.studied / 60,
              )}
            </dd>
            {session && (
              <>
                <dt>这一段</dt>
                <dd>{fmt.time(timer.since)} 起</dd>
              </>
            )}
          </dl>
          <Btn main className="go" onClick={store.toggle}>
            {timer.running ? <Pause size={14} /> : <Play size={14} />}
            {timer.running ? '暂停' : '开始'}
          </Btn>
        </div>
      </div>
      {timer.otherRunning && (
        <button type="button" className="other" onClick={() => store.select(null)}>
          正在计时的是 {timer.otherRunning.name}
        </button>
      )}
    </section>
  );
}

/** 不在今天页时，标题栏里的小读数 */
export function MiniTimer() {
  const desk = useDesk();
  const [timer, setTimer] = useState(store.timer);
  useTick(() => setTimer(store.timer()));
  const read = reading(timer, desk.show);
  return (
    <div className={`mini ${timer.running ? 'on' : ''}`}>
      <IconBtn label={timer.running ? '暂停' : '开始'} onClick={store.toggle}>
        {timer.running ? <Pause size={13} /> : <Play size={13} />}
      </IconBtn>
      <button type="button" onClick={() => desk.go('today', store.today)}>
        {timer.plan.name}
        <b>
          {read.plus && '+'}
          {read.text}
        </b>
      </button>
    </div>
  );
}
