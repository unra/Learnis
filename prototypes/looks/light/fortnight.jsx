// 最近 14 天，一天一块：宽是学了目标的几成，高是学了多久，没学的是坑。点一天打开那天。
import { useRef } from 'react';
import { TODAY, fmt, store } from '../store.js';
import { useRelief, useSize } from './ui.jsx';
import { paint } from './plan.js';

const textOf = (d) => (d.studied ? `学了 ${fmt.seconds(d.studied)}` : d.target ? '没学' : '休息日');

/** small 是放在右边板上的窄的那种 */
export function Fortnight({ plan, goDay, small }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const cell = w / 14;
  const wide = Math.max(8, small ? Math.round(cell) - 4 : Math.min(46, cell - 12));
  const [deep, foot] = small ? [10, 32] : [16, 40];
  const color = store.mode === 'single' ? 'white' : plan.id;
  useRelief(ref, (pen) =>
    plan.recent.forEach((d, i) => {
      const got = d.studied / 60;
      const x = Math.round(i * cell);
      const cut = Math.round(wide * (d.target ? Math.min(1, got / d.target) : 1));
      const high = Math.max(3, Math.min(h - foot - 20, got * 0.22));
      const now = d.date === TODAY && color === 'white';
      if (got) pen.box(x, h - foot, cut, deep, high, paint(now ? 'live' : color));
      if (d.target && cut < wide - 1)
        pen.box(x + cut + 2, h - foot + 1, wide - cut - 2, deep - 2, -4);
    }),
  );
  return (
    <div ref={ref} data-z="" className={`fortnight ${small ? 'small' : ''}`}>
      {plan.recent.map((d, i) => (
        <button
          key={d.date}
          type="button"
          className={d.date === TODAY ? 'now' : ''}
          style={{ left: i * cell - 2, width: wide + 4 }}
          data-tip={`${fmt.dayName(d.date)}，${textOf(d)}`}
          onClick={() => goDay(d.date)}
        >
          {small && i % 2 === 0 ? '' : Number(d.date.slice(8))}
        </button>
      ))}
    </div>
  );
}
