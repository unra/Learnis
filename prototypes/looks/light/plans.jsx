// 计划：单计划是整个计划的沙盘，一列一周、一块一天，按阶段分成几片，阶段的说明就写在自己那片下面；
// 多计划是几条同一把日期尺上的带子，一块一周，杆子立在照最近速度做完的那天。
import { useEffect, useRef, useState } from 'react';
import { TODAY, addDays, diffDays, fmt, range, store, weekdayOf } from '../store.js';
import { Chip, Key, openMenu, openPop, useRelief, useSize } from './ui.jsx';
import { finishOf, hours, paint } from './plan.js';
import { Side } from './side.jsx';
import { Fortnight } from './fortnight.jsx';

const single = store.mode === 'single';
const POST = '#26304a';
const later = (a, b) => (a > b ? a : b);

// ---------- 小窗：新建、编辑、延长 ----------
function PlanForm({ plan, close }) {
  const [days, setDays] = useState(plan?.weekdays ?? [0, 1, 2, 3, 4]);
  return (
    <form
      className="form wide"
      onSubmit={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <h3>{plan ? `编辑 ${plan.name}` : '新建计划'}</h3>
      <label>
        名称
        <input defaultValue={plan?.name} required />
      </label>
      <label>
        目标
        <input defaultValue={plan?.goal} placeholder="学完能做什么" />
      </label>
      <label>
        总时长
        <span className="pair">
          <input type="number" min="1" defaultValue={plan ? Math.round(plan.estimate / 60) : 100} />
          <i>小时</i>
        </span>
      </label>
      <label>
        期限
        <input type="date" defaultValue={plan?.due ?? '2027-06-30'} />
      </label>
      <label>
        学习日
        <span className="pair week">
          {[...'一二三四五六日'].map((c, i) => (
            <button
              key={c}
              type="button"
              className={`plain ${days.includes(i) ? 'main' : ''}`}
              aria-pressed={days.includes(i)}
              onClick={() =>
                setDays((d) => (d.includes(i) ? d.filter((v) => v !== i) : [...d, i].sort()))
              }
            >
              {c}
            </button>
          ))}
        </span>
      </label>
      <footer>
        <span>原型里不会保存</span>
        <button type="submit" className="plain main">
          {plan ? '保存' : '新建'}
        </button>
      </footer>
    </form>
  );
}
const openForm = (e, plan) => openPop(e, (close) => <PlanForm plan={plan} close={close} />);

function ExtendForm({ plan, close }) {
  const stage = plan.current;
  const [more, setMore] = useState(10);
  const [due, setDue] = useState(stage.due ?? '');
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        store.extendStage(plan.id, Number(more) * 60, due || null);
        close();
      }}
    >
      <h3>延长 {stage.name}</h3>
      <label>
        再加
        <span className="pair">
          <input type="number" min="0" value={more} onChange={(e) => setMore(e.target.value)} />
          <i>小时</i>
        </span>
      </label>
      <label>
        期限
        <input type="date" min={TODAY} value={due} onChange={(e) => setDue(e.target.value)} />
      </label>
      <footer>
        <span>共 {fmt.hours(stage.estimate + Number(more) * 60)} 小时</span>
        <button type="submit" className="plain main">
          延长
        </button>
      </footer>
    </form>
  );
}

function StageButtons({ plan }) {
  const last = plan.stages.at(-1).id === plan.current?.id;
  // 刚完成上一个，这个阶段明天才开始，先不能再完成
  if (!plan.current || plan.current.start > TODAY) return null;
  return (
    <div className="row">
      <Key onClick={() => store.finishStage(plan.id)}>{last ? '完成' : '完成，开始下一个'}</Key>
      <Key onClick={(e) => openPop(e, (close) => <ExtendForm plan={plan} close={close} />)}>
        延长
      </Key>
    </div>
  );
}

