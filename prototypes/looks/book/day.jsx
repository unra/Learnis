// 右页：一天就是一页。正文是学过的每一分钟，边注是学习记录，脚注是待办，页码是第几个学习日
import { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { diffDays, fmt, store, TODAY } from '../store.js';
import { cnDate, hm, PER_LINE, placeOf, wordsOf } from './book.js';
import { openMenu, openPop, useData, useLive, useSize } from './ui.jsx';
import { Timer } from './timer.jsx';

/** 页边、字距、行距：由页面大小决定，和印书一样先定版心 */
function typeset({ w, h }) {
  const tight = w < 385;
  const inner = tight ? 23 : w > 500 ? 46 : 36;
  const outer = tight ? 10 : w > 500 ? 30 : 22;
  const notes = tight ? 60 : 92;
  const gap = tight ? 8 : 12;
  const pitch = Math.min(27, Math.floor((w - inner - outer - notes - gap) / PER_LINE));
  return {
    '--inner': `${inner}px`,
    '--outer': `${outer}px`,
    '--gap': `${gap}px`,
    '--pitch': `${pitch}px`,
    '--word': `${pitch < 17 ? 11 : pitch < 21 ? 12.5 : 14.5}px`,
    tight,
    lead: h < 560 ? 19 : h < 760 ? 23 : 30,
  };
}

const parseTime = (text) => {
  const [, h, m] = text.trim().match(/^(\d{1,2})[:：]?(\d{2})$/) ?? [];
  const value = Number(h) * 60 + Number(m);
  return h && m < 60 && value <= 1440 ? value : null;
};
/** 补录的小表单 */
export function RecordForm({ date, planId, from, to, close }) {
  const [a, setA] = useState(fmt.time(from));
  const [b, setB] = useState(fmt.time(to));
  const [note, setNote] = useState('');
  const [start, end] = [parseTime(a), parseTime(b)];
  const latest = date === TODAY ? store.now().minute : 1440;
  const ok = start !== null && end !== null && end > start && end <= latest;
  return (
    <form
      className="record-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ok) return;
        store.addSession(date, planId, start, end, note.trim());
        close();
      }}
    >
      <h3>补录 {store.plan(planId).name}</h3>
      <label>
        从
        <input
          className={`field ${start === null ? 'bad' : ''}`}
          data-autofocus
          value={a}
          onChange={(e) => setA(e.target.value)}
        />
      </label>
      <label>
        到
        <input
          className={`field ${ok ? '' : 'bad'}`}
          value={b}
          onChange={(e) => setB(e.target.value)}
        />
      </label>
      <label className="wide">
        备注
        <input className="field" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <footer>
        <span>{ok ? fmt.minutes(end - start) : ''}</span>
        <button type="button" className="btn" onClick={close}>
          取消
        </button>
        <button className="btn solid" disabled={!ok}>
          补录
        </button>
      </footer>
    </form>
  );
}
export function openRecord(anchor, date, planId, range) {
  const list = store.day(date).sessions;
  const end = date === TODAY ? Math.floor(store.now().minute) : (list.at(-1)?.to ?? 1140) + 60;
  const { from = Math.max(0, end - 30), to = end } = range ?? {};
  openPop(anchor, (close) => <RecordForm {...{ date, planId, from, to, close }} />);
}

/** 正在写的那个字：按这一分钟过了几秒，从左到右染上墨 */
function WritingWord({ planId, text, on }) {
  const part = useLive(() => {
    const min = store.timer().planId === planId ? store.timer().studied / 60 : 0;
    return Math.round((min - Math.floor(min + 1e-6)) * 60);
  });
  return (
    <span className={`writing ${on ? 'on' : ''}`} style={{ '--part': `${(part / 60) * 100}%` }}>
      {text}
    </span>
  );
}

