// 属性区：选中什么就显示什么——一段记录、一天、一个计划、一个阶段，或者编辑表单
import { useEffect, useRef, useState } from 'react';
import { TODAY, addDays, diffDays, fmt, store } from '../store.js';
import { Hot, Sure } from './parts.jsx';
import * as U from './ui.js';
import { set, single, ui, useTick, useUI } from './ui.js';

export function Inspector() {
  useUI();
  const { sel } = ui;
  const session = sel.type === 'session' ? U.findSession(sel) : null;
  if (sel.type === 'form') return <PlanForm key={sel.id ?? 'new'} id={sel.id} />;
  if (sel.type === 'session' && session) return <SessionPane key={sel.id} s={session} />;
  if (sel.type === 'plan') return <PlanPane plan={store.plan(sel.id)} />;
  if (sel.type === 'stage') {
    const plan = store.plans()[0];
    return <StagePane key={sel.id} plan={plan} s={plan.stages.find((s) => s.id === sel.id)} />;
  }
  return <DayPane date={ui.date} />;
}

const Pane = ({ title, sub, actions, children }) => (
  <section className="pane inspector" aria-label="属性">
    <header>
      <h2>{title}</h2>
      {sub && <span>{sub}</span>}
    </header>
    <div className="scroll">{children}</div>
    {actions && <footer>{actions}</footer>}
  </section>
);
const Row = ({ name, children }) => (
  <div className="row">
    <span>{name}</span>
    <div>{children}</div>
  </div>
);

/** 「9:30」「930」→ 当天第几分钟；写错了返回 null */
function parseTime(value) {
  const m = value.trim().match(/^(\d{1,2})[:：.]?(\d{2})$/);
  const minute = m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  return minute <= 1440 ? minute : null;
}
/** 「1:20」「80」→ 分钟 */
function parseLength(value) {
  const m = value.trim().match(/^(?:(\d+)[:：])?(\d+)$/);
  return m ? Number(m[1] ?? 0) * 60 + Number(m[2]) : null;
}

