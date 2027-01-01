// 计划。单计划：这一本书的封面、参数，和从书顶看下去的每一页，阶段的说明排在各自那几页的正下方。
// 多计划：几本书封面朝外排开，同样的几项对齐了比；选中哪本，下面就是哪本的书顶。
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { addDays, diffDays, fmt, store, TODAY } from '../store.js';
import { against, cn, finishDate, LOOK, lookVars, near, pagesOf, placeOf } from './book.js';
import { ExtendForm, stageMenu } from './chapter.jsx';
import { BookTop, Cover } from './cover.jsx';
import { openPop, toast, useData, useLive, useSize } from './ui.jsx';

const hours = (seconds) => fmt.hours(seconds / 60);
const readRatio = (plan) => {
  const { index, total } = placeOf(plan.id, addDays(TODAY, 1));
  return index / total;
};
/** 照最近 14 天，整个计划哪天学完 */
const planFinish = (plan) => finishDate(plan, plan.left);

/** 新建、编辑：封面跟着填的东西变 */
function PlanForm({ plan, close }) {
  const [name, setName] = useState(plan?.name ?? '');
  const [goal, setGoal] = useState(plan?.goal ?? '');
  const [total, setTotal] = useState(plan ? plan.estimate / 60 : 60);
  const [due, setDue] = useState(plan?.due ?? addDays(TODAY, 90));
  const [weekdays, setWeekdays] = useState(plan?.weekdays ?? [0, 1, 2, 3, 4]);
  const days = Array.from({ length: Math.max(0, diffDays(TODAY, due)) }, (_, i) => i + 1).filter(
    (i) => weekdays.includes((i + 1) % 7),
  ).length;
  const left = total * 60 - (plan ? plan.studied / 60 : 0);
  const toggle = (d) =>
    setWeekdays((list) =>
      list.includes(d) ? list.filter((v) => v !== d) : [...list, d].sort((a, b) => a - b),
    );
  const draft = { name, goal, weekdays, stages: plan?.stages ?? [{ estimate: 1 }] };
  // 新建的给一个还没用过的颜色
  const free = Object.keys(LOOK).find((id) => !store.plans().some((p) => p.id === Number(id)));
  const look = plan
    ? lookVars(plan.id)
    : free
      ? lookVars(free)
      : { '--cover': '#e9edf0', '--on': '#17212f' };
  return (
    <form
      className="plan-form"
      onSubmit={(e) => {
        e.preventDefault();
        toast('原型里没做');
        close();
      }}
    >
      <div className="fields">
        <h3>{plan ? `编辑 ${plan.name}` : '新建计划'}</h3>
        <label>
          <span>名字</span>
          <input
            className="field"
            data-autofocus
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          <span>目标</span>
          <input className="field" value={goal} onChange={(e) => setGoal(e.target.value)} />
        </label>
        <label>
          <span>总时长</span>
          <input
            className="field short"
            type="number"
            min="1"
            value={total}
            onChange={(e) => setTotal(Number(e.target.value))}
          />
          小时
        </label>
        <label>
          <span>期限</span>
          <input
            className="field"
            type="date"
            min={TODAY}
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        <div className="row">
          <span>学习日</span>
          <span className="week-picks">
            {[...'一二三四五六日'].map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={weekdays.includes(i)}
                onClick={() => toggle(i)}
              >
                {d}
              </button>
            ))}
          </span>
        </div>
        <p>{days > 0 && left > 0 ? `${days} 个学习日，每天 ${fmt.minutes(left / days)}` : ''}</p>
        <footer>
          <button type="button" className="btn" onClick={close}>
            取消
          </button>
          <button className="btn solid" disabled={!name.trim() || !weekdays.length}>
            {plan ? '保存' : '新建'}
          </button>
        </footer>
      </div>
      <Cover plan={draft} look={look} pages={days + (plan ? pagesOf(plan.id).length - days : 0)} />
    </form>
  );
}
const edit = (plan) => (e) =>
  openPop(e.currentTarget, (close) => <PlanForm plan={plan} close={close} />);