/** 一个阶段做到哪了，几句话 */
function stageLines(plan, s) {
  if (s.state === 'done')
    return [
      `${fmt.date(s.start)}到${fmt.date(s.end)}`,
      s.due && s.end !== s.due
        ? `比期限${s.end > s.due ? '晚' : '早'} ${Math.abs(diffDays(s.due, s.end))} 天`
        : '',
    ];
  if (s.state === 'upcoming') return ['还没开始', s.due ? `期限 ${fmt.date(s.due)}` : ''];
  const end = finishOf(plan, s.left, s.due);
  return [
    s.start > TODAY ? `${fmt.dayName(s.start)}开始` : `${fmt.date(s.start)}开始`,
    s.due ? `期限 ${fmt.date(s.due)}，还有 ${diffDays(TODAY, s.due)} 天` : '没有期限',
    end ? `照最近的速度 ${fmt.date(end.date)}做完${end.text && `，${end.text}`}` : '',
  ];
}

// ---------- 单计划：沙盘 ----------
/** 每个阶段占哪些日子。没有期限的按最近的速度往后估，最后一个到整个计划的期限 */
function stageSpans(plan) {
  let from = plan.start;
  return plan.stages.map((s, i) => {
    const last = i === plan.stages.length - 1;
    const start = s.start ?? from;
    const guess = finishOf(plan, s.left, null)?.date ?? addDays(start, 60);
    const end = s.end ?? (last ? later(plan.due, start) : later(s.due ?? guess, start));
    from = addDays(end, 1);
    return { stage: s, start, end };
  });
}

