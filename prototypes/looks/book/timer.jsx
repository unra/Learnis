// 计时读数：剩余 / 已学切换、开始暂停、上下拖动读数调整时间（慢拖精细，快拖跨度大，松手接着走）
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Undo2 } from 'lucide-react';
import { fmt, store } from '../store.js';
import { useData, useLive } from './ui.jsx';

const PX = { 1: 11, 60: 15, 3600: 48 }; // 拖多少像素走一格：秒、分、时
let kept = 'left'; // 剩余还是已学，翻页回来还在

const pad = (n) => String(n).padStart(2, '0');
function Digits({ text, dir }) {
  return [...text].map((c, i) => (
    <span className="digit" key={text.length - i}>
      <span key={c} className={dir > 0 ? 'roll up' : 'roll down'}>
        {c}
      </span>
    </span>
  ));
}

export function Timer({ planId, children }) {
  useData();
  const [wanted, setShow] = useState(kept);
  const [held, setHeld] = useState(null); // 正在拖：{ base, by } 秒
  const [round, setRound] = useState(null); // 这一轮一共调了多少，停手 5 秒收起
  const gesture = useRef(null);
  const live = useLive(() => Math.floor(store.timer().studied + 1e-6));
  const t = store.timer();
  const target = t.target * 60;
  const show = target ? wanted : 'studied'; // 休息日没有剩余
  const studied = held ? held.base + held.by : live;
  const over = studied >= target;
  const reading = show === 'studied' ? studied : over ? studied - target : target - studied;
  const sign = show === 'left' && !over ? -1 : 1; // 剩余往上拨 = 少学

  useEffect(() => {
    if (!round || held) return;
    const timer = setTimeout(() => setRound(null), 5000);
    return () => clearTimeout(timer);
  }, [round, held]);
  useEffect(() => () => cancelAnimationFrame(gesture.current?.frame), []);

  const limit = (g, by) => Math.max(-g.base, Math.min(store.now().minute * 60 - g.base, by));
  const snap = (g) => Math.round(g.by / g.unit) * g.unit;
  const down = (e) => {
    const unit = Number(e.target.closest('[data-unit]')?.dataset.unit);
    if (!unit || e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    cancelAnimationFrame(gesture.current?.frame);
    if (gesture.current) finish();
    gesture.current = {
      unit,
      base: store.timer().studied,
      by: 0,
      y: e.clientY,
      at: e.timeStamp,
      v: 0,
    };
    setHeld({ base: Math.floor(gesture.current.base), by: 0 });
  };
  const move = (e) => {
    const g = gesture.current;
    if (!g || g.frame) return;
    const dt = Math.max(1, e.timeStamp - g.at);
    const speed = (g.y - e.clientY) / dt; // 像素 / 毫秒
    const gain = 1 + Math.min(6, speed * speed * 1.8);
    const step = ((g.y - e.clientY) / PX[g.unit]) * g.unit * gain * sign;
    g.by = limit(g, g.by + step);
    g.v = g.v * 0.6 + (step / dt) * 0.4;
    g.y = e.clientY;
    g.at = e.timeStamp;
    setHeld({ base: Math.floor(g.base), by: snap(g) });
  };
  /** 记下修正。拖的时候表还在走，那几秒不算进去，所以从看到的数接着走 */
  function finish() {
    const g = gesture.current;
    gesture.current = null;
    const by = snap(g);
    if (by) {
      store.correct(planId, by - (store.timer().studied - g.base));
      setRound((r) => (r ?? 0) + by);
    }
    setHeld(null);
  }
  const up = (e) => {
    const g = gesture.current;
    if (!g || g.frame) return;
    if (e.timeStamp - g.at > 60) g.v = 0;
    let last = performance.now();
    const glide = (now) => {
      const dt = now - last;
      last = now;
      g.v *= Math.exp(-dt / 130);
      g.by = limit(g, g.by + g.v * dt);
      if (Math.abs(g.v) * 400 < g.unit) return finish();
      setHeld({ base: Math.floor(g.base), by: snap(g) });
      g.frame = requestAnimationFrame(glide);
    };
    g.frame = requestAnimationFrame(glide);
  };

  const h = Math.floor(reading / 3600);
  const m = Math.floor(reading / 60) % 60;
  const s = Math.floor(reading % 60);
  const dir = held ? sign * Math.sign(held.by || 1) : sign;
  const shownRound = (round ?? 0) + (held?.by ?? 0);
  const label = show === 'studied' ? '已学' : over ? '额外学习' : '剩余';
  return (
    <section className={`timer ${t.running ? 'on' : ''}`}>
      <div
        className="reading"
        aria-label={`${label} ${fmt.clock(reading)}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      >
        {show === 'left' && over && <span className="plus">+</span>}
        {h > 0 && (
          <>
            <span data-unit="3600">
              <Digits text={String(h)} dir={dir} />
            </span>
            <i>:</i>
          </>
        )}
        <span data-unit="60">
          <Digits text={pad(m)} dir={dir} />
        </span>
        <i>:</i>
        <span data-unit="1">
          <Digits text={pad(s)} dir={dir} />
        </span>
      </div>
      <button className="btn solid play" onClick={() => store.toggle()} data-tip="空格">
        {t.running ? (
          <Pause size={13} fill="currentColor" strokeWidth={0} />
        ) : (
          <Play size={13} fill="currentColor" strokeWidth={0} />
        )}
        {t.running ? '暂停' : '开始'}
      </button>
      <div className="under">
        {target > 0 && (
          <span className="seg">
            {[
              ['left', over ? '额外学习' : '剩余'],
              ['studied', '已学'],
            ].map(([name, text]) => (
              <button
                key={name}
                aria-pressed={show === name}
                onClick={() => setShow((kept = name))}
              >
                {text}
              </button>
            ))}
          </span>
        )}
        {shownRound !== 0 || held ? (
          <span className={`round ${shownRound < 0 ? 'minus' : 'plus'}`}>
            {shownRound < 0 ? '−' : shownRound > 0 ? '+' : '±'}
            {fmt.clock(shownRound)}
            {!held && (
              <button
                aria-label="撤销"
                data-tip="撤销"
                onClick={() => {
                  store.correct(planId, -round);
                  setRound(null);
                }}
              >
                <Undo2 size={13} />
              </button>
            )}
          </span>
        ) : (
          <span className="goal">
            {target ? (
              <>
                今天目标 {fmt.minutes(t.target)}
                {t.incoming > 0 && `（调入 ${fmt.minutes(t.incoming)}）`}
              </>
            ) : (
              '已学，今天休息'
            )}
          </span>
        )}
        {t.otherRunning && !shownRound && <b>{t.otherRunning.name} 正在计时</b>}
      </div>
      {children}
    </section>
  );
}