/** 最近 14 天，每天多久写在柱子上 */
function Recent({ plan }) {
  const most = Math.max(...plan.recent.map((d) => Math.max(d.studied / 60, d.target)), 1);
  return (
    <figure className="recent">
      <figcaption>
        最近 14 天<span>平均每天 {fmt.seconds(plan.average)}</span>
      </figcaption>
      <ol>
        {plan.recent.map((d) => (
          <li key={d.date} data-tip={`${fmt.date(d.date)}　${fmt.seconds(d.studied)}`}>
            <span className="bar">
              <i className="goal" style={{ height: `${(d.target / most) * 100}%` }} />
              <i className="ink" style={{ height: `${(d.studied / 60 / most) * 100}%` }} />
            </span>
            <b>{d.studied >= 60 ? hours(d.studied) : ''}</b>
            <span>{Number(d.date.slice(8))}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** 版权页：这本书的各项 */
function Colophon({ plan }) {
  const finish = planFinish(plan);
  const rows = [
    ['开始', near(plan.start)],
    ['期限', `${fmt.date(plan.due)}，还有 ${diffDays(TODAY, plan.due)} 天`],
    ['每天', fmt.minutes(plan.daily)],
    ['学习日', fmt.weekdays(plan.weekdays)],
    [
      '已学',
      `${hours(plan.studied)} / ${fmt.hours(plan.estimate)} 小时，${fmt.percent(plan.progress)}`,
    ],
    ['照最近 14 天', finish ? `${near(finish)}学完，${against(plan.due, finish)}` : '学不完'],
  ];
  return (
    <dl className="colophon">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 一个阶段的说明 */
function StageNote({ plan, stage, index }) {
  const finish = finishDate(plan, stage.left);
  return (
    <section
      className={`stage-note ${stage.state}`}
      onContextMenu={(e) => stageMenu(e, plan.id, stage)}
    >
      <h3>
        <span>{cn(index + 1)}</span>
        {stage.name}
      </h3>
      <p className="goal">{stage.goal}</p>
      {stage.state === 'upcoming' ? (
        <p>还没开始，预估 {fmt.hours(stage.estimate)} 小时</p>
      ) : (
        <>
          <p className="amount">
            <b>{hours(stage.studied)}</b> / {fmt.hours(stage.estimate)} 小时
          </p>
          {stage.end ? (
            <p>
              {near(stage.start)}至 {near(stage.end)}
              <br />
              {against(stage.due, stage.end)}
            </p>
          ) : (
            <p>
              {stage.due ? `期限 ${near(stage.due)}，还有 ${stage.daysLeft} 天` : '没定期限'}
              <br />
              照最近 14 天，
              {finish
                ? [`${near(finish)}学完`, against(stage.due, finish)].filter(Boolean).join('，')
                : '学不完'}
            </p>
          )}
        </>
      )}
      {stage.state === 'current' && (
        <p className="acts">
          <button className="btn" onClick={() => store.finishStage(plan.id)}>
            {plan.stages[index + 1] ? '完成，开始下一个' : '完成'}
          </button>
          <button
            className="btn"
            onClick={(e) =>
              openPop(e.currentTarget, (close) => (
                <ExtendForm planId={plan.id} stage={stage} close={close} />
              ))
            }
          >
            延长…
          </button>
        </p>
      )}
    </section>
  );
}

/** 书顶，加上排在各阶段正下方的说明 */
function Anatomy({ plan, height, openDay }) {
  const pages = pagesOf(plan.id);
  const stage = plan.current;
  const marks = [
    ...(plan.staged && stage?.due ? [{ date: stage.due, text: `期限 ${near(stage.due)}` }] : []),
  ];
  const spans = plan.stages.map((_, i) => Math.max(1, pages.filter((p) => p.stage === i).length));
  return (
    <div className="anatomy">
      <BookTop plan={plan} height={height} marks={marks} onOpen={(d) => openDay(d, plan.id)} />
      {plan.staged && (
        <div
          className="stage-notes"
          style={{ gridTemplateColumns: spans.map((n) => `minmax(168px, ${n}fr)`).join(' ') }}
        >
          {plan.stages.map((s, i) => (
            <StageNote key={s.id} plan={plan} stage={s} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

const NewButton = () => (
  <button className="btn" onClick={edit(null)}>
    <Plus size={14} />
    新建计划
  </button>
);
const EditButton = ({ plan }) => (
  <button className="btn" onClick={edit(plan)}>
    <Pencil size={12} />
    编辑
  </button>
);

const clamp = (min, value, max) => Math.round(Math.max(min, Math.min(max, value)));

function SinglePlan({ plan, openDay }) {
  // 窗口高了，封面先长，剩下的都给书顶
  const [ref, size] = useSize();
  const h = size?.h ?? 740;
  const cover = clamp(200, h * 0.39, 390);
  return (
    <div className="plan-one" ref={ref} style={{ ...lookVars(plan.id), '--cover-h': `${cover}px` }}>
      <Cover plan={plan} pages={pagesOf(plan.id).length} read={readRatio(plan)} />
      <div className="about">
        <header>
          <h2>{plan.name}</h2>
          <p>{plan.goal}</p>
          <EditButton plan={plan} />
          <NewButton />
        </header>
        <div className="facts">
          <Colophon plan={plan} />
          <Recent plan={plan} />
        </div>
      </div>
      <Anatomy plan={plan} height={clamp(84, h - cover - 292, 330)} openDay={openDay} />
    </div>
  );
}

function ManyPlans({ planId, openDay }) {
  const [ref, size] = useSize();
  const h = size?.h ?? 740;
  const cover = clamp(150, h * 0.265, 270);
  const [picked, setPicked] = useState(planId);
  const plans = store.plans();
  const plan = plans.find((p) => p.id === picked);
  return (
    <div className="plan-many" ref={ref} style={{ '--cover-h': `${cover}px` }}>
      <ol className="faces" style={{ '--n': plans.length }}>
        {plans.map((p) => {
          const finish = planFinish(p);
          return (
            <li key={p.id} style={lookVars(p.id)}>
              <button
                aria-pressed={p.id === picked}
                onClick={() => setPicked(p.id)}
                onDoubleClick={() => openDay(TODAY, p.id)}
              >
                <Cover plan={p} pages={pagesOf(p.id).length} read={readRatio(p)} />
                <span className="lines">
                  <span className="sum">
                    <b>{hours(p.studied)}</b> / {fmt.hours(p.estimate)}
                  </span>
                  <span className="meter">
                    <i style={{ width: `${p.progress * 100}%` }} />
                  </span>
                  <span>{near(p.due)}到期</span>
                  <span>{fmt.weekdays(p.weekdays)}</span>
                  <span>每天 {fmt.hm(p.daily)}</span>
                  <span className={finish && finish <= p.due ? '' : 'late'}>
                    {against(p.due, finish) || '学不完'}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <section className="chosen" style={lookVars(plan.id)}>
        <header>
          <h2>{plan.name}</h2>
          <p>{plan.goal}</p>
          <EditButton plan={plan} />
          <NewButton />
        </header>
        <Anatomy plan={plan} height={clamp(54, h - cover - 464, 190)} openDay={openDay} />
        <div className="facts">
          {!plan.staged && <Colophon plan={plan} />}
          <Recent plan={plan} />
        </div>
      </section>
    </div>
  );
}

export function PlansPage({ planId, openDay }) {
  useData();
  useLive(() => Math.floor(store.now().minute));
  return store.mode === 'single' ? (
    <SinglePlan plan={store.plans()[0]} openDay={openDay} />
  ) : (
    <ManyPlans planId={planId} openDay={openDay} />
  );
}
