// 月历页：中间是按周重排的格子，右边是这个月和选中那天。
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmt, store } from '../store.js';
import { ink } from './chart.js';
import { Adjustments, DayHead, Records, Roster, Section, Todos } from './day.jsx';
import { drawWreath, sectors } from './hive.js';
import { sizeCanvas } from './chart.js';
import { Btn, IconBtn, useDesk } from './ui.jsx';
import { createWeeks } from './weeks.js';

const many = store.mode === 'multi';
const spots = sectors(store.plans());
/** 每个计划一种深浅，平时学得越多越深 */
const tones = new Map(
  store
    .plans()
    .toSorted((a, b) => b.daily - a.daily)
    .map((p, i) => [p.id, ink.level[many ? ([4, 3, 2, 1][i] ?? 0) : 4]]),
);

export const shiftMonth = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  const at = y * 12 + m - 1 + n;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
};

export function MonthView({ version }) {
  const desk = useDesk();
  const box = useRef(null);
  const canvas = useRef(null);
  const [weeks, setWeeks] = useState(null);
  const [hover, setHover] = useState(null);
  const { month, setMonth, focus } = desk;
  const scrolled = useRef(null);

  useLayoutEffect(() => {
    const made = createWeeks(canvas.current, ink);
    setWeeks(made);
    desk.weeks.current = made;
    const watch = new ResizeObserver(([e]) =>
      made.resize(e.contentRect.width, e.contentRect.height),
    );
    watch.observe(box.current);
    const wheel = (e) => {
      e.preventDefault();
      const now = made.scroll(Math.max(-90, Math.min(90, e.deltaY)));
      scrolled.current = now;
      setMonth(now);
    };
    const el = box.current;
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      watch.disconnect();
      el.removeEventListener('wheel', wheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 滚动带来的换月不再挪位置
  const first = useRef(true);
  useEffect(() => {
    if (!weeks) return;
    if (scrolled.current !== month) weeks.show(month, !first.current);
    if (first.current) weeks.arrive(desk.origin.current ?? []);
    desk.origin.current = null;
    scrolled.current = null;
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weeks, month]);
  useEffect(() => {
    weeks?.setLook({ month, date: desk.date, hover, spots, tones, planId: focus });
  }, [weeks, month, desk.date, hover, focus, version]);
  useEffect(() => {
    if (!hover) return desk.note('');
    const day = store.day(hover);
    const list = day.entries
      .filter((e) => e.target || e.studied)
      .map(
        (e) => `${many ? `${e.plan.name} ` : ''}${fmt.hm(e.studied / 60)} / ${fmt.hm(e.target)}`,
      );
    desk.note(`${fmt.date(hover)} ${fmt.weekdayShort(hover)}　${list.join('　') || '休息日'}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hover]);

  const hit = (e) => {
    const r = box.current.getBoundingClientRect();
    return weeks.hit(e.clientX - r.left, e.clientY - r.top);
  };
  return (
    <div
      ref={box}
      className="map month"
      onPointerMove={(e) => {
        const d = weeks && hit(e);
        if (d !== hover) setHover(d);
      }}
      onPointerLeave={() => setHover(null)}
      onClick={(e) => {
        const d = hit(e);
        if (d) desk.setDate(d);
      }}
      onDoubleClick={(e) => {
        const d = hit(e);
        if (d) desk.go('today', d);
      }}
      onContextMenu={(e) => {
        const date = hit(e);
        if (date) desk.cellMenu(e, { date, planId: null });
        else e.preventDefault();
      }}
    >
      <canvas ref={canvas} />
    </div>
  );
}

/** 图例：这个计划占一圈里的哪一段 */
function Place({ planId, size = 34 }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const ctx = sizeCanvas(ref.current, size, size);
    ctx.clearRect(0, 0, size, size);
    const rows = store.plans().map((p) => ({
      planId: p.id,
      target: 60,
      studied: p.id === planId ? 3600 : 0,
      tone: tones.get(p.id),
      faded: p.id !== planId,
    }));
    drawWreath(ctx, ink, spots, rows, { x: size / 2, y: size / 2, size: size * 0.92, ahead: true });
  }, [planId, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} aria-hidden="true" />;
}

export function MonthDock() {
  const desk = useDesk();
  const { month, setMonth, focus, setFocus } = desk;
  const [y, m] = month.split('-').map(Number);
  const sum = store.month(y, m);
  const past = sum.days.filter((d) => d.target && d.date <= store.today);
  const met = past.filter((d) => ['done', 'overtime'].includes(d.status)).length;
  const short = past.filter((d) => d.status === 'missed').length;
  const moved = sum.days.filter((d) => d.adjusted).length;
  return (
    <>
      <header className="monthhead">
        <h2>
          {y}年{m}月
        </h2>
        <nav>
          {month !== store.today.slice(0, 7) && (
            <Btn small onClick={() => setMonth(store.today.slice(0, 7))}>
              回到本月
            </Btn>
          )}
          <IconBtn label="上个月" onClick={() => setMonth(shiftMonth(month, -1))}>
            <ChevronLeft size={16} />
          </IconBtn>
          <IconBtn label="下个月" onClick={() => setMonth(shiftMonth(month, 1))}>
            <ChevronRight size={16} />
          </IconBtn>
        </nav>
        <p className="figure">
          <b>{fmt.hours(sum.studied / 60)}</b> / {fmt.hours(sum.target)} 小时
        </p>
        <p>
          达标 {met} 天{short > 0 && `，没学够 ${short} 天`}
          {moved > 0 && `，${moved} 天有调整`}
        </p>
      </header>
      {many && sum.plans.length > 0 && (
        <ul className="roster places">
          {sum.plans.map((row) => (
            <li key={row.plan.id} className={focus === row.plan.id ? 'sel' : ''}>
              <button
                type="button"
                className="pick"
                aria-pressed={focus === row.plan.id}
                data-tip={focus === row.plan.id ? '看全部' : '只看这个计划'}
                onClick={() => setFocus(focus === row.plan.id ? null : row.plan.id)}
              >
                <Place planId={row.plan.id} />
                <span>{row.plan.name}</span>
                <em>
                  <b>{fmt.hours(row.studied / 60)}</b> / {fmt.hours(row.target)}
                </em>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="scroll">
        <DayHead date={desk.date} />
        {many && (
          <Section title="各计划">
            <Roster date={desk.date} />
          </Section>
        )}
        <Records date={desk.date} />
        <Todos date={desk.date} />
        <Adjustments date={desk.date} />
      </div>
    </>
  );
}
