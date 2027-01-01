// 底部固定的一条：计时读数、开始暂停、换计划、前后的日子。切到哪一页它都在。
import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, diffDays, fmt, store, TODAY, weekdayOf } from '../store.js';
import { digit } from './cable.js';
import { drag } from './graph.jsx';
import { Icon } from './kit.jsx';
import { Live } from './nodes.jsx';
import { COLORS, single, ui, useData, useTick, useUI } from './ui.js';

const W = 21;
const H = 36;
const GAP = 4;
const CELL = W + GAP * 3 + 7;

/** 读数要显示的字：今天学够以后换成额外学习，前面带加号 */
function reading(studied, target, elapsed) {
  if (elapsed || !target) return fmt.clock(studied);
  const rest = target * 60 - studied;
  return rest > 0 ? fmt.clock(Math.ceil(rest)) : `+${fmt.clock(-rest)}`;
}

/** 排线弯成的大数字。时、分、秒各自能上下拖：慢拖一格一格，快拖跨得远 */
function Digits() {
  const { elapsed } = useUI();
  const t = store.timer();
  const [text, setText] = useState('');
  const [round, setRound] = useState(null); // 这一轮调了多少秒
  const held = useRef(null); // 拖动时冻住的「已学」秒数
  const timer = useRef(0);
  const extra = !elapsed && t.target > 0 && t.studied >= t.target * 60;

  useTick(() => {
    const now = store.timer();
    setText(reading(held.current ?? now.studied, now.target, elapsed));
  });

  const limit = (v) => Math.min(store.now().minute * 60, Math.max(0, v));
  const finish = (planId, total) => {
    clearTimeout(timer.current);
    setRound({ planId, total });
    timer.current = setTimeout(() => setRound(null), 5000);
  };
  const grab = (e, unit) => {
    if (e.button) return;
    const { planId, studied } = store.timer();
    const before = round?.planId === planId ? round.total : 0;
    const sign = elapsed || extra || !t.target ? 1 : -1;
    let sum = 0;
    let last = e.timeStamp;
    held.current = studied;
    drag(
      e,
      (_, dy, ev) => {
        const speed = Math.abs(dy) / Math.max(1, ev.timeStamp - last);
        last = ev.timeStamp;
        sum -= (dy / 15) * (1 + Math.max(0, speed - 0.4) * 5);
        held.current = limit(studied + sign * Math.round(sum) * unit);
        clearTimeout(timer.current);
        setRound({ planId, total: before + Math.round(held.current - studied) });
        setText(reading(held.current, store.timer().target, elapsed));
      },
      () => {
        // 从手里的数接着走：补上的是「手里的数」和「现在的数」之间的差
        const change = Math.round(held.current - studied);
        const fix = held.current - store.timer().studied;
        held.current = null;
        if (!change) return before ? finish(planId, before) : setRound(null);
        store.correct(planId, fix);
        finish(planId, before + change);
      },
      'grabbing',
    );
  };
  const roll = (e, unit) => {
    const { planId, studied } = store.timer();
    const sign = elapsed || extra || !t.target ? 1 : -1;
    const change = limit(studied - Math.sign(e.deltaY) * sign * unit) - studied;
    store.correct(planId, change);
    finish(planId, (round?.planId === planId ? round.total : 0) + Math.round(change));
  };

  // 从右往左分组：秒、分、时
  const chars = [...text];
  const plus = chars[0] === '+';
  const groups = (plus ? text.slice(1) : text).split(':');
  const units = [3600, 60, 1].slice(3 - groups.length);
  let x = plus ? 26 : 0;
  const width = x + groups.join('').length * CELL + (groups.length - 1) * 13;
  const names = { 3600: '小时', 60: '分钟', 1: '秒' };
  return (
    <div className={`digits ${t.running ? 'live' : ''}`}>
      <svg width={width} height={H + GAP * 3} role="timer" aria-label={text}>
        {plus && <path className="sign" d="M2 24H18M10 16V32" />}
        {groups.map((g, i) => {
          const from = x;
          x += g.length * CELL + 13;
          return (
            <g key={units[i]}>
              {i > 0 && <path className="sign" d={`M${from - 13} 16h6M${from - 13} 32h6`} />}
              {[...g].map((c, j) => (
                <path
                  key={j}
                  d={digit(c, W, H, GAP)}
                  transform={`translate(${from + j * CELL} 0)`}
                />
              ))}
              <rect
                x={from - 2}
                width={g.length * CELL - 2}
                height={H + GAP * 3}
                onPointerDown={(e) => grab(e, units[i])}
                onWheel={(e) => roll(e, units[i])}
                data-tip={`上下拖，调整${names[units[i]]}`}
              />
            </g>
          );
        })}
      </svg>
      {round && (
        <output className={round.total < 0 ? 'less' : ''}>
          {round.total < 0 ? '−' : round.total ? '+' : '±'}
          {fmt.clock(round.total)}
          {held.current === null && round.total !== 0 && (
            <button
              onClick={() => {
                store.correct(round.planId, -round.total);
                setRound(null);
              }}
            >
              撤销
            </button>
          )}
        </output>
      )}
    </div>
  );
}

