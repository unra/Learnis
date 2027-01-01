// 计时面板：读数、拖动调整、开始暂停。
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Undo2 } from 'lucide-react';
import { fmt, store } from '../store.js';
import { clamp } from './geometry.js';
import { IconButton, Mark, Ticks, useData, useTick } from './ui.jsx';
import { Panel } from './panels.jsx';

// 正式软件「阻尼滚轮」的手感
const FEEL = {
  speed: { 1: 0.99, 60: 0.6, 3600: 1.05 },
  accel: 0.5,
  weight: 0.08,
  glide: 0.19,
  fling: 0.6,
};
const ROW = 44; // 一格数字的高度
const DAY = 86400;
const pad = (n) => String(n).padStart(2, '0');

/**
 * 读数。value：秒，负数表示已经超出目标。按住某一段上下拖就调那一段，
 * 慢拖一格一格走，快拖走得更远；松手后滑行一小段，停在整格上再记下来。
 */
function Dial({ value, dim, onPreview, onCommit, low, high }) {
  const [turn, setTurn] = useState(null); // { unit, shift } 拖动中：调了多少秒（带小数）
  const live = useRef(value);
  live.current = value;
  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (e) => {
    const unit = Number(e.target.closest('[data-unit]')?.dataset.unit);
    if (!unit || e.button) return;
    e.preventDefault();
    stop.current?.();
    let [y, time] = [e.clientY, e.timeStamp];
    let [goal, shown, speed, held, last] = [0, 0, 0, true, performance.now()];
    let frame;
    const bound = (v) => clamp(v, low - live.current, high - live.current);
    const show = () => {
      setTurn({ unit, shift: shown });
      onPreview(shown);
    };
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // 显示的数比鼠标慢一点点追上来，松手后追得更慢，就是滑行
      shown += (goal - shown) * (1 - Math.exp(-dt / (held ? FEEL.weight / 2 : FEEL.glide)));
      // 快停的时候别拖尾巴：至少按这个速度走完
      const rest = goal - shown;
      if (!held) shown += Math.sign(rest) * Math.min(Math.abs(rest), unit * 0.35 * dt);
      if (!held && Math.abs(goal - shown) < unit * 0.01) {
        stop.current = null;
        setTurn(null);
        onPreview(null);
        if (Math.round(goal)) onCommit(Math.round(goal));
        return;
      }
      show();
      frame = requestAnimationFrame(step);
    };
    const move = (ev) => {
      const dt = Math.max(1, ev.timeStamp - time);
      const px = Math.abs(ev.clientY - y) / dt;
      const change =
        ((y - ev.clientY) / ROW) *
        FEEL.speed[unit] *
        (1 + FEEL.accel * Math.max(0, px - 0.5)) *
        unit;
      goal = bound(goal + change);
      speed = speed * 0.5 + (change / dt) * 0.5;
      [y, time] = [ev.clientY, ev.timeStamp];
    };
    const up = (ev) => {
      held = false;
      release();
      const flung = ev.timeStamp - time > 80 ? 0 : speed * FEEL.glide * 1000 * FEEL.fling;
      goal = bound(Math.round((goal + flung) / unit) * unit);
    };
    const release = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    stop.current = () => {
      release();
      cancelAnimationFrame(frame);
    };
    frame = requestAnimationFrame(step);
  };

  const shift = turn?.shift ?? 0;
  const total = value + shift;
  const abs = Math.floor(Math.abs(total) + 1e-6);
  const parts = [
    [3600, Math.floor(abs / 3600)],
    [60, Math.floor(abs / 60) % 60],
    [1, abs % 60],
  ];
  return (
    <div
      className="dial"
      data-dim={dim || undefined}
      data-turning={turn ? '' : undefined}
      onPointerDown={grab}
      role="timer"
    >
      {total < 0 && <i className="plus">+</i>}
      {parts.map(([unit, n]) => {
        const on = turn?.unit === unit;
        // 拖着的那一段像滚轮一样露出上下两格
        const sign = total < 0 ? -1 : 1;
        const float = Math.abs(total) / unit;
        const part = on ? (float - Math.floor(float)) * sign : 0;
        const around = (k) => pad((((n + k * sign) % 60) + 60) % 60);
        return (
          <span key={unit} data-unit={unit} data-on={on || undefined}>
            {on ? (
              <em style={{ transform: `translateY(${part * ROW}px)` }}>
                <s>{around(2)}</s>
                <s>{around(1)}</s>
                <s>{unit === 3600 ? n : pad(n)}</s>
                <s>{around(-1)}</s>
              </em>
            ) : unit === 3600 ? (
              n
            ) : (
              pad(n)
            )}
          </span>
        );
      })}
    </div>
  );
}

