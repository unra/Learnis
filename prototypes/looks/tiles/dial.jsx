// 能拖的读数。时、分、秒各自上下拖或滚轮；慢拖一格一格走，快拖跨得大，松手后滑停再接着走。
import { useEffect, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { useTick } from './ui.jsx';

const UNITS = [3600, 60, 1];
const MOST = 16 * 3600;
const pad = (n) => String(n).padStart(2, '0');
const mod = (n, m) => ((n % m) + m) % m;

/** 学了 studied 秒时表上显示什么：剩余时往回走，学过目标就换成额外学习 */
export function reading(entry, mode, studied = entry.studied) {
  const goal = entry.target * 60;
  if (mode === 'left' && goal) {
    const left = goal - studied;
    return left > 0.5
      ? { seconds: Math.ceil(left - 0.001), sign: -1, over: false }
      : { seconds: Math.floor(-left), sign: 1, over: true };
  }
  return { seconds: Math.floor(studied), sign: 1, over: false };
}

export function Readout({ entry, mode, canDrag = true }) {
  useTick();
  const [hold, setHold] = useState(null); // 正在拖：{ unit, base, offset }，base 是动手那一刻的读数
  const live = useRef(null);
  const [round, setRound] = useState(null); // 这一轮一共改了多少秒：{ planId, sum }
  const fade = useRef(0);
  const frame = useRef(0);
  useEffect(
    () => () => {
      cancelAnimationFrame(frame.current);
      clearTimeout(fade.current);
    },
    [],
  );

  const now = reading(entry, mode);
  // 往上拨一格数字变大：剩余变大就是少学了
  const studiedAt = (h) =>
    Math.min(MOST, Math.max(0, h.studied + h.sign * Math.round(h.offset / h.unit) * h.unit));

  const begin = (unit) => {
    cancelAnimationFrame(frame.current);
    clearTimeout(fade.current);
    const today = store.day(store.today).entries.find((e) => e.planId === entry.planId);
    const shown = reading(today, mode);
    live.current = {
      unit,
      offset: 0,
      studied: today.studied,
      sign: shown.sign,
      base: shown.seconds,
    };
  };
  const show = () => setHold({ ...live.current });
  const commit = () => {
    const h = live.current;
    if (!h) return;
    const today = store.day(store.today).entries.find((e) => e.planId === entry.planId);
    // 拖着的时候表是停的，这几秒不算
    const change = Math.round(studiedAt(h) - today.studied);
    const meant = studiedAt(h) - h.studied;
    live.current = null;
    setHold(null);
    if (!meant) return;
    store.correct(entry.planId, change);
    setRound((r) => ({
      planId: entry.planId,
      sum: (r?.planId === entry.planId ? r.sum : 0) + meant,
      undo: (r?.planId === entry.planId ? r.undo : 0) + change,
    }));
    fade.current = setTimeout(() => setRound(null), 6000);
  };

  /** 松手后按剩下的速度滑一段，停在整格上 */
  const glide = (speed) => {
    let v = speed;
    let last = performance.now();
    const step = (t) => {
      const dt = Math.min(40, t - last);
      last = t;
      const h = live.current;
      if (!h) return;
      h.offset += v * dt;
      v *= Math.exp(-dt / 160);
      const goal = Math.round((h.offset + v * 160) / h.unit) * h.unit;
      if (Math.abs(v) < h.unit * 0.0022) {
        h.offset += (goal - h.offset) * (1 - Math.exp(-dt / 50));
        if (Math.abs(goal - h.offset) < h.unit * 0.02) {
          h.offset = goal;
          commit();
          return;
        }
      }
      show();
      frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
  };

  const press = (e, unit) => {
    if (!canDrag || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    begin(unit);
    show();
    let y = e.clientY;
    let at = performance.now();
    let speed = 0; // 每毫秒走多少秒
    const move = (ev) => {
      const t = performance.now();
      const dy = y - ev.clientY;
      const pace = Math.abs(dy) / Math.max(4, t - at);
      const delta = (dy / 34) * (1 + Math.min(7, pace * 3)) * unit;
      speed = speed * 0.6 + (delta / Math.max(4, t - at)) * 0.4;
      [y, at] = [ev.clientY, t];
      live.current.offset += delta;
      show();
    };
    const end = () => {
      el.removeEventListener('pointermove', move);
      glide(performance.now() - at > 80 ? 0 : speed);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', end, { once: true });
  };

  const wheelEnd = useRef(0);
  const box = useRef(null);
  useEffect(() => {
    const el = box.current;
    const wheel = (e) => {
      const unit = Number(e.target.closest('[data-unit]')?.dataset.unit);
      if (!unit || !canDrag) return;
      e.preventDefault();
      if (live.current?.unit !== unit) {
        if (live.current) commit();
        begin(unit);
      }
      live.current.offset -= Math.sign(e.deltaY) * unit;
      show();
      clearTimeout(wheelEnd.current);
      wheelEnd.current = setTimeout(commit, 260);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });

  // 拖着的那一栏上下各露出一点邻居，像拨轮子
  const shown = hold ? reading(entry, mode, studiedAt(hold)) : now;
  const whole = shown.seconds;
  const turn = hold ? hold.offset / hold.unit - Math.round(hold.offset / hold.unit) : 0;
  const value = (unit, by = 0) =>
    unit === 3600
      ? String(Math.max(0, Math.floor(whole / 3600) + by))
      : pad(mod(Math.floor(whole / unit) + by, 60));
  const sum = (round?.sum ?? 0) + (hold ? studiedAt(hold) - hold.studied : 0);

  return (
    <div className="readout" ref={box}>
      <div className={`digits ${canDrag ? 'can-drag' : ''} ${hold ? 'is-held' : ''}`}>
        {UNITS.map((unit, i) => (
          <span key={unit} className="unit">
            {i > 0 && <i>:</i>}
            <span
              data-unit={unit}
              className={`seg ${hold?.unit === unit ? 'is-held' : ''} ${unit === 3600 && whole < 3600 ? 'is-zero' : ''}`}
              onPointerDown={(e) => press(e, unit)}
            >
              {hold?.unit === unit ? (
                <span className="reel" style={{ transform: `translateY(${-turn * 100}%)` }}>
                  <b className="up">{value(unit, -1)}</b>
                  {value(unit)}
                  <b className="down">{value(unit, 1)}</b>
                </span>
              ) : (
                value(unit)
              )}
            </span>
          </span>
        ))}
      </div>
      {sum !== 0 && (
        <button
          type="button"
          className={`fix ${sum > 0 ? 'is-more' : 'is-less'}`}
          data-tip="撤销这次修正"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (round) store.correct(round.planId, -round.undo);
            setRound(null);
          }}
        >
          {sum > 0 ? '+' : '−'}
          {fmt.clock(sum)}
          <svg viewBox="0 0 12 12">
            <path d="M4.5 2 2 4.5 4.5 7M2 4.5h5a3 3 0 0 1 0 6H4.5" />
          </svg>
        </button>
      )}
    </div>
  );
}
