// 监看区：在学什么、还剩多少、今天的目标走到哪。正在计时是黑的，一停就退成灰的
import { useEffect, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { C, clamp, clip, fill, hollow, text, vline } from './paint.js';
import { Segment, tip } from './parts.jsx';
import { Readout } from './readout.js';
import { set, single, start, toggle, ui, useTick, useUI } from './ui.js';

/** 计时器现在该显示的数，以及往上拖是多学还是少学 */
function reading() {
  const t = store.timer();
  const base = { studied: t.studied };
  if (!ui.countdown || !t.target) return { ...base, seconds: t.studied, up: 1 };
  if (t.left > 0) return { ...base, seconds: t.left, up: -1 };
  return { ...base, seconds: t.extra, up: 1, sign: '+' };
}
const signed = (s) => `${s < 0 ? '−' : '+'}${fmt.clock(s)}`;

/** 正在拖读数时，旁边的小数和目标尺一起跟着走 */
function shifted(t, seconds) {
  if (!seconds) return t;
  const studied = t.studied + seconds;
  const rest = t.target * 60 - studied;
  return { ...t, studied, left: Math.max(0, rest), extra: t.target ? Math.max(0, -rest) : 0 };
}

export function Monitor() {
  const version = useUI();
  useTick();
  const [held, setHeld] = useState(null); // 正在拖，多少秒
  const t = shifted(store.timer(), held);
  const box = useRef(null);
  const readout = useRef(null);
  const [fix, setFix] = useState(null); // 这一轮改了多少 { planId, seconds }

  useEffect(() => {
    readout.current = new Readout(box.current, {
      read: reading,
      held: setHeld,
      onChange(seconds, shown) {
        const { planId } = store.timer();
        store.correct(planId, seconds);
        setFix((f) => ({ planId, seconds: (f?.planId === planId ? f.seconds : 0) + shown }));
      },
    });
    return store.on((why) => why === 'tick' && readout.current.update());
  }, []);
  useEffect(() => readout.current.update(true), [version]);
  // 停手 5 秒，这一轮就算结束
  useEffect(() => {
    if (!fix || held !== null) return;
    const id = setTimeout(() => setFix(null), 5000);
    return () => clearTimeout(id);
  }, [fix, held]);

  const stage = store.plan(t.planId);
  const round = (fix?.planId === t.planId ? fix.seconds : 0) + (held ?? 0);
  const over = t.target > 0 && t.extra > 0;
  return (
    <section className={`monitor ${t.running ? 'live' : ''}`} aria-label="计时器">
      <div className="screen">
        <header>
          <strong>{t.plan.name}</strong>
          {stage.staged && stage.current && <span>{stage.current.name}</span>}
          <Segment
            label="读数"
            value={ui.countdown}
            options={[
              [true, over ? '额外学习' : '剩余'],
              [false, '已学'],
            ]}
            onChange={(countdown) => set({ countdown })}
          />
        </header>
        <div className="reading">
          <div className="readout" ref={box} />
          <Aside t={t} />
        </div>
        <Target t={t} />
      </div>
      <footer>
        <button className="button go" onClick={() => toggle()} {...tip('空格')} aria-label={null}>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
            <path d={t.running ? 'M1.5 1h3v10h-3zM7.5 1h3v10h-3z' : 'M2 .8 11 6 2 11.2z'} />
          </svg>
          {t.running ? '暂停' : '开始'}
        </button>
        <State t={t} />
        {(fix || held !== null) && (
          <span className="fix">
            修正 <b>{signed(round)}</b>
            {held === null && (
              <button
                className="link"
                onClick={() => {
                  store.correct(fix.planId, -fix.seconds);
                  setFix(null);
                }}
              >
                撤销
              </button>
            )}
          </span>
        )}
      </footer>
    </section>
  );
}

/** 读数右边的几个小数 */
function Aside({ t }) {
  const day = store.day(store.today);
  const rows = [
    ui.countdown
      ? ['已学', fmt.clock(t.studied)]
      : t.extra
        ? ['额外学习', fmt.clock(t.extra)]
        : ['剩余', fmt.clock(t.left)],
    ['今天目标', t.target ? fmt.hm(t.target) : '休息日'],
    !single && ['今天合计', `${fmt.hm(day.studied / 60)} / ${fmt.hm(day.target)}`],
  ].filter(Boolean);
  return (
    <dl>
      {rows.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function State({ t }) {
  if (t.running) {
    const minutes = store.now().minute - t.since;
    return (
      <p>
        {fmt.time(t.since)} 开始，这一段 <b>{fmt.clock(minutes * 60)}</b>
      </p>
    );
  }
  if (t.otherRunning)
    return (
      <p>
        {t.otherRunning.name} 正在计时
        <button className="link" onClick={() => start(t.planId)}>
          换到这个
        </button>
      </p>
    );
  if (!t.target) return <p>今天是休息日</p>;
  if (t.left <= 30) return <p>今天目标已学完</p>;
  return <p>{t.studied > 0 ? '已暂停' : '今天还没开始'}</p>;
}

/** 今天的目标：一条带刻度的尺，和下面的片段一个画法 */
function Target({ t }) {
  const ref = useRef(null);
  const draw = useRef(null);
  draw.current = () => {
    const canvas = ref.current;
    if (!canvas) return;
    const { clientWidth: w, clientHeight: h } = canvas;
    const dpr = devicePixelRatio;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    const live = t.running;
    const studied = t.studied / 60;
    const max = Math.max(t.target, studied, 30) * (studied > t.target ? 1.02 : 1);
    const px = (m) => (m / max) * (w - 2) + 1;
    const [ink, dim, solid] = live ? ['#fff', '#8f9291', '#e6e8e7'] : [C.ink, '#6b6e6d', '#6b6e6d'];
    const top = 12;
    const tall = 14;
    if (t.target)
      hollow(ctx, { x: 1, y: top, w: px(t.target) - 1, h: tall }, { color: dim, dash: [3, 3] });
    fill(ctx, solid, 1, top, Math.max(0, px(Math.min(studied, t.target || studied)) - 1), tall);
    if (t.target && studied > t.target)
      clip(
        ctx,
        { x: px(t.target) + 1, y: top, w: px(studied) - px(t.target) - 1, h: tall },
        { live, extra: true },
      );
    // 每 5 分钟一格，隔多远写一次数看地方够不够
    const label = [15, 30, 60, 120].find((s) => px(s) - px(0) > 46) ?? 180;
    for (let m = 0; m <= max + 0.01; m += 5) {
      const size = m % label === 0 ? 7 : m % 15 === 0 ? 5 : 3;
      vline(ctx, dim, Math.min(w - 1, px(m)), top + tall + 3, size);
      if (m % label === 0 && m && px(m) < w - 34)
        text(ctx, fmt.hm(m), px(m), h - 1, {
          size: 11,
          align: 'center',
          color: live ? '#a9acab' : C.ink2,
        });
    }
    const end = t.target && studied > t.target ? t.target : max;
    text(ctx, fmt.hm(end), end === max ? w : px(end), h - 1, {
      size: 11,
      weight: 600,
      align: end === max ? 'right' : 'center',
      color: ink,
    });
    const x = Math.round(clamp(px(studied), 2, w - 2));
    fill(ctx, live ? C.accent : C.ink, x - 1, top - 6, 2, tall + 12);
    ctx.beginPath();
    ctx.moveTo(x - 6, top - 12);
    ctx.lineTo(x + 6, top - 12);
    ctx.lineTo(x + 6, top - 8);
    ctx.lineTo(x, top - 2);
    ctx.lineTo(x - 6, top - 8);
    ctx.fill();
  };
  useEffect(() => draw.current());
  useEffect(() => {
    const watch = new ResizeObserver(() => draw.current());
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return <canvas className="target" ref={ref} aria-hidden="true" />;
}
