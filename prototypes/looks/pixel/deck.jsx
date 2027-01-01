// 计时区：今天学的这一片、大读数、开始暂停、一天里哪几段在学。
import { useEffect, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { litColor, patch, sheet } from './paint.js';
import { Reading, reading } from './reading.jsx';
import { Button, Icon, Px, set, snap, tipAt, ui, useData, useTick } from './ui.jsx';
import { COLS, dayIn, worldOf } from './world.js';

const multi = store.mode === 'multi';
const EMPTY = 0x33141414; // 还没学的块：在底色上压暗一点

/** 正在过去的这一分钟：一块里再分小格，一秒亮一点 */
export function Minute({ size, style }) {
  const canvas = useRef(null);
  const paint = () => {
    const out = sheet(canvas.current, size, size);
    const on = ((Math.floor(store.timer().studied) % 60) / 60) * size * size;
    for (let i = 0; i < out.px.length; i++) out.px[i] = i < on ? 0xffeafbff : 0xff14151a;
    out.show();
  };
  useEffect(paint);
  useTick(paint);
  return <canvas ref={canvas} className="minute" style={{ width: size, height: size, ...style }} />;
}

/** 今天这一片：一行 15 分钟，够十行就把块缩小 */
function TodayPatch({ t, shift }) {
  const canvas = useRef(null);
  const world = worldOf(t.planId);
  const today = dayIn(world, store.today);
  const count = Math.max(0, Math.floor((t.studied + shift) / 60));
  const rows = Math.max(1, Math.ceil(Math.max(count + 1, t.target) / COLS));
  const block = rows <= 10 ? 8 : rows <= 14 ? 6 : rows <= 22 ? 4 : 2;
  useEffect(() => {
    const out = sheet(canvas.current, COLS, rows);
    patch(out, world, { from: today.from, to: today.from + count, target: t.target }, 0, 0, EMPTY);
    out.show();
  });
  const size = snap(block);
  return (
    <div className="today-patch" data-tip={`今天 ${fmt.minutes(count)}，一块 1 分钟`}>
      <canvas ref={canvas} style={{ width: COLS * size, height: rows * size }} />
      {t.running && !shift && (
        <Minute
          size={block}
          style={{ left: (count % COLS) * size, top: Math.floor(count / COLS) * size }}
        />
      )}
    </div>
  );
}

/** 一天里哪几段在学：一列一刻钟，一块一分钟 */
function Clock() {
  const canvas = useRef(null);
  const day = store.day(store.today);
  const first = day.sessions.some((s) => s.from < 360) ? 0 : 6;
  const cols = (24 - first) * 4;
  const size = snap(first ? 4 : 3);
  const now = store.now().minute;
  useEffect(() => {
    const out = sheet(canvas.current, cols, COLS);
    const fill = (minute, color) => {
      const m = minute - first * 60;
      if (m >= 0 && m < cols * COLS) out.px[(m % COLS) * cols + Math.floor(m / COLS)] = color;
    };
    for (let m = 0; m < cols * COLS; m++) {
      const at = first * 60 + m;
      fill(at, at < now ? 0x30141414 : at % 180 < COLS ? 0x24141414 : 0x14141414);
    }
    const used = {};
    for (const s of day.sessions) {
      const world = worldOf(s.planId);
      const from = dayIn(world, store.today).from;
      for (let m = Math.floor(s.from); m < Math.floor(s.to); m++) {
        used[s.planId] = (used[s.planId] ?? -1) + 1;
        fill(m, litColor(world, from + used[s.planId]));
      }
    }
    fill(Math.floor(now), 0xff1a1514);
    out.show();
  });
  const find = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const col = Math.floor((e.clientX - box.left) / size);
    const minute = first * 60 + col * COLS + Math.floor((e.clientY - box.top) / size);
    return day.sessions.find((s) => minute >= Math.floor(s.from) && minute < Math.ceil(s.to));
  };
  return (
    <div className="clock">
      <div className="clock-head">
        今天
        <span className="push">
          <Px t={`${fmt.hm(day.studied / 60)}/${fmt.hm(day.target)}`} />
        </span>
      </div>
      <canvas
        ref={canvas}
        style={{ width: cols * size, height: COLS * size }}
        onPointerMove={(e) => {
          const s = find(e);
          tipAt(
            s &&
              `${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}，${multi ? `${s.plan.name}，` : ''}${fmt.minutes(s.to - s.from)}`,
            e.clientX,
            e.clientY,
          );
        }}
        onPointerLeave={() => tipAt(null)}
        onClick={(e) => {
          const s = find(e);
          if (s) set({ page: 'today', date: store.today, selected: { kind: 'session', id: s.id } });
        }}
      />
      <div className="hours">
        {Array.from({ length: (24 - first) / 3 }, (_, i) => (
          <span key={i} style={{ width: 12 * size }}>
            <Px t={first + i * 3} />
          </span>
        ))}
      </div>
    </div>
  );
}

export function Deck() {
  useData();
  const [shift, setShift] = useState(0); // 拖动读数时，已学变化了几秒
  const t = store.timer();
  const plan = store.plan(t.planId);
  const { plus } = reading(t);
  // 只有一个计划时名字写在星球旁边，这里写正在学的阶段
  const stage = plan.staged && plan.current?.start <= store.today && plan.current;
  const fix = store.day(store.today).corrections.find((c) => c.planId === t.planId);
  const change = (fix?.seconds ?? 0) + shift;
  return (
    <section className="deck" aria-label="计时">
      <div className="deck-col">
        <div className="deck-head">
          <Px t={`${fmt.hm((t.studied + shift) / 60)}${t.target ? `/${fmt.hm(t.target)}` : ''}`} />
          {!t.target && <small>今天休息</small>}
        </div>
        <TodayPatch t={t} shift={shift} />
      </div>
      <div className="deck-col">
        <div className="deck-head">
          {(multi || !stage) && <b>{plan.name}</b>}
          {stage && (multi ? <span>{stage.name}</span> : <b>{stage.name}</b>)}
          {t.target > 0 && (
            <span className="push seg">
              {[
                ['left', plus ? '额外' : '剩余'],
                ['done', '已学'],
              ].map(([key, name]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={ui.shown === key}
                  onClick={() => set({ shown: key })}
                >
                  {name}
                </button>
              ))}
            </span>
          )}
        </div>
        <Reading onShift={setShift} />
      </div>
      <div className="deck-col deck-act">
        <div className="deck-head">
          {change !== 0 && (
            <>
              <span data-tip="手动修正">
                <Px t={`${change > 0 ? '+' : '-'}${fmt.clock(change)}`} />
              </span>
              {fix && !shift && (
                <Button
                  icon="undo"
                  kind="flat"
                  tip="撤销手动修正"
                  onClick={() => store.removeCorrection(fix.id)}
                />
              )}
            </>
          )}
        </div>
        <small>
          {t.running
            ? `${fmt.time(t.since)} 开始`
            : t.otherRunning
              ? `${t.otherRunning.name} 正在计时`
              : t.studied
                ? '已暂停'
                : '还没开始'}
        </small>
        <button type="button" className="btn main go" onClick={store.toggle} data-tip="空格">
          <Icon name={t.running ? 'pause' : 'play'} />
          {t.running ? '暂停' : '开始'}
        </button>
      </div>
      <Clock />
    </section>
  );
}
