// 底下的时间尺：整个计划从开始到期限的每一天。拖着走，植物就跟着长到那一天。
import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, diffDays, fmt, range, store } from '../store.js';
import { useData } from './ui.jsx';
import { forecast } from './today.jsx';

/** 元素现在多大 */
export function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState([0, 0]);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, ...size];
}

export function Ruler({ date, focus, single, onDay, onHint }) {
  useData();
  const [ref, width] = useSize();
  const plans = store.plans();
  const from = plans.reduce((a, p) => (p.start < a ? p.start : a), plans[0].start);
  const to = plans.reduce((a, p) => (p.due > a ? p.due : a), plans[0].due);
  const step = width / (diffDays(from, to) + 1);
  const x = (d) => diffDays(from, d) * step;
  const row = single ? 34 : Math.min(13, 52 / plans.length);
  const top = single ? 16 : 4;
  const height = top + (single ? row : row * plans.length) + 16;
  const months = range(from, to).filter((d) => d.endsWith('-01'));
  const pick = (e) => {
    const box = ref.current.getBoundingClientRect();
    const i = Math.min(diffDays(from, to), Math.max(0, Math.floor((e.clientX - box.left) / step)));
    return addDays(from, i);
  };
  const hint = (d) => {
    const entry = store.day(d).entries.find((e) => e.planId === focus);
    if (!entry) return onHint(`${fmt.date(d)} ${fmt.weekday(d)}`);
    const studied = entry.studied
      ? `学了 ${fmt.seconds(entry.studied)}`
      : d > store.today
        ? ''
        : entry.target
          ? '没学'
          : '';
    return onHint(
      [
        `${fmt.date(d)} ${fmt.weekday(d)}`,
        studied,
        entry.target ? `目标 ${fmt.minutes(entry.target)}` : '休息日',
      ]
        .filter(Boolean)
        .join(' · '),
    );
  };
  const down = (e) => {
    if (e.button) return;
    e.preventDefault();
    onDay(pick(e));
    const move = (ev) => {
      onDay(pick(ev));
      hint(pick(ev));
    };
    const up = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };
  const bars = (plan, base, tall) =>
    plan.days.map((d) => {
      const h = Math.min(
        tall,
        (d.studied / 60 / (single ? 180 : Math.max(plan.daily * 1.3, 60))) * tall,
      );
      if (!h)
        return d.target && d.date < store.today ? (
          <rect
            key={d.date}
            x={x(d.date)}
            y={base - 1}
            width={Math.max(1, step - 0.6)}
            height={1}
            opacity=".5"
          />
        ) : null;
      return (
        <rect
          key={d.date}
          x={x(d.date)}
          y={base - h}
          width={Math.max(1, step - 0.6)}
          height={h}
          opacity={d.date > date ? 0.35 : d.studied / 60 >= d.target - 0.5 ? 1 : 0.62}
        />
      );
    });
  const stages = single && plans[0].staged ? plans[0].stages.filter((s) => s.start) : [];
  const ahead = single ? forecast(plans[0]) : null;
  return (
    <section className="ruler glass" aria-label="时间尺">
      <div
        ref={ref}
        onPointerDown={down}
        onPointerMove={(e) => hint(pick(e))}
        onPointerLeave={() => onHint('')}
      >
        {width > 0 && (
          <svg width={width} height={height}>
            {months.map((d) => (
              <g key={d} className="month">
                <line x1={x(d)} x2={x(d)} y1={top} y2={height - 3} />
                {step * 30 > 34 && x(d) < width - 24 && (
                  <text x={x(d) + 4} y={height - 3}>
                    {Number(d.slice(5, 7))}月
                  </text>
                )}
              </g>
            ))}
            {stages.map((s) => {
              const end = s.end ?? s.due ?? store.today;
              return (
                <g key={s.id} className="stage" data-state={s.state}>
                  <line x1={x(s.start) + 1} x2={x(end) + step - 1} y1={12.5} y2={12.5} />
                  <text x={x(s.start) + 1} y={8.5}>
                    {s.name}
                  </text>
                  {s.state === 'current' && s.due && (
                    <line
                      className="due"
                      x1={x(s.due) + step}
                      x2={x(s.due) + step}
                      y1={8}
                      y2={top + row}
                    />
                  )}
                </g>
              );
            })}
            {ahead && (
              <g className="ahead">
                <line
                  x1={x(store.today) + step}
                  x2={x(ahead.date)}
                  y1={top + row - 0.5}
                  y2={top + row - 0.5}
                />
                <circle cx={x(ahead.date)} cy={top + row - 0.5} r="2.5" />
              </g>
            )}
            {plans.map((plan, i) => {
              const base = top + (single ? row : row * (i + 1) - 1);
              return (
                <g
                  key={plan.id}
                  className="lane"
                  data-dim={(!single && plan.id !== focus) || undefined}
                  style={{ fill: `var(--plan-${plan.id})`, stroke: `var(--plan-${plan.id})` }}
                >
                  {!single && (
                    <line
                      className="base"
                      x1={x(plan.start)}
                      x2={x(plan.due)}
                      y1={base + 0.5}
                      y2={base + 0.5}
                    />
                  )}
                  {bars(plan, base, row - (single ? 2 : 3))}
                  {!single && (
                    <line
                      className="due"
                      x1={x(plan.due)}
                      x2={x(plan.due)}
                      y1={base - row + 4}
                      y2={base + 1}
                    />
                  )}
                </g>
              );
            })}
            {date !== store.today && (
              <line
                className="today"
                x1={x(store.today) + step / 2}
                x2={x(store.today) + step / 2}
                y1={top}
                y2={height - 14}
              />
            )}
            <g className="head" transform={`translate(${Math.round(x(date) + step / 2)} 0)`}>
              <line x1="0.5" x2="0.5" y1={top - 2} y2={height - 14} />
              <path
                d={`M-3.5 ${height - 9}L0.5 ${height - 15}L4.5 ${height - 9}V${height - 2}H-3.5Z`}
              />
            </g>
          </svg>
        )}
      </div>
    </section>
  );
}