// ---------- 一段记录 ----------
function SessionPane({ s }) {
  useTick();
  const note = useRef(null);
  const { draft } = ui;
  const now = draft?.id === s.id ? draft : s;
  const base = { id: s.id, date: s.date, planId: s.planId };
  useEffect(() => {
    if (ui.focusNote !== s.id) return;
    ui.focusNote = null;
    note.current?.focus();
  });
  /** 预览画在轨道上，松手才真的改 */
  const field = (label, value, make, options) => (
    <Hot
      label={label}
      value={Math.round(value)}
      disabled={s.open}
      onPreview={(v) => set({ draft: { ...base, ...make(v) } })}
      onCommit={(v) => {
        ui.draft = null;
        U.editSession(s, make(v));
      }}
      {...options}
    />
  );
  const time = { show: fmt.time, parse: parseTime };
  return (
    <Pane
      title="学习记录"
      sub={s.open ? '正在计时' : U.sourceOf(s) === 'manual' ? '补录' : '计时'}
      actions={
        <button className="button" disabled={s.open} onClick={() => U.removeSession(s)}>
          删除记录
        </button>
      }
    >
      <Row name="计划">
        {single || s.open ? (
          s.plan.name
        ) : (
          <select
            aria-label="计划"
            value={s.planId}
            onChange={(e) => U.editSession(s, { planId: Number(e.target.value) })}
          >
            {store.plans().map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </Row>
      <Row name="日期">
        {fmt.date(now.date)} {fmt.weekday(now.date)}
      </Row>
      <Row name="开始">{field('开始', now.from, (v) => U.trim(s, 'from', v), time)}</Row>
      <Row name="结束">
        {s.open ? '现在' : field('结束', now.to, (v) => U.trim(s, 'to', v), time)}
      </Row>
      <Row name="时长">
        {field('时长', now.to - now.from, (v) => U.trim(s, 'to', s.from + v), {
          show: fmt.minutes,
          parse: parseLength,
        })}
      </Row>
      <Row name="备注">
        <input
          ref={note}
          className="text"
          aria-label="备注"
          defaultValue={s.note ?? ''}
          disabled={s.open}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
          }}
          onBlur={(e) => {
            const value = e.currentTarget.value.trim();
            if (value !== (s.note ?? '')) U.editSession(s, { note: value });
          }}
        />
      </Row>
    </Pane>
  );
}

// ---------- 一天 ----------
const STATUS = {
  rest: '休息日',
  studied: '休息日，也学了',
  future: '还没到',
  progress: '进行中',
  done: '达标',
  overtime: '达标，多学了',
  missed: '没学够',
};
const HOW = { spread: '均分', nextDay: '顺延', split: '拆分' };

function DayPane({ date }) {
  useTick();
  const day = store.day(date);
  const future = date > TODAY;
  const name = fmt.dayName(date);
  const rows = day.entries.filter((e) => e.target || e.studied);
  const { extra = 0, left = 0 } = single ? (day.entries[0] ?? {}) : {};
  return (
    <Pane
      title={name}
      sub={day.status === 'progress' && !day.studied ? '还没开始' : STATUS[day.status]}
    >
      {single || !rows.length ? (
        <>
          {day.target > 0 && <Row name="目标">{fmt.minutes(day.target)}</Row>}
          {!future && <Row name="已学">{fmt.seconds(day.studied)}</Row>}
          {!future && extra > 30 && <Row name="额外学习">{fmt.seconds(extra)}</Row>}
          {!future && !extra && left > 30 && <Row name="还差">{fmt.seconds(left)}</Row>}
        </>
      ) : (
        <table>
          <thead>
            <tr>
              <th>计划</th>
              <th>{future ? '' : '已学'}</th>
              <th>目标</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.planId}>
                <td>{e.plan.name}</td>
                <td>{future ? '' : fmt.hm(e.studied / 60)}</td>
                <td>{e.target ? fmt.hm(e.target) : '休息'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>合计</td>
              <td>{future ? '' : fmt.hm(day.studied / 60)}</td>
              <td>{fmt.hm(day.target)}</td>
            </tr>
          </tfoot>
        </table>
      )}

      {!future && (
        <>
          <h3>学习记录</h3>
          <ul className="list">
            {day.sessions.map((s) => (
              <li key={s.id}>
                <button onClick={() => set({ sel: { type: 'session', id: s.id, date } })}>
                  <b>
                    {fmt.time(s.from)}–{s.open ? '现在' : fmt.time(s.to)}
                  </b>
                  <span>
                    {[!single && s.plan.name, U.sourceOf(s) === 'manual' && '补录', s.note]
                      .filter(Boolean)
                      .join('，')}
                  </span>
                  <em>{fmt.hm(s.to - s.from)}</em>
                </button>
              </li>
            ))}
            {day.corrections.map((c) => (
              <li key={`c${c.id}`} className="plain">
                <b>手动修正</b>
                <span>{single ? '' : store.plan(c.planId).name}</span>
                <button className="link" onClick={() => store.removeCorrection(c.id)}>
                  撤销
                </button>
                <em>
                  {c.seconds < 0 ? '−' : '+'}
                  {fmt.clock(c.seconds)}
                </em>
              </li>
            ))}
          </ul>
          {!day.sessions.length && !day.corrections.length && <p className="none">没有学习记录</p>}
        </>
      )}

      {day.adjustments.length > 0 && (
        <>
          <h3>调整记录</h3>
          <ul className="list">
            {day.adjustments.map((a) => (
              <li key={a.id} className="plain moves">
                <p>
                  {!single && `${store.plan(a.planId).name}，`}
                  {fmt.date(a.from)}没学够的{' '}
                  {fmt.minutes(a.items.reduce((n, i) => n + i.minutes, 0))}
                  {HOW[a.mode]}到
                  {a.items.length > 2
                    ? `${fmt.date(a.items[0].date)}起的 ${a.items.length} 个学习日`
                    : a.items.map((i) => fmt.date(i.date)).join('、')}
                </p>
                <button className="link" onClick={() => store.undoAdjustment(a.id)}>
                  撤销
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Pane>
  );
}

// ---------- 计划和阶段 ----------
/** 最近 14 天：和轨道上的柱子一个画法 */
function Recent({ plan }) {
  const max = Math.max(plan.daily * 1.35, ...plan.recent.map((d) => d.studied / 60));
  const pct = (minutes) => `${(minutes / max) * 100}%`;
  return (
    <>
      <h3>
        最近 14 天 <small>平均每天 {fmt.seconds(plan.average)}</small>
      </h3>
      <ol className="recent">
        {plan.recent.map((d) => (
          <li key={d.date}>
            <i style={{ height: pct(d.target) }} />
            <b
              className={d.date === TODAY && store.timer().running ? 'live' : ''}
              style={{ height: pct(d.studied / 60) }}
            />
            <span>{Number(d.date.slice(8))}</span>
          </li>
        ))}
      </ol>
    </>
  );
}

/** 照最近 14 天的速度哪天做完，和期限差几天 */
function pace(plan, minutes, due, from = TODAY) {
  const need = U.daysNeeded(plan, minutes);
  if (need === null) return null;
  const end = addDays(from, need);
  const late = due ? diffDays(due, end) : 0;
  const gap = late > 0 ? `晚 ${late} 天` : late < 0 ? `早 ${-late} 天` : '刚好';
  return (
    <>
      {fmt.date(end)}做完{due && '，'}
      {due && <span className="whole">{gap}</span>}
    </>
  );
}

const edit = (id) => (
  <button className="button" onClick={() => set({ sel: { type: 'form', id } })}>
    编辑计划
  </button>
);

function PlanPane({ plan }) {
  return (
    <Pane title={plan.name} sub={plan.goal} actions={edit(plan.id)}>
      <Row name="进度">
        {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时，
        {fmt.percent(plan.progress)}
      </Row>
      <Row name="期限">
        {fmt.date(plan.due)}，还有 {diffDays(TODAY, plan.due)} 天
      </Row>
      <Row name="每天">
        {fmt.minutes(plan.daily)}，{fmt.weekdays(plan.weekdays)}
      </Row>
      <Row name="照现在的速度">{pace(plan, plan.left, plan.due) ?? '最近 14 天没学'}</Row>
      <Recent plan={plan} />
      {plan.staged && (
        <>
          <h3>阶段</h3>
          <ul className="list">
            {plan.stages.map((s) => (
              <li key={s.id} className="plain">
                <b>{s.name}</b>
                <span>{{ done: '已做完', current: '进行中', upcoming: '还没开始' }[s.state]}</span>
                <em>
                  {fmt.hours(s.studied / 60)} / {fmt.hours(s.estimate)} 小时
                </em>
              </li>
            ))}
          </ul>
          {plan.current && <StageActions plan={plan} s={plan.current} />}
        </>
      )}
    </Pane>
  );
}

function StagePane({ plan, s }) {
  const left = s.estimate - s.studied / 60;
  return (
    <Pane title={s.name} sub={s.goal} actions={edit(plan.id)}>
      <Row name="进度">
        {fmt.hours(s.studied / 60)} / {fmt.hours(s.estimate)} 小时
        {s.start && `，${fmt.percent(s.progress)}`}
      </Row>
      <Row name="开始">{s.start ? fmt.date(s.start) : '接在上一个阶段后面'}</Row>
      {s.end && <Row name="做完">{fmt.date(s.end)}</Row>}
      {s.due && (
        <Row name="期限">
          {fmt.date(s.due)}
          {s.daysLeft !== null && `，还有 ${s.daysLeft} 天`}
        </Row>
      )}
      {s.state === 'current' && (
        <>
          <Row name="照现在的速度">{pace(plan, left, s.due) ?? '最近 14 天没学'}</Row>
          <StageActions plan={plan} s={s} />
        </>
      )}
      {s.state !== 'done' && <Recent plan={plan} />}
    </Pane>
  );
}

/** 展开后滚到看得见的地方 */
const reveal = (el) => el?.scrollIntoView({ block: 'end' });
function StageActions({ plan, s }) {
  const [open, setOpen] = useState(false);
  const [hours, setHours] = useState(20);
  const [days, setDays] = useState(14);
  const next = plan.stages.some((x) => x.state === 'upcoming');
  const due = addDays(s.due ?? TODAY, days);
  return (
    <div className="stage-actions">
      <Sure
        label={next ? '完成，开始下一个' : '完成这个阶段'}
        sure={`确定完成「${s.name}」`}
        onDo={() => {
          store.finishStage(plan.id);
          U.say(`「${s.name}」已完成`);
          if (ui.sel.type === 'stage' && next) {
            const { current } = store.plan(plan.id);
            if (current) set({ sel: { type: 'stage', id: current.id } });
          }
        }}
      />
      <button className="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        延长
      </button>
      {open && (
        <div className="extend" ref={reveal}>
          <Row name="再加">
            <Hot
              label="再加多少小时"
              value={hours}
              show={(v) => `${v} 小时`}
              parse={(v) => parseInt(v, 10) || null}
              onPreview={(v) => setHours(Math.max(1, v))}
              onCommit={(v) => setHours(Math.max(1, v))}
            />
          </Row>
          <Row name="期限改到">
            <Hot
              label="期限推后几天"
              value={days}
              show={() => `${fmt.date(due)}，推后 ${days} 天`}
              parse={(v) => parseInt(v, 10) || null}
              onPreview={(v) => setDays(Math.max(0, v))}
              onCommit={(v) => setDays(Math.max(0, v))}
            />
          </Row>
          <button
            className="button solid"
            onClick={() => {
              store.extendStage(plan.id, hours * 60, due);
              U.say(`「${s.name}」延长了 ${hours} 小时`);
              setOpen(false);
            }}
          >
            延长
          </button>
        </div>
      )}
    </div>
  );
}

/** 新建、编辑计划：只做样子，不保存 */
function PlanForm({ id }) {
  const plan = id ? store.plan(id) : null;
  const back = () => set({ sel: plan ? { type: 'plan', id } : { type: 'day' } });
  const [days, setDays] = useState(plan?.weekdays ?? [0, 1, 2, 3, 4]);
  const text = (name, value, props) => (
    <Row name={name}>
      <input className="text" aria-label={name} defaultValue={value} {...props} />
    </Row>
  );
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        back();
        U.later();
      }}
      onKeyDown={(e) => e.key !== 'Escape' && e.stopPropagation()}
    >
      <Pane
        title={plan ? '编辑计划' : '新建计划'}
        actions={
          <>
            <button type="submit" className="button solid">
              {plan ? '保存' : '新建'}
            </button>
            <button type="button" className="button" onClick={back}>
              取消
            </button>
          </>
        }
      >
        {text('计划名称', plan?.name ?? '', { autoFocus: !plan })}
        {text('目标说明', plan?.goal ?? '')}
        {text('总时长', plan ? fmt.hours(plan.estimate) : '100', { inputMode: 'numeric' })}
        {text('开始日期', plan?.start ?? TODAY, { type: 'date' })}
        {text('期限', plan?.due ?? addDays(TODAY, 90), { type: 'date' })}
        <Row name="学习日">
          <div className="week" role="group" aria-label="学习日">
            {[...'一二三四五六日'].map((name, i) => (
              <button
                key={name}
                type="button"
                aria-pressed={days.includes(i)}
                onClick={() =>
                  setDays(days.includes(i) ? days.filter((d) => d !== i) : [...days, i])
                }
              >
                {name}
              </button>
            ))}
          </div>
        </Row>
      </Pane>
    </form>
  );
}
