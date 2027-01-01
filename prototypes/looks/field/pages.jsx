// 月历和计划页的停靠栏，还有新建、编辑计划的表单
import { useState } from 'react';
import { addDays, diffDays, fmt, store } from '../store.js';
import { inkOf } from './crops.js';
import { StageActions } from './day.jsx';
import { Crop, Strip, closeLayer, finishOn, openBeside, paceText, useStore } from './ui.jsx';

const single = store.mode === 'single';

// ---------- 这个月 ----------
export function Month({ month }) {
  useStore();
  const m = store.month(...month);
  const count = (...list) => m.days.filter((d) => list.includes(d.status)).length;
  const weeks = [];
  m.days.forEach((d, i) => {
    const w = Math.floor((i + m.offset) / 7);
    (weeks[w] ??= []).push(d);
  });
  const sum = (list, k) => list.reduce((s, d) => s + d[k], 0);
  const rows = single
    ? weeks.map((w) => ({
        id: w[0].date,
        name:
          w.length > 1
            ? `${Number(w[0].date.slice(8))}–${Number(w.at(-1).date.slice(8))}日`
            : `${Number(w[0].date.slice(8))}日`,
        studied: sum(w, 'studied'),
        target: sum(w, 'target'),
        ink: '#98b850',
      }))
    : m.plans.map((p) => ({
        id: p.plan.id,
        name: p.plan.name,
        plan: p.plan.id,
        studied: p.studied,
        target: p.target,
        ink: inkOf(p.plan.id),
      }));
  return (
    <section>
      <header>
        <h3>{m.month}月</h3>
        <span>
          {fmt.hours(m.studied / 60)} / {fmt.hours(m.target)} 小时
        </span>
      </header>
      {rows.length > 0 && m.target > 0 && (
        <p className="lead">
          达标 {count('done', 'overtime')} 天，没学够 {count('missed')} 天
        </p>
      )}
      <ul className="rows tight">
        {(m.target || m.studied ? rows : []).map((r) => (
          <li key={r.id} className={r.plan ? 'plan' : 'sum'}>
            {r.plan && <Crop id={r.plan} />}
            <b>{r.name}</b>
            <span>
              {fmt.hours(r.studied / 60)} / {fmt.hours(r.target)}
            </span>
            <Strip value={r.target ? r.studied / 60 / r.target : 0} ink={r.ink} />
          </li>
        ))}
        {!m.target && !m.studied && <li className="none">这个月没有安排</li>}
      </ul>
    </section>
  );
}