export function Dock() {
  const { elapsed } = useUI();
  useData();
  const t = store.timer();
  const stage = store.plan(t.planId);
  const extra = t.target > 0 && t.studied >= t.target * 60;
  return (
    <footer className="dock">
      <div className="timer">
        <p className="what">
          <b>{t.plan.name}</b>
          {stage.staged && stage.current && <span>{stage.current.name}</span>}
          <span className="toggle" role="group" aria-label="读数">
            <button className={elapsed ? '' : 'on'} onClick={() => ui.set({ elapsed: false })}>
              {extra ? '额外' : '剩余'}
            </button>
            <button className={elapsed ? 'on' : ''} onClick={() => ui.set({ elapsed: true })}>
              已学
            </button>
          </span>
        </p>
        <Digits />
        <button
          className={`play ${t.running ? 'live' : ''}`}
          onClick={store.toggle}
          data-tip={t.running ? '暂停（空格）' : '开始（空格）'}
        >
          <Icon name={t.running ? 'pause' : 'play'} />
          {t.running ? '暂停' : '开始'}
        </button>
      </div>
      <div className="strip">
        {!single && <Jacks planId={t.planId} running={t.running} />}
        <Chain />
      </div>
    </footer>
  );
}

/** 多计划：一排插口，点哪个就换到哪个，正在计时的话接着给它计时 */
function Jacks({ planId, running }) {
  return (
    <div className="jacks" role="group" aria-label="换计划">
      {store.day(TODAY).entries.map((e) => (
        <button
          key={e.planId}
          className={`${e.planId === planId ? 'on' : ''} ${running && e.planId === planId ? 'live' : ''}`}
          style={{
            '--c': COLORS[e.planId],
            '--v': e.target ? Math.min(1, e.studied / 60 / e.target) : 0,
          }}
          onClick={() =>
            e.planId !== planId && (running ? store.start(e.planId) : store.select(e.planId))
          }
          onDoubleClick={() => store.start(e.planId)}
          data-tip={`${e.plan.name}，今天 ${fmt.hm(e.studied / 60)} / ${fmt.hm(e.target)}`}
        >
          <span>{e.plan.name}</span>
          <Live
            className={e.left ? 'rest' : ''}
            get={() => {
              const now = store.day(TODAY).entries.find((it) => it.planId === e.planId);
              if (!now.target) return now.studied ? fmt.hm(now.studied / 60) : '休息';
              return now.left ? fmt.hm(Math.ceil(now.left / 60)) : '学完';
            }}
          />
        </button>
      ))}
    </div>
  );
}

/** 一串日子：实的是学满的，缺口是没学够，圈是还没到 */
function Chain() {
  const { page, date, month } = useUI();
  const ref = useRef(null);
  const [count, setCount] = useState(0);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setCount(Math.floor((e.contentRect.width + 4) / 32)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  // 看的日子太远就把它放到中间，否则一直以今天为准
  const ahead = Math.min(6, Math.floor(count / 3));
  let first = addDays(TODAY, ahead - count + 1);
  const off = diffDays(first, date);
  if (off < 0 || off >= count) first = addDays(date, -Math.floor(count / 2));
  const pick = (d) => {
    if (page === 'today') ui.set({ date: d, selected: [], split: null });
    else if (page === 'month')
      ui.set({ month: d.split('-').slice(0, 2).map(Number), selected: [`t${d}`], date: d });
    else ui.open(d);
  };
  return (
    <div className="chain" ref={ref}>
      {Array.from({ length: count }, (_, i) => addDays(first, i)).map((d) => {
        const day = store.day(d);
        const shown = page === 'today' && d === date;
        const within =
          page === 'month' && d.startsWith(`${month[0]}-${String(month[1]).padStart(2, '0')}`);
        return (
          <button
            key={d}
            className={`${day.status} ${d === TODAY ? 'now' : ''} ${shown ? 'on' : ''} ${within ? 'within' : ''} ${d > TODAY ? 'later' : ''} ${day.adjusted ? 'moved' : ''}`}
            style={{
              '--v': day.target ? Math.min(1, day.studied / 60 / day.target) : day.studied ? 1 : 0,
            }}
            onClick={() => pick(d)}
            data-tip={`${fmt.date(d)} ${fmt.weekday(d)}，${day.target ? `${fmt.hm(day.studied / 60)} / ${fmt.hm(day.target)}` : day.studied ? `休息日，学了 ${fmt.hm(day.studied / 60)}` : '休息日'}`}
          >
            <i>{Number(d.slice(8))}</i>
            <small>
              {d.endsWith('-01') ? `${Number(d.slice(5, 7))}月` : weekdayOf(d) === 0 ? '周一' : ''}
            </small>
          </button>
        );
      })}
    </div>
  );
}