function Text({ date, planId, lead: loose, tight }) {
  const [box, size] = useSize();
  // 今天每过一分钟多一个字，其余时候不重画
  useLive(() =>
    date === TODAY
      ? Math.floor(store.day(TODAY).entries.find((e) => e.planId === planId).studied / 60 + 1e-6)
      : 0,
  );
  const day = store.day(date);
  const { words, sessions, partial, nextText, rest, target } = wordsOf(day, planId);
  const [over, setOver] = useState(null);
  const [picked, setPicked] = useState(null);
  const running = date === TODAY && store.timer().running;
  const remove = (id) => {
    setPicked(null);
    store.removeSession(id);
  };
  useEffect(() => {
    if (!picked) return;
    const key = (e) => {
      if (e.key === 'Delete' && !e.target.closest?.('input')) {
        setPicked(null);
        store.removeSession(picked);
      } else if (e.key === 'Escape') setPicked(null);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [picked]);

  // 行距：放得下就用定好的，学超了行数变多时收紧
  const lines = Math.ceil((words.length + rest + (partial > 0 && !rest ? 1 : 0)) / PER_LINE);
  const lead = size
    ? Math.max(17, Math.min(loose, Math.floor(size.h / Math.max(1, lines))))
    : loose;

  // 边注：和那一段的第一行对齐，挤在一起就往下让
  const correction = day.corrections.find((c) => c.planId === planId);
  const notes = sessions.map((s) => {
    const first = words.findIndex((w) => w.session === s.id);
    const row = Math.floor((first < 0 ? words.length : first) / PER_LINE);
    return { ...s, top: row * lead, height: s.note ? 47 : 32 };
  });
  const written = words.length;
  if (correction) {
    const row = Math.floor(Math.max(0, written - 1) / PER_LINE) + 1;
    notes.push({ id: 'correction', top: row * lead, height: 32 });
  }
  notes.forEach(
    (n, i) => i && (n.top = Math.max(n.top, notes[i - 1].top + notes[i - 1].height + 5)),
  );
  // 到底了放不下就往上让
  let floor = Math.max(size?.h ?? 0, lines * lead);
  for (const n of notes.toReversed()) floor = (n.top = Math.min(n.top, floor - n.height)) - 2;
  const correctedAt = correction && notes.pop().top;
  const empty = !target && !written && !partial;
  const lit = over ?? picked;
  const menu = (e, s) =>
    openMenu(e, [
      { label: '补录…', run: () => openRecord(e.target, date, planId) },
      '-',
      { label: '删除这条记录', hint: 'Delete', danger: true, run: () => remove(s.id) },
    ]);
  return (
    <div className="text" ref={box} style={{ '--lead': `${lead}px` }}>
      <div
        className="words"
        onPointerOver={(e) =>
          setOver(Number(e.target.dataset.session) || e.target.dataset.session || null)
        }
        onPointerLeave={() => setOver(null)}
      >
        {words.map((w, i) => (
          <span
            key={i}
            data-session={w.session}
            className={[
              w.kind,
              w.cut && 'cut',
              w.extra && 'extra',
              lit && w.session === lit && 'lit',
            ]
              .filter(Boolean)
              .join(' ')}
          >
            {w.text}
          </span>
        ))}
        {partial > 0 && date === TODAY && (
          <WritingWord planId={planId} text={nextText} on={running} />
        )}
        {Array.from({ length: Math.max(0, rest - (partial > 0 ? 1 : 0)) }, (_, i) => (
          <span key={`r${i}`} className="rest" />
        ))}
        {empty && date !== TODAY && <p className="blank">休息日</p>}
      </div>
      <div className="notes">
        {notes.map((s) => (
          <button
            key={s.id}
            className="note"
            aria-pressed={picked === s.id}
            style={{ top: s.top }}
            onPointerEnter={() => setOver(s.id)}
            onPointerLeave={() => setOver(null)}
            onClick={() => setPicked(picked === s.id ? null : s.id)}
            onContextMenu={(e) => menu(e, s)}
          >
            <b>
              {fmt.time(s.from)}
              {!tight && '–'}
              {!tight && !s.open && fmt.time(s.to)}
            </b>
            <span>
              {s.open ? '正在计时' : fmt.minutes(s.to - s.from)}
              {s.source === 'manual' && '，补录'}
            </span>
            {s.note && <span>{s.note}</span>}
          </button>
        ))}
        {correction && (
          <button
            className="note"
            style={{ top: correctedAt }}
            onContextMenu={(e) =>
              openMenu(e, [
                { label: '撤销手动修正', run: () => store.removeCorrection(correction.id) },
              ])
            }
          >
            <b>手动修正</b>
            <span>
              {correction.seconds < 0 ? '−' : '+'}
              {fmt.clock(correction.seconds)}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

/** 待办：脚注。双击改名，右键有别的 */
function Footnotes({ date, planId, open }) {
  const [editing, setEditing] = useState(null);
  const [picked, setPicked] = useState(null);
  const input = useRef(null);
  const all = store.day(date).todos;
  const mine = all.filter((t) => !t.planId || t.planId === planId);
  const others = store
    .plans()
    .filter((p) => p.id !== planId)
    .map((p) => ({ plan: p, count: all.filter((t) => t.planId === p.id && !t.done).length }))
    .filter((it) => it.count);
  useEffect(() => {
    if (!picked) return;
    const key = (e) => {
      if (e.target.closest?.('input')) return;
      if (e.key === 'Delete') store.removeTodo(picked);
      if (e.key === 'F2') setEditing(picked);
      if (e.key === 'Escape') setPicked(null);
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [picked]);
  const rename = (t, value) => {
    if (value.trim()) store.updateTodo(t.id, { title: value.trim() });
    setEditing(null);
  };
  const menu = (e, t) => {
    setPicked(t.id);
    openMenu(e, [
      {
        label: t.done ? '标为没做' : '标为做完',
        run: () => store.updateTodo(t.id, { done: !t.done }),
      },
      { label: '改名', hint: 'F2', run: () => setEditing(t.id) },
      ...(store.mode === 'multi'
        ? [
            {
              label: t.planId ? '不属于任何计划' : `归到 ${store.plan(planId).name}`,
              run: () => store.updateTodo(t.id, { planId: t.planId ? null : planId }),
            },
          ]
        : []),
      '-',
      { label: '删除', hint: 'Delete', danger: true, run: () => store.removeTodo(t.id) },
    ]);
  };
  return (
    <section className="footnotes" aria-label="待办">
      <ol>
        {mine.map((t, i) => (
          <li
            key={t.id}
            className={t.done ? 'done' : ''}
            aria-selected={picked === t.id}
            onClick={() => setPicked(t.id)}
            onDoubleClick={() => setEditing(t.id)}
            onContextMenu={(e) => menu(e, t)}
          >
            <button
              className="mark"
              role="checkbox"
              aria-checked={t.done}
              aria-label={t.title}
              onClick={(e) => {
                e.stopPropagation();
                store.updateTodo(t.id, { done: !t.done });
              }}
              onDoubleClick={(e) => e.stopPropagation()}
            >
              <span>{i + 1}</span>
              <Check size={11} strokeWidth={3} />
            </button>
            {editing === t.id ? (
              <input
                autoFocus
                defaultValue={t.title}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => rename(t, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') rename(t, e.target.value);
                  if (e.key === 'Escape') setEditing(null);
                }}
              />
            ) : (
              <span className="title">{t.title}</span>
            )}
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const title = input.current.value.trim();
          if (title) store.addTodo(date, title, planId);
          input.current.value = '';
        }}
      >
        <span className="mark empty">{mine.length + 1}</span>
        <input ref={input} placeholder="加一条待办" aria-label="加一条待办" />
        {others.map(({ plan, count }) => (
          <button
            key={plan.id}
            type="button"
            className="text-btn"
            onClick={() => open(plan.id)}
          >{`${plan.name} ${count} 条`}</button>
        ))}
      </form>
    </section>
  );
}

/** 不是今天的日子：学了多少，和目标差多少 */
function Tally({ date, entry, children }) {
  const future = date > TODAY;
  const { studied, target, incoming, outgoing, pending, extra } = entry;
  const moves = store
    .day(date)
    .adjustments.filter((a) => a.planId === entry.planId)
    .map((a) =>
      a.from === date
        ? `调出 ${fmt.minutes(outgoing)}`
        : `从 ${fmt.date(a.from)}调入 ${fmt.minutes(a.items.find((i) => i.date === date).minutes)}`,
    );
  const verdict = future
    ? ''
    : pending
      ? `没学够，差 ${fmt.minutes(pending)}`
      : !target
        ? '休息日'
        : studied >= target * 60 - 30
          ? extra >= 60
            ? `达标，额外学习 ${fmt.seconds(extra)}`
            : '达标'
          : `没学够，差 ${fmt.minutes(target - Math.floor(studied / 60))}`;
  return (
    <section className="timer tally">
      <div className="reading">{future ? fmt.hm(target) : hm(studied)}</div>
      <div className="under">
        <span className="goal">
          {future ? (target ? '要学' : '休息日') : '已学'}
          {!future && target > 0 && `，目标 ${fmt.minutes(target)}`}
        </span>
        {verdict && <b className={pending ? 'short' : ''}>{verdict}</b>}
        {(incoming > 0 || outgoing > 0) && <span className="goal">{moves.join('，')}</span>}
      </div>
      {children}
    </section>
  );
}

export function DayPage({ date, planId, open, size }) {
  useData();
  const { lead, tight, ...vars } = typeset(size);
  const plan = store.plan(planId);
  const entry = store.day(date).entries.find((e) => e.planId === planId);
  const stage = plan.staged && plan.stages.findLast((s) => s.start && s.start <= date);
  const place = placeOf(planId, date);
  const away = diffDays(TODAY, date);
  const add = date <= TODAY && (
    <button className="text-btn add" onClick={(e) => openRecord(e.currentTarget, date, planId)}>
      补录
    </button>
  );
  return (
    <div className={`day ${size.h < 560 ? 'low' : ''}`} style={vars}>
      <header className="run">
        <span>{stage ? stage.name : plan.goal || plan.name}</span>
        <span>
          {away && Math.abs(away) > 1 ? `${Math.abs(away)} 天${away > 0 ? '后' : '前'}` : ''}
        </span>
      </header>
      <h2>
        {cnDate(date)}
        <small>{fmt.weekday(date)}</small>
      </h2>
      {date === TODAY ? (
        <Timer key={planId} planId={planId}>
          {add}
        </Timer>
      ) : (
        <Tally date={date} entry={entry}>
          {add}
        </Tally>
      )}
      <Text key={`${planId}${date}`} date={date} planId={planId} lead={lead} tight={tight} />
      <Footnotes key={`f${date}`} date={date} planId={planId} open={open} />
      <footer className="folio">{place.own ? place.index + 1 : ''}</footer>
    </div>
  );
}