// ---------- 最近 14 天 ----------
export function Recent({ planId, children }) {
  useStore();
  const plan = store.plan(planId);
  const most = Math.max(plan.daily * 1.2, ...plan.recent.map((d) => d.studied / 60));
  return (
    <section>
      <header>
        <h3>{single ? '最近 14 天' : plan.name}</h3>
        <span>平均每天 {fmt.hm(plan.average / 60)}</span>
      </header>
      {children}
      <ol className="recent" style={{ '--ink': single ? '#98b850' : inkOf(planId) }}>
        {plan.recent.map((d) => {
          const studied = d.studied / 60;
          const met = studied >= d.target - 0.5;
          return (
            <li
              key={d.date}
              data-met={met || undefined}
              data-now={d.date === store.today || undefined}
              data-tip={`${fmt.date(d.date)}　${studied ? `学了 ${fmt.minutes(studied)}` : d.target ? '没学' : '休息日'}`}
            >
              <i
                style={{
                  '--goal': `${(d.target / most) * 100}%`,
                  '--done': `${(studied / most) * 100}%`,
                }}
              />
              {Number(d.date.slice(8))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------- 多计划：并排比 ----------
export function PlanTable({ picked, on }) {
  useStore();
  return (
    <section>
      <header>
        <h3>计划</h3>
      </header>
      <table>
        <thead>
          <tr>
            <th>名称</th>
            <th>已学</th>
            <th>期限</th>
            <th>每天</th>
            <th>照现在的速度</th>
          </tr>
        </thead>
        <tbody>
          {store.plans().map((p) => {
            const pace = finishOn(p.left, p.average);
            const late = pace && diffDays(p.due, pace);
            return (
              <tr
                key={p.id}
                tabIndex={0}
                data-on={p.id === picked || undefined}
                onClick={() => on.plan(p.id)}
                onContextMenu={(e) => on.planMenu(e, p.id)}
                onDoubleClick={(e) => openBeside(e, <PlanForm plan={p} />)}
              >
                <td>
                  <Crop id={p.id} />
                  <b>{p.name}</b>
                </td>
                <td>
                  <Strip value={p.progress} ink={inkOf(p.id)} />
                  {fmt.hours(p.studied / 60)} / {fmt.hours(p.estimate)}
                </td>
                <td>
                  {fmt.date(p.due)}
                  <small>{diffDays(store.today, p.due)} 天</small>
                </td>
                <td>
                  {fmt.hm(p.daily)}
                  <small>{fmt.weekdays(p.weekdays)}</small>
                </td>
                <td data-late={late > 0 || undefined}>
                  {pace
                    ? late
                      ? `${late > 0 ? '晚' : '早'} ${Math.abs(late)} 天`
                      : '正好'
                    : '没在学'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
export function PlanDetail({ picked }) {
  useStore();
  const p = store.plan(picked);
  const s = p.current;
  return (
    <Recent planId={picked}>
      <p className="lead">
        {s
          ? p.staged
            ? `${s.name}，${s.goal}`
            : p.goal || `${fmt.date(p.start)}开始`
          : '都做完了'}
      </p>
      {s && <p className="lead dim">照现在的速度 {paceText(finishOn(s.left, p.average), s.due)}</p>}
      {s && <StageActions plan={p} stage={s} />}
    </Recent>
  );
}

// ---------- 新建、编辑 ----------
export function PlanForm({ plan }) {
  const [v, set] = useState(() => ({
    name: plan?.name ?? '',
    hours: plan ? Number(fmt.hours(plan.estimate)) : 100,
    due: plan?.due ?? addDays(store.today, 120),
    days: plan?.weekdays ?? [0, 1, 2, 3, 4],
  }));
  const [saved, setSaved] = useState(false);
  const put = (k) => (e) => set({ ...v, [k]: e.target.value });
  let count = 0;
  for (let d = store.today; d <= v.due && count < 2000; d = addDays(d, 1))
    if (v.days.includes((new Date(`${d}T00:00Z`).getUTCDay() + 6) % 7)) count++;
  const left = Math.max(0, v.hours * 60 - (plan ? plan.studied / 60 : 0));
  return (
    <form
      className="form wide"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(true);
      }}
    >
      <h3>{plan ? '编辑计划' : '新建计划'}</h3>
      <label>
        名称 <input value={v.name} onChange={put('name')} />
      </label>
      <label>
        总时长（小时） <input type="number" min="1" value={v.hours} onChange={put('hours')} />
      </label>
      <label>
        期限 <input type="date" min={store.today} value={v.due} onChange={put('due')} />
      </label>
      <div className="week">
        {[...'一二三四五六日'].map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={v.days.includes(i)}
            onClick={() =>
              set({
                ...v,
                days: v.days.includes(i) ? v.days.filter((x) => x !== i) : [...v.days, i].sort(),
              })
            }
          >
            {d}
          </button>
        ))}
      </div>
      <p>{count ? `${count} 个学习日，每天 ${fmt.minutes(left / count)}` : '至少选一个学习日'}</p>
      <div className="acts">
        <button className="main">保存</button>
        <button type="button" onClick={closeLayer}>
          取消
        </button>
        {saved && <small>原型里不保存</small>}
      </div>
    </form>
  );
}
