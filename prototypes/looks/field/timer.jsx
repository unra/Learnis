// 计时区：读数可以左右拖着改，慢拖一格一格走，快拖跨度大
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { fmt, store } from '../store.js';
import { Crop, Digits, openMenu, preview, useStore } from './ui.jsx';

const single = store.mode === 'single';

export function Timer() {
  useStore(true);
  const [mode, setMode] = useState('left');
  const [, redraw] = useState(0);
  const drag = useRef(null);
  const t = store.timer();
  useEffect(() => {
    const fn = () => redraw((n) => n + 1);
    preview.fns.add(fn);
    return () => preview.fns.delete(fn);
  }, []);

  const studied = Math.max(0, t.studied + preview.of(t.planId));
  const goal = t.target * 60;
  const over = goal > 0 && studied >= goal;
  const left = mode === 'left' && goal > 0;
  const value = left ? Math.abs(goal - studied) : studied;
  const stage = single && store.plan(t.planId).current;

  const down = (e) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      x: e.clientX,
      at: e.timeStamp,
      seconds: 0,
      base: t.studied,
      sign: left && !over ? -1 : 1,
    };
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const [dx, dt] = [e.clientX - d.x, Math.max(1, e.timeStamp - d.at)];
    const speed = Math.abs(dx) / dt; // 像素每毫秒
    d.seconds += dx * (1 + 44 * Math.min(1, speed / 1.6) ** 1.5) * d.sign;
    d.seconds = Math.max(-d.base, d.seconds);
    Object.assign(d, { x: e.clientX, at: e.timeStamp });
    preview.set(t.planId, Math.round(d.seconds));
  };
  const up = () => {
    if (!drag.current) return;
    const seconds = preview.of(t.planId);
    drag.current = null;
    preview.set(0, 0);
    if (Math.abs(seconds) >= 1) store.correct(t.planId, seconds);
  };
  const text = fmt.clock(value);
  const fixed = store.day(store.today).corrections.find((c) => c.planId === t.planId);

  return (
    <section className="timer" data-running={t.running || undefined}>
      <header>
        {!single && <Crop id={t.planId} />}
        <h2>{t.plan.name}</h2>
        {stage && store.plan(t.planId).staged && <span>{stage.name}</span>}
        {goal > 0 && (
          <div className="switch" role="group" aria-label="读数">
            {[
              ['left', over ? '额外学习' : '剩余'],
              ['done', '已学'],
            ].map(([id, name]) => (
              <button key={id} aria-pressed={mode === id} onClick={() => setMode(id)}>
                {name}
              </button>
            ))}
          </div>
        )}
      </header>
      <div
        className="reading"
        role="timer"
        aria-label={`${left ? (over ? '额外学习' : '剩余') : '已学'} ${text}`}
        data-tip="左右拖动调整时间"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) =>
          openMenu(e, [
            { label: t.running ? '暂停' : '开始', key: '空格', run: store.toggle },
            {
              label: '撤掉今天的手动修正',
              off: !fixed,
              run: () => store.removeCorrection(fixed.id),
            },
          ])
        }
      >
        <Digits text={(left && over ? '+' : '') + text} height={76} />
      </div>
      <footer>
        <button className="main" onClick={store.toggle} data-tip="空格">
          {t.running ? (
            <Pause size={14} fill="currentColor" strokeWidth={0} />
          ) : (
            <Play size={14} fill="currentColor" strokeWidth={0} />
          )}
          {t.running ? '暂停' : '开始'}
        </button>
        <p>
          {goal > 0 ? (
            <>
              {over ? '目标已学完' : `已学 ${fmt.hm(studied / 60)}`}，今天目标 {fmt.hm(t.target)}
            </>
          ) : (
            '今天没有安排'
          )}
          <br />
          <small>
            {t.running
              ? `${fmt.time(t.since)} 开始`
              : t.otherRunning
                ? `${t.otherRunning.name}正在计时`
                : t.studied
                  ? '暂停中'
                  : '还没开始'}
          </small>
        </p>
      </footer>
    </section>
  );
}
