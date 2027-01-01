// 计划页右边一栏：单计划是这个计划的各项数字，多计划是四块地的对照。新建、编辑、延长的小浮层也在这里。
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { addDays, diffDays, fmt, range, store, weekdayOf } from '../store.js';
import { Cell, Section } from './day.jsx';
import { stageLines } from './stages.jsx';
import { Btn, Popover, useDesk } from './ui.jsx';
import { levelOf } from './world.js';

/** 最近两周：和月历一样按周排，一格一天，深浅是学了多少 */
function Fortnight({ plan }) {
  const desk = useDesk();
  const from = addDays(store.today, -7 - weekdayOf(store.today));
  const days = new Map(plan.days.map((d) => [d.date, d]));
  return (
    <div className="fortnight">
      {[0, 1].map((row) => (
        <div key={row}>
          {range(addDays(from, row * 7), addDays(from, row * 7 + 6)).map((date) => {
            const d = days.get(date);
            const minutes = d ? d.studied / 60 : 0;
            const study = plan.weekdays.includes(weekdayOf(date)) || minutes > 0;
            const kind = !study ? 'rest' : date > store.today ? 'ahead' : `l${levelOf(minutes)}`;
            return (
              <button
                key={date}
                type="button"
                className={`${kind} ${date === store.today ? 'now' : ''}`}
                data-tip={`${fmt.date(date)} ${fmt.weekdayShort(date)}`}
                onClick={() => desk.go('today', date, plan.id)}
              >
                {!study || date > store.today ? Number(date.slice(8)) : fmt.hm(minutes)}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Facts({ plan, finish, pace }) {
  return (
    <dl className="facts">
      <dt>期限</dt>
      <dd>
        {fmt.date(plan.due)}
        <i>还有 {diffDays(store.today, plan.due)} 天</i>
      </dd>
      <dt>照现在的速度</dt>
      <dd>
        {finish ? `${fmt.date(finish)}做完` : '还看不出来'}
        {pace && <i>比期限{pace.text}</i>}
      </dd>
      <dt>每天</dt>
      <dd>{fmt.minutes(plan.daily)}</dd>
      <dt>学习日</dt>
      <dd>{fmt.weekdays(plan.weekdays)}</dd>
      <dt>开始</dt>
      <dd>{fmt.date(plan.start)}</dd>
    </dl>
  );
}

/** 各月：点一个月，地图上亮出那一片 */
function Months({ plan }) {
  const { zone, setZone } = useDesk();
  const list = [];
  for (let m = plan.start.slice(0, 7); m <= plan.due.slice(0, 7);) {
    const [y, n] = m.split('-').map(Number);
    const { target, studied } = store.month(y, n).plans.find((p) => p.plan.id === plan.id);
    list.push({ m, name: `${n}月`, target, studied: studied / 60 });
    m = n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`;
  }
  const most = Math.max(...list.map((r) => Math.max(r.target, r.studied)));
  return (
    <Section title="各月" side="小时">
      <ul className="months">
        {list.map((r) => (
          <li key={r.m} className={zone?.month === r.m ? 'sel' : ''}>
            <button
              type="button"
              aria-pressed={zone?.month === r.m}
              onClick={() => setZone(zone?.month === r.m ? null : { month: r.m })}
            >
              <span>{r.name}</span>
              <i>
                <i style={{ width: `${(r.target / most) * 100}%` }} />
                <b style={{ width: `${(r.studied / most) * 100}%` }} />
              </i>
              <em>
                {r.studied > 0 && <b>{fmt.hours(r.studied)}</b>}
                {r.studied > 0 && ' / '}
                {fmt.hours(r.target)}
              </em>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}

const Recent = ({ plan }) => (
  <Section title="最近两周" side={`最近 14 天平均每天 ${fmt.seconds(plan.average)}`}>
    <Fortnight plan={plan} />
  </Section>
);

/** 单计划 */
export function PlanDock({ world }) {
  const desk = useDesk();
  const it = world.islands[0];
  const { plan } = it;
  return (
    <div className="scroll">
      <header className="planhead">
        <h2>{plan.name}</h2>
        {plan.goal && <p>{plan.goal}</p>}
        <p className="figure">
          <b>{fmt.hours(plan.studied / 60)}</b> / {fmt.hours(plan.estimate)} 小时
          <span>{fmt.percent(plan.progress)}</span>
        </p>
        <div className="acts">
          <Btn small onClick={(e) => desk.edit(plan, e)}>
            编辑
          </Btn>
          <Btn small onClick={(e) => desk.edit(null, e)}>
            新建计划
          </Btn>
        </div>
      </header>
      <Facts {...it} />
      <Recent plan={plan} />
      <Months plan={plan} />
    </div>
  );
}

/** 多计划：一行一块地，选中的展开 */
export function PlansDock({ world }) {
  const desk = useDesk();
  const { planId } = store.timer();
  const total = world.islands.reduce((n, i) => n + i.plan.studied / 60, 0);
  const all = world.islands.reduce((n, i) => n + i.plan.estimate, 0);
  return (
    <>
      <header className="monthhead">
        <h2>{world.islands.length} 个计划</h2>
        <nav>
          <Btn small onClick={(e) => desk.edit(null, e)}>
            <Plus size={13} />
            新建计划
          </Btn>
        </nav>
        <p>
          一共 {fmt.hours(total)} / {fmt.hours(all)} 小时
        </p>
      </header>
      <div className="scroll">
        <ul className="lands">
          {world.islands.map((it) => {
            const { plan, pace } = it;
            const open = plan.id === planId;
            return (
              <li
                key={plan.id}
                className={open ? 'sel' : ''}
                onContextMenu={(e) => desk.planMenu(e, plan.id)}
              >
                <button type="button" aria-expanded={open} onClick={() => store.select(plan.id)}>
                  <Cell ratio={plan.progress} />
                  <b>{plan.name}</b>
                  <span>{fmt.percent(plan.progress)}</span>
                  <em>
                    {fmt.hours(plan.studied / 60)} / {fmt.hours(plan.estimate)} 小时
                  </em>
                  <em className={pace?.late > 0 ? 'late' : ''}>{pace && `比期限${pace.text}`}</em>
                </button>
                {open && (
                  <div className="detail">
                    {plan.goal && <p>{plan.goal}</p>}
                    <Facts {...it} />
                    {plan.staged && (
                      <Section title="阶段">
                        <ul className="stages">
                          {plan.stages.map((s) => (
                            <li key={s.id} className={s.state}>
                              <b>{s.name}</b>
                              <span>
                                {fmt.hours(s.studied / 60)} / {fmt.hours(s.estimate)}
                              </span>
                              {stageLines(plan, s).map((line) => (
                                <p key={line}>{line}</p>
                              ))}
                              {s.state === 'current' && (
                                <div className="acts">
                                  <Btn small main onClick={(e) => desk.finish(plan, e)}>
                                    {plan.stages.at(-1).id === s.id ? '完成' : '完成，开始下一个'}
                                  </Btn>
                                  <Btn small onClick={(e) => desk.extend(plan, e)}>
                                    延长
                                  </Btn>
                                </div>
                              )}
                            </li>
                          ))}
                        </ul>
                      </Section>
                    )}
                    <Recent plan={plan} />
                    <div className="acts">
                      <Btn small onClick={(e) => desk.edit(plan, e)}>
                        编辑
                      </Btn>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

export function FinishStage({ plan, at, close }) {
  const desk = useDesk();
  const i = plan.stages.indexOf(plan.current);
  const next = plan.stages[i + 1];
  return (
    <Popover at={at} close={close} title={`完成「${plan.current.name}」`}>
      <p>
        {plan.current.left >= 1 && `还有 ${fmt.hours(plan.current.left)} 小时没学。`}
        {next ? `「${next.name}」从明天开始。` : '这是最后一个阶段。'}
      </p>
      <footer>
        <Btn
          main
          onClick={() => {
            store.finishStage(plan.id);
            desk.say(`「${plan.current.name}」做完了`);
            close();
          }}
        >
          完成
        </Btn>
      </footer>
    </Popover>
  );
}

export function ExtendStage({ plan, at, close }) {
  const desk = useDesk();
  const stage = plan.current;
  const submit = (e) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    store.extendStage(plan.id, Number(data.get('hours')) * 60, data.get('due') || null);
    desk.say(`「${stage.name}」已延长`);
    close();
  };
  return (
    <Popover at={at} close={close} title={`延长「${stage.name}」`}>
      <form onSubmit={submit}>
        <label className="row">
          再加
          <input type="number" name="hours" min="0" step="5" defaultValue="20" />
          小时
        </label>
        <label className="row">
          期限
          <input type="date" name="due" min={store.today} defaultValue={stage.due ?? ''} />
        </label>
        <footer>
          <Btn main type="submit">
            延长
          </Btn>
        </footer>
      </form>
    </Popover>
  );
}

/** 新建和编辑：只做样子，不保存 */
export function EditPlan({ plan, at, close }) {
  const desk = useDesk();
  const [days, setDays] = useState(plan?.weekdays ?? [0, 1, 2, 3, 4]);
  return (
    <Popover at={at} close={close} title={plan ? `编辑 ${plan.name}` : '新建计划'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          desk.say('原型里不保存');
          close();
        }}
      >
        <label className="row">
          名称
          <input defaultValue={plan?.name} required />
        </label>
        <label className="row">
          目标
          <input defaultValue={plan?.goal} />
        </label>
        <label className="row">
          总时长
          <input type="number" min="1" defaultValue={plan ? plan.estimate / 60 : 60} />
          小时
        </label>
        <label className="row">
          期限
          <input type="date" defaultValue={plan?.due ?? addDays(store.today, 90)} />
        </label>
        <fieldset className="row">
          <legend>学习日</legend>
          {[...'一二三四五六日'].map((name, i) => (
            <label key={name} className="day">
              <input
                type="checkbox"
                checked={days.includes(i)}
                onChange={() =>
                  setDays(days.includes(i) ? days.filter((d) => d !== i) : [...days, i].sort())
                }
              />
              <span>{name}</span>
            </label>
          ))}
        </fieldset>
        <footer>
          <Btn main type="submit">
            {plan ? '保存' : '新建'}
          </Btn>
        </footer>
      </form>
    </Popover>
  );
}