export function TimerPanel({ single, show, setShow, onPreview }) {
  useTick();
  const t = store.timer();
  const target = t.target * 60;
  const over = target > 0 && t.studied >= target;
  const mode = target ? show : 'done';
  const value = mode === 'left' ? target - t.studied : t.studied;
  const label = mode === 'done' ? '已学' : over ? '额外学习' : '剩余';
  const reading = `${label} ${fmt.clock(value)}`;
  const correction = store.day(store.today).corrections.find((c) => c.planId === t.planId);
  const begun = t.studied > 0;
  return (
    <Panel
      id="timer"
      title="计时"
      className="timer"
      brief={<Reading text={reading} running={t.running} />}
    >
      <div className="who">
        <Mark id={t.planId} />
        <b>{t.plan.name}</b>
        {single && t.plan.stages.length > 1 && (
          <span>{t.plan.stages.find((s) => s.start && !s.end)?.name}</span>
        )}
      </div>
      <div className="read">
        <Dial
          value={value}
          dim={!t.running}
          low={mode === 'left' ? target - DAY : 0}
          high={mode === 'left' ? target : DAY}
          onPreview={(shift) =>
            onPreview(
              shift === null
                ? null
                : {
                    planId: t.planId,
                    minutes: Math.max(0, t.studied + (mode === 'left' ? -shift : shift)) / 60,
                  },
            )
          }
          onCommit={(shift) =>
            store.correct(t.planId, Math.max(-t.studied, mode === 'left' ? -shift : shift))
          }
        />
        <div className="seg" role="radiogroup" aria-label="读数">
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'left'}
            disabled={!target}
            onClick={() => setShow('left')}
          >
            {over ? '额外' : '剩余'}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === 'done'}
            onClick={() => setShow('done')}
          >
            已学
          </button>
        </div>
      </div>
      <Ticks studied={t.studied} target={t.target} />
      <dl className="facts">
        <div>
          <dt>今天目标</dt>
          <dd>{target ? fmt.minutes(t.target) : '休息日'}</dd>
        </div>
        <div>
          <dt>{mode === 'done' ? (over ? '额外学习' : '剩余') : '已学'}</dt>
          <dd>{fmt.seconds(mode === 'done' ? (over ? t.extra : t.left) : t.studied)}</dd>
        </div>
      </dl>
      <div className="go">
        <button
          type="button"
          className="primary"
          data-running={t.running || undefined}
          onClick={store.toggle}
          data-tip={`${t.running ? '暂停' : '开始'}（空格）`}
        >
          {t.running ? <Pause size={14} /> : <Play size={14} />}
          {t.running ? '暂停' : '开始'}
        </button>
        <span className="state">
          {t.running
            ? `从 ${fmt.time(t.since)} 开始`
            : t.otherRunning
              ? `${t.otherRunning.name} 正在计时`
              : begun
                ? '已暂停'
                : ''}
        </span>
      </div>
      {correction && (
        <div className="fix">
          手动修正 {correction.seconds > 0 ? '+' : '−'}
          {fmt.clock(correction.seconds)}
          <IconButton tip="撤销修正" onClick={() => store.removeCorrection(correction.id)}>
            <Undo2 size={13} />
          </IconButton>
        </div>
      )}
    </Panel>
  );
}
/** 折叠后留在标题栏上的读数 */
const Reading = ({ text, running }) => (
  <span className="num" data-running={running || undefined}>
    {text}
  </span>
);

/** 状态栏左边那句：现在在做什么 */
export function NowLine() {
  useData();
  const t = store.timer();
  const plan = t.running ? t.plan : t.otherRunning;
  return plan ? `正在计时 · ${plan.name}` : '没有在计时';
}