function Model({ plan, goDay }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const [over, setOver] = useState(null);
  const spans = stageSpans(plan);
  const monday = addDays(plan.start, -weekdayOf(plan.start));
  const weekOf = (date) => Math.floor(diffDays(monday, date) / 7);
  const gap = 16; // 两片之间的沟
  const weeks = weekOf(spans.at(-1).end) + 1;
  const col = (w - gap * (spans.length - 1)) / weeks;
  const head = 34;
  const pitch = (h - head - 42) / 7;
  const wide = Math.max(6, Math.round(col) - 4);
  const deep = Math.max(7, Math.round(pitch * 0.43));
  const daily = new Map(plan.days.map((d) => [d.date, d]));
  const place = (date, i) => [
    Math.round(weekOf(date) * col + i * gap),
    Math.round(head + weekdayOf(date) * pitch),
  ];
  useRelief(ref, (pen) => {
    if (!w) return;
    spans.forEach(({ start, end }, i) => {
      for (const date of range(start, end)) {
        const [x, y] = place(date, i);
        const got = (daily.get(date)?.studied ?? 0) / 60;
        const study = plan.weekdays.includes(weekdayOf(date));
        if (got)
          pen.box(
            x,
            y,
            wide,
            deep,
            Math.max(3, Math.min(pitch * 0.62, (got / 150) * pitch * 0.38)) +
              (date === TODAY ? 7 : 0),
            paint(date === TODAY ? 'live' : 'white'),
          );
        else if (study) pen.box(x, y, wide, deep, -4);
      }
    });
  });
  const find = (e) => {
    const box = ref.current.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const row = Math.floor((y - head + 8) / pitch);
    for (const [i, { start, end }] of spans.entries()) {
      const week = Math.floor((x - i * gap) / col);
      const date = addDays(monday, week * 7 + row);
      if (row >= 0 && row < 7 && date >= start && date <= end) return date;
    }
    return null;
  };
  const seen = over && store.day(over);
  // 月份写在每月第一周下面
  const months = [];
  spans.forEach(({ start, end }, i) => {
    for (const d of range(start, end))
      if (d.endsWith('-01') || (i === 0 && d === start)) months.push([d, place(d, i)[0]]);
  });
  return (
    <section className="model">
      <p className="over">
        {seen
          ? `${fmt.date(over)} ${fmt.weekdayShort(over)}　${seen.studied ? `学了 ${fmt.seconds(seen.studied)}` : seen.target ? (over > TODAY ? `目标 ${fmt.minutes(seen.target)}` : '没学') : '休息日'}`
          : `${fmt.date(plan.start)}到${fmt.date(plan.due)}，一块是一天`}
      </p>
      <div
        ref={ref}
        data-z=""
        className="field"
        style={{ cursor: 'default' }}
        onPointerMove={(e) => setOver(find(e))}
        onPointerLeave={() => setOver(null)}
        onClick={(e) => find(e) && goDay(find(e))}
      >
        {months.map(([d, x]) => (
          <span key={d} style={{ left: x }}>
            {Number(d.slice(5, 7))}月
          </span>
        ))}
      </div>
      <div className="stages">
        {spans.map(({ stage: s, start, end }, i) => {
          const left = place(start, i)[0];
          const right = place(end, i)[0] + wide;
          return (
            <article key={s.id} className={s.state} style={{ left, width: right - left }}>
              <h2>{plan.staged ? s.name : plan.name}</h2>
              {s.goal && <p>{s.goal}</p>}
              <p className="huge">
                <b>{hours(s.studied)}</b> / {fmt.hours(s.estimate)} 小时
              </p>
              {stageLines(plan, s)
                .filter(Boolean)
                .map((line) => (
                  <p key={line}>{line}</p>
                ))}
              {s.state === 'current' && <StageButtons plan={plan} />}
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** 每一行：叫什么、几段话。段和段之间才换行 */
function factsOf(plan) {
  const end = finishOf(plan, plan.left, plan.due);
  return [
    plan.goal && ['目标', [plan.goal]],
    ['累计', [`${hours(plan.studied)} / ${fmt.hours(plan.estimate)} 小时`]],
    ['期限', [fmt.date(plan.due), `还有 ${diffDays(TODAY, plan.due)} 天`]],
    ['每天', [fmt.minutes(plan.daily), fmt.weekdays(plan.weekdays)]],
    ['最近 14 天', [`每天 ${fmt.seconds(plan.average)}`]],
    [
      '照最近的速度',
      end ? [`${fmt.date(end.date)}做完`, `比期限${end.text}`] : ['还算不出来'],
      end?.late > 0,
    ],
  ].filter(Boolean);
}
const Facts = ({ plan }) => (
  <dl className="sheet">
    {factsOf(plan).map(([name, parts, late]) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd className={late ? 'late' : ''}>
          {parts.map((text) => (
            <span key={text}>{text}</span>
          ))}
        </dd>
      </div>
    ))}
  </dl>
);

function OnePlan({ goDay }) {
  const plan = store.plans()[0];
  return (
    <main className="plan-one">
      <header className="top">
        <h1>{plan.name}</h1>
        <i />
        <Key onClick={(e) => openForm(e, plan)}>编辑计划</Key>
        <Key onClick={(e) => openForm(e)}>新建计划</Key>
      </header>
      <Model plan={plan} goDay={goDay} />
      <Facts plan={plan} />
    </main>
  );
}

// ---------- 多计划：同一把日期尺上的几条带子 ----------
function Bands({ list, chosen, pick, goDay }) {
  const ref = useRef(null);
  const { w, h } = useSize(ref);
  const ends = list.map((p) => finishOf(p, p.left, p.due));
  const from = list.reduce((a, p) => (p.start < a ? p.start : a), list[0].start);
  const to = addDays(
    list.reduce((a, p, i) => later(later(a, p.due), ends[i]?.date ?? a), TODAY),
    6,
  );
  const px = (w - 14) / diffDays(from, to);
  const at = (date) => Math.round(7 + diffDays(from, date) * px);
  const head = 26;
  const pitch = (h - head) / list.length;
  const deep = Math.round(Math.min(26, pitch * 0.19));
  const foot = Math.round(pitch * 0.2);
  const tallest = pitch - deep - foot - 34;
  useRelief(ref, (pen) => {
    if (!w) return;
    pen.box(at(TODAY) - 1, head, 2, h - head, -4);
    list.forEach((plan, i) => {
      const y = Math.round(head + (i + 1) * pitch - foot - deep);
      // 选中的那条整行垫高
      if (plan.id === chosen) {
        pen.box(0, Math.round(head + i * pitch) + 4, w, Math.round(pitch) - 3, 4);
        pen.box(at(TODAY) - 1, Math.round(head + i * pitch), 2, Math.round(pitch) + 4, -3);
      }
      const monday = addDays(plan.start, -weekdayOf(plan.start));
      for (let d = monday; d <= plan.due; d = addDays(d, 7)) {
        const left = at(later(d, plan.start));
        const right = Math.min(at(addDays(d, 7)), at(plan.due) + 2);
        const week = plan.days.filter((x) => x.date >= d && x.date < addDays(d, 7));
        const got = week.reduce((n, x) => n + x.studied, 0) / 60;
        const now = d <= TODAY && addDays(d, 7) > TODAY;
        // 所有计划用同一个高度尺：一周 18 小时最高
        if (got)
          pen.box(
            left,
            y,
            Math.max(2, (now ? at(TODAY) : right) - left - 1),
            deep,
            Math.max(3, (got / 1080) * tallest),
            paint(plan.id),
          );
        if (d > TODAY || now) {
          const start = now ? at(TODAY) + 2 : left;
          pen.box(start, y, right - start - 2, deep, -4);
        }
      }
      if (ends[i])
        pen.box(
          at(ends[i].date) - 2,
          y + Math.round(deep / 2) - 2,
          4,
          4,
          Math.round(pitch * 0.3),
          ends[i].late > 0 ? '#c2381b' : POST,
        );
    });
  });
  const months = range(from, to).filter((d) => d.endsWith('-01') && at(d) < w - 30);
  return (
    <div ref={ref} data-z="" className="bands" role="listbox" aria-label="计划">
      {months.map((d) => (
        <span key={d} className="month-tick" style={{ left: at(d) }}>
          {d.slice(5, 7) === '01' ? '2027年1' : Number(d.slice(5, 7))}月
        </span>
      ))}
      {list.map((plan, i) => {
        const end = ends[i];
        const x = end ? at(end.date) : 0;
        const turned = x > w - 190;
        return (
          <div
            key={plan.id}
            role="option"
            aria-selected={plan.id === chosen}
            tabIndex={plan.id === chosen ? 0 : -1}
            className="band"
            style={{ top: head + i * pitch, height: pitch }}
            onClick={() => pick(plan.id)}
            onContextMenu={(e) => {
              pick(plan.id);
              openMenu(e, [
                ['开始', () => store.start(plan.id)],
                ['编辑', () => openForm(e, plan)],
                null,
                ['打开今天', () => goDay(TODAY)],
              ]);
            }}
          >
            <header>
              <Chip id={plan.id} />
              <b>{plan.name}</b>
              <span>
                {hours(plan.studied)} / {fmt.hours(plan.estimate)} 小时
              </span>
            </header>
            {end && (
              <small
                className={`${end.late > 0 ? 'late' : ''} ${turned ? 'turned' : ''}`}
                style={{ left: turned ? x - 9 : x + 9 }}
              >
                {fmt.date(end.date)}做完
                <br />
                比期限{end.text}
              </small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ManyPlans({ planId, setPlanId, goDay, width, setWidth }) {
  const list = store.plans();
  const plan = store.plan(planId);
  useEffect(() => {
    const keys = (e) => {
      if (e.target.closest?.('input, [role=menu], [role=dialog]')) return;
      const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const i = list.findIndex((p) => p.id === planId) + by;
      if (list[i]) setPlanId(list[i].id);
    };
    addEventListener('keydown', keys);
    return () => removeEventListener('keydown', keys);
  });
  return (
    <>
      <main className="plan-many">
        <header className="top">
          <h1>各个计划</h1>
          <i />
          <Key onClick={(e) => openForm(e)}>新建计划</Key>
        </header>
        <Bands list={list} chosen={planId} pick={setPlanId} goDay={goDay} />
      </main>
      <Side width={width} setWidth={setWidth} label={plan.name}>
        <section>
          <h2>
            <Chip id={plan.id} />
            <b>{plan.name}</b>
            <button type="button" className="flat" onClick={(e) => openForm(e, plan)}>
              编辑
            </button>
          </h2>
          <Facts plan={plan} />
          <Fortnight plan={plan} goDay={goDay} small />
        </section>
        {plan.staged && (
          <section>
            <h2>阶段</h2>
            {plan.stages.map((s) => (
              <div key={s.id} className={`stage ${s.state}`}>
                <p>
                  <b>{s.name}</b>
                  <span>
                    {hours(s.studied)} / {fmt.hours(s.estimate)}
                  </span>
                </p>
                {stageLines(plan, s)
                  .filter(Boolean)
                  .map((line) => (
                    <small key={line}>{line}</small>
                  ))}
                {s.state === 'current' && <StageButtons plan={plan} />}
              </div>
            ))}
          </section>
        )}
      </Side>
    </>
  );
}

export const PlansPage = single ? OnePlan : ManyPlans;
