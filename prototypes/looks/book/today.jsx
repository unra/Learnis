// 今天：单计划是一整本摊开的书；多计划在左边多一摞书和今天全部的记录
import { useState } from 'react';
import { fmt, store, TODAY } from '../store.js';
import { hm, lookVars, pagesOf, placeOf } from './book.js';
import { ChapterPage } from './chapter.jsx';
import { DayPage, openRecord } from './day.jsx';
import { Spread } from './spread.jsx';
import { openMenu, Splitter, useData, useLive, useSize } from './ui.jsx';

/** 封面图案：一周七栏，哪天学就印哪一栏。每本书的学习日不一样，图案就不一样 */
export const Bars = ({ plan }) => (
  <span className="bars" aria-hidden="true">
    {Array.from({ length: 7 }, (_, d) => (
      <i key={d} className={plan.weekdays.includes(d) ? 'on' : ''} />
    ))}
  </span>
);

/** 一摞书：平放，书脊朝外。厚薄是有多少页，长短是每天多少分钟；今天还要学的抽出来一点 */
function Pile({ planId, date, open }) {
  useLive(() => Math.floor(store.day(TODAY).studied / 60));
  const day = store.day(date);
  const running = store.timer().running ? store.timer().planId : store.timer().otherRunning?.id;
  const pending = store.pending();
  const [box, size] = useSize();
  return (
    <ol className="pile" ref={box}>
      {store.plans().map((plan) => {
        const entry = day.entries.find((e) => e.planId === plan.id);
        const pages = pagesOf(plan.id).length;
        const height = Math.round(19 + pages * 0.33);
        // 最长的书（每天学得最多的）留出抽出来的余地
        const length = Math.round((size?.w ?? 210) - 36 - (150 - Math.min(150, plan.daily)) * 0.12);
        const tall = height > 48;
        const ems = [...plan.name].reduce((sum, c) => sum + (c > '\u2e7f' ? 1 : 0.56), 0);
        const font = Math.min(26, height * 0.3, (length - (tall ? 44 : 78)) / ems);
        const todo = entry?.target > 0 && entry.left > 30;
        const state = plan.id === planId ? 'opened' : todo ? 'out' : '';
        const text = !entry
          ? ''
          : !entry.target
            ? '休息'
            : date > TODAY
              ? fmt.hm(entry.target)
              : entry.left > 30
                ? `${tall ? '剩 ' : ''}${hm(entry.left)}`
                : entry.extra >= 60
                  ? `+${hm(entry.extra)}`
                  : '达标';
        return (
          <li
            key={plan.id}
            className={state}
            style={{ ...lookVars(plan.id), height, width: length }}
          >
            {pending.some((p) => p.planId === plan.id) && (
              <i className="peek" data-tip="有没学够的，还没安排" />
            )}
            <button
              className="spine"
              aria-pressed={plan.id === planId}
              style={{ '--size': `${Math.max(12.5, font).toFixed(1)}px` }}
              onClick={() => open(plan.id)}
              onDoubleClick={() => store.start(plan.id)}
              data-tip={tall ? undefined : plan.name}
              onContextMenu={(e) =>
                openMenu(e, [
                  running === plan.id
                    ? { label: '暂停', hint: '空格', run: () => store.toggle() }
                    : { label: '开始', hint: '双击', run: () => store.start(plan.id) },
                  { label: '翻开', disabled: plan.id === planId, run: () => open(plan.id) },
                  '-',
                  {
                    label: '补录…',
                    disabled: date > TODAY,
                    run: () => openRecord(e.target, date, plan.id),
                  },
                ])
              }
            >
              <Bars plan={plan} />
              <span className={tall ? 'stacked' : 'inline'}>
                <span className="title">{plan.name}</span>
                <span className="amount">
                  {running === plan.id && <i className="going" aria-label="正在计时" />}
                  {text}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** 这一天从早到晚，几本书的记录放在一起。空的地方拖一段就是补录 */
function Hours({ date, planId, open }) {
  const minute = useLive(() => Math.floor(store.now().minute));
  const day = store.day(date);
  const first = Math.min(8, ...day.sessions.map((s) => Math.floor(s.from / 60)));
  const last = Math.max(22, ...day.sessions.map((s) => Math.ceil(s.to / 60)));
  const span = (last - first) * 60;
  const y = (m) => `${((m - first * 60) / span) * 100}%`;
  const [ref, size] = useSize();
  const [draft, setDraft] = useState(null);
  const minuteAt = (e) => {
    const r = ref.current.getBoundingClientRect();
    const m = first * 60 + ((e.clientY - r.top) / r.height) * span;
    const max = date === TODAY ? minute : last * 60;
    return Math.max(first * 60, Math.min(max, Math.round(m / 5) * 5));
  };
  const done = (e) => {
    if (!draft) return;
    const [from, to] = [Math.min(draft.a, draft.b), Math.max(draft.a, draft.b)];
    if (to - from >= 10)
      openRecord(e.currentTarget.querySelector('.draft'), date, planId, { from, to });
    setDraft(null);
  };
  return (
    <div
      className="hours"
      ref={ref}
      onPointerDown={(e) => {
        if (e.button || e.target.closest('button') || date > TODAY) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        const a = minuteAt(e);
        setDraft({ a, b: a });
      }}
      onPointerMove={(e) => draft && setDraft({ ...draft, b: minuteAt(e) })}
      onPointerUp={done}
      onPointerCancel={() => setDraft(null)}
    >
      {Array.from({ length: last - first + 1 }, (_, i) => (
        <span key={i} className="hour" style={{ top: y((first + i) * 60) }}>
          {(first + i) % 2 === 0 && <b>{first + i}</b>}
        </span>
      ))}
      {date === TODAY && <span className="now" style={{ top: y(minute) }} />}
      {day.sessions.map((s) => (
        <button
          key={s.id}
          className="block"
          style={{
            ...lookVars(s.planId),
            top: y(s.from),
            height: `calc(${((s.to - s.from) / span) * 100}% - 1px)`,
          }}
          data-tip={`${s.plan.name}　${fmt.time(s.from)}–${s.open ? '' : fmt.time(s.to)}　${fmt.minutes(s.to - s.from)}`}
          onClick={() => open(s.planId)}
          onContextMenu={(e) =>
            openMenu(e, [
              { label: '删除这条记录', danger: true, run: () => store.removeSession(s.id) },
            ])
          }
        >
          {((s.to - s.from) / span) * (size?.h ?? 0) > 16 && (
            <>
              <span>{s.plan.name}</span>
              <span>{fmt.hm(s.to - s.from)}</span>
            </>
          )}
        </button>
      ))}
      {draft && (
        <span
          className="draft"
          style={{
            top: y(Math.min(draft.a, draft.b)),
            height: `${(Math.abs(draft.b - draft.a) / span) * 100}%`,
          }}
        >
          {fmt.time(Math.min(draft.a, draft.b))}–{fmt.time(Math.max(draft.a, draft.b))}
        </span>
      )}
    </div>
  );
}

function Side({ date, planId, open }) {
  useLive(() => Math.floor(store.day(TODAY).studied / 60));
  const day = store.day(date);
  return (
    <aside className="side">
      <header>
        <h2>{fmt.dayName(date)}</h2>
        <span>
          {date > TODAY ? fmt.hm(day.target) : `${hm(day.studied)} / ${fmt.hm(day.target)}`}
        </span>
      </header>
      <Hours date={date} planId={planId} open={open} />
      <Pile date={date} planId={planId} open={open} />
    </aside>
  );
}

function StatusBar({ date, planId }) {
  const plan = store.plan(planId);
  const { index, own, total } = placeOf(planId, date);
  const stage = plan.staged && plan.stages.findLast((s) => s.start && s.start <= date);
  const after = total - index - (own ? 1 : 0);
  return (
    <footer className="status">
      <span>
        {plan.name}
        {stage && ` › ${stage.name}`} › {fmt.date(date)}
      </span>
      <span className="grow" />
      <span>{own ? `第 ${index + 1} 页，共 ${total} 页` : `共 ${total} 页`}</span>
      <span>{after ? `后面还有 ${after} 页` : '最后一页'}</span>
      <span>期限 {fmt.date(plan.due)}</span>
    </footer>
  );
}

let keptWidth = null;
export function TodayPage({ date, planId, go, open }) {
  useData();
  const [width, setWidth] = useState(keptWidth);
  const multi = store.mode === 'multi';
  return (
    <div
      className={`today ${multi ? 'multi' : 'single'}`}
      style={{ '--side': width ? `${width}px` : undefined }}
    >
      {multi && (
        <>
          <Side date={date} planId={planId} open={open} />
          <Splitter
            value={width ?? (innerWidth < 1100 ? 184 : 224)}
            min={168}
            max={320}
            onChange={(v) => setWidth((keptWidth = v))}
          />
        </>
      )}
      <Spread
        planId={planId}
        date={date}
        go={go}
        verso={(size) => <ChapterPage date={date} planId={planId} go={go} size={size} />}
        recto={(size) => <DayPage date={date} planId={planId} open={open} size={size} />}
      />
      <StatusBar date={date} planId={planId} />
    </div>
  );
}
