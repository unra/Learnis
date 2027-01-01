// 月历和计划两页右边的文字和控件
import { fmt, store, TODAY } from '../store.js';
import { hoursOf, short, stripHeight, stripRows } from './layout-today.js';
import { monthOf, WEEK_TOTAL } from './layout-month.js';
import { forecast, forecastText } from './model.js';
import { $, esc, icons } from './ui.js';

const multi = store.mode === 'multi';
const h = (seconds) => fmt.hours(seconds / 60);

// ---------- 月历 ----------
/** 第几行亮着：告诉你这个计划在每格里占哪一行 */
const place = (i, n) =>
  `<svg width="6" height="${n * 5}" viewBox="0 0 6 ${n * 5}">${Array.from({ length: n }, (_, k) => `<circle cx="3" cy="${k * 5 + 2.5}" r="1.900" fill="${k === i ? '#f3f3f4' : '#4a4a50'}"/>`).join('')}</svg>`;

export function monthView(ui) {
  const m = monthOf(ui);
  const met = m.days.filter((d) => d.status === 'done' || d.status === 'overtime').length;
  const missed = m.days.filter((d) => d.status === 'missed').length;
  const here = ui.month === TODAY.slice(0, 7);
  const weeks = Math.ceil((m.offset + m.days.length) / 7);
  const plans = store.plans();
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const day = m.days[i - m.offset];
    if (!day) return '<div></div>';
    const total =
      day.date > TODAY
        ? day.target
          ? fmt.hm(day.target)
          : ''
        : day.target || day.studied
          ? `${fmt.hm(day.studied / 60)}${day.target ? `<i>/ ${fmt.hm(day.target)}</i>` : ''}`
          : '';
    const met = ['done', 'overtime', 'studied'].includes(day.status) || day.date === TODAY;
    return `<div class="day ${day.date === ui.date ? 'pick' : ''} ${day.date > TODAY ? 'later' : met ? 'met' : ''}" data-day="${day.date}" role="gridcell" aria-selected="${day.date === ui.date}" aria-label="${fmt.date(day.date)}，${fmt.seconds(day.studied)}"><p><b>${Number(day.date.slice(8))}</b><span>${total}</span></p></div>`;
  });
  const rows = Array.from({ length: weeks }, (_, w) => {
    const days = m.days.filter((_, i) => Math.floor((i + m.offset) / 7) === w);
    const studied = days.reduce((sum, d) => sum + d.studied, 0);
    const target = days.reduce((sum, d) => sum + d.target, 0);
    return `${cells.slice(w * 7, w * 7 + 7).join('')}<div class="week">${studied ? h(studied) : '0'}<i>/ ${fmt.hours(target)}</i></div>`;
  });
  const list = stripRows(ui, 1);
  return `<section class="view">
    <div class="head"><h1>${m.year}年${m.month}月<span>${h(m.studied)} / ${fmt.hours(m.target)} 小时</span></h1><span class="dim" style="margin-left:10px">${[met && `达标 ${met} 天`, missed && `没学够 ${missed} 天`].filter(Boolean).join('　')}</span><span class="gap"></span>
      ${here ? '' : '<button class="btn quiet" data-do="thisMonth">回到本月</button>'}
      <button class="icon" data-do="shiftMonth" data-by="-1" data-tip="上个月" aria-label="上个月">${icons.prev}</button><button class="icon" data-do="shiftMonth" data-by="1" data-tip="下个月" aria-label="下个月" style="margin:0 -6px">${icons.next}</button></div>
    ${
      multi
        ? `<div class="legend">${m.plans
            .map((r) => {
              const i = plans.findIndex((p) => p.id === r.plan.id);
              return `<button data-key="f${r.plan.id}" data-do="focus" data-plan="${r.plan.id}" data-menu-of="plan" aria-pressed="${ui.focus === r.plan.id}">${place(i, plans.length)}<span>${esc(r.plan.name)}</span><span class="dim">${h(r.studied)} / ${fmt.hours(r.target)}</span></button>`;
            })
            .join('')}</div>`
        : ''
    }
    <div class="weekdays" style="padding-right:${WEEK_TOTAL}px">${[...'一二三四五六日'].map((d) => `<span>周${d}</span>`).join('')}<span class="total">一周</span></div>
    <div class="slot fill grid" data-slot="grid" role="grid" style="grid-template:repeat(${weeks}, minmax(0, 1fr)) / repeat(7, minmax(0, 1fr)) ${WEEK_TOTAL}px">${rows.join('')}</div>
    ${
      ui.monthStrip
        ? `<div class="head" style="margin-top:8px"><h2>学习记录</h2><span class="dim">${fmt.dayName(ui.date)}</span><span class="gap"></span>${ui.date > TODAY ? '' : '<button class="btn quiet" data-do="addSession">补录</button>'}</div>
      <div class="slot" data-slot="strip" style="height:${stripHeight(list, 10)}px"></div>`
        : ''
    }</section>`;
}

// ---------- 计划 ----------
const row = (name, value, note = '') =>
  `<div class="fact"><dt>${name}</dt><dd>${value}${note ? `<span class="dim">${note}</span>` : ''}</dd></div>`;

function stageColumn(plan, stage, end) {
  const next = plan.stages[plan.stages.indexOf(stage) + 1];
  const { state } = stage;
  const over = stage.studied / 60 - stage.estimate;
  const when =
    state === 'done'
      ? `${short(stage.start)} – ${short(stage.end)}`
      : state === 'current'
        ? `${short(stage.start)}开始${stage.due ? `，期限 ${short(stage.due)}` : ''}`
        : '还没开始';
  const note =
    state === 'done'
      ? over > 0
        ? `比预估多用 ${fmt.hours(over)} 小时`
        : `比预估少用 ${fmt.hours(-over)} 小时`
      : end
        ? `照现在的速度 ${short(end)}做完`
        : '';
  return `<div class="stage ${state}" data-key="s${stage.id}">
    <div class="slot fill" data-slot="tower-${stage.id}"></div>
    <h3>${esc(stage.name)}<span>${hoursOf(stage)}</span></h3>
    <p>${esc(stage.goal)}</p><p class="dim">${when}</p><p class="dim">${note}</p>
    <div class="line">${
      state === 'current'
        ? `<button class="btn" data-do="finishStage" data-plan="${plan.id}">${next ? '完成，开始下一个' : '完成'}</button><button class="btn quiet" data-do="extendStage" data-plan="${plan.id}">延长</button>`
        : ''
    }</div></div>`;
}

function singlePlan(plan) {
  const f = forecast(plan);
  const ends = new Map(f.stages.map((s) => [s.id, s.end]));
  return `<section class="view">
    <div class="head"><h1>${h(plan.studied)}<span>/ ${fmt.hours(plan.estimate)} 小时</span></h1><span class="gap"></span><span class="dim">${forecastText(f.end, plan.due)}</span></div>
    <div class="stages fill" style="grid-template-columns:repeat(${plan.stages.length}, minmax(0, 1fr))">${plan.stages.map((s) => stageColumn(plan, s, ends.get(s.id))).join('')}</div>
    <div class="under">
      <div class="days"><h2>最近 14 天</h2><div class="slot" data-slot="recent-${plan.id}"></div>
        <div class="dates">${plan.recent.map((d) => `<span class="${d.date === TODAY ? 'on' : ''}">${Number(d.date.slice(8))}</span>`).join('')}</div></div>
      <dl class="facts"><div class="head"><h2>${esc(plan.goal)}</h2><span class="gap"></span><button class="btn quiet" data-do="editPlan" data-plan="${plan.id}">编辑计划</button><button class="btn quiet" data-do="newPlan">新建计划</button></div>
        ${row('每天', fmt.minutes(plan.daily))}${row('学习日', fmt.weekdays(plan.weekdays))}${row('最近平均', `每天 ${fmt.seconds(plan.average)}`)}${row('期限', fmt.date(plan.due), `还有 ${Math.round((Date.parse(plan.due) - Date.parse(TODAY)) / 864e5)} 天`)}</dl>
    </div></section>`;
}

const stageLines = (plan) =>
  `${plan.stages
    .map(
      (s) =>
        `<div class="stage-line ${s.state}"><span>${esc(s.name)}</span><span>${hoursOf(s)}</span><span>${s.state === 'done' ? `${short(s.end)}做完` : s.state === 'current' ? (s.due ? `期限 ${short(s.due)}` : '没有期限') : '还没开始'}</span></div>`,
    )
    .join('')}${
    plan.current
      ? `<div class="line"><button class="btn" data-do="finishStage" data-plan="${plan.id}">${plan.stages.at(-1) === plan.current ? '完成' : '完成，开始下一个'}</button><button class="btn quiet" data-do="extendStage" data-plan="${plan.id}">延长</button></div>`
      : ''
  }`;

const NAME = 60; // 左边一列小标题
function multiPlan(plans) {
  const active = store.timer().planId;
  // 列宽跟着点场走：一行是一周的量，本来就有宽有窄。取放得下的最大间距
  const room = ($('.view')?.clientWidth ?? 884) - 40 - NAME - plans.length * 12;
  const widths = (p) => plans.map((it) => Math.max(106, (it.daily / 15) * it.weekdays.length * p));
  let pitch = 12;
  while (pitch > 3 && widths(pitch).reduce((a, b) => a + b) > room) pitch -= 1;
  const columns = `${NAME}px ${widths(pitch)
    .map((w) => `${w}px`)
    .join(' ')}`;
  const line = (name, make) =>
    `<div class="cell name">${name}</div>${plans.map((p) => `<div class="cell ${p.id === active ? 'on' : ''}">${make(p, forecast(p))}</div>`).join('')}`;
  return `<section class="view">
    <div class="compare fill" style="grid-template-columns:${columns}">
      <div class="cell name tall"></div>${plans.map((p) => `<div class="cell tall" data-key="t${p.id}" data-do="select" data-plan="${p.id}" data-menu-of="plan"><div class="slot fill" data-slot="tower-${p.id}"></div></div>`).join('')}
      <div class="cell name"></div>${plans.map((p) => `<button class="cell title ${p.id === active ? 'on' : ''}" data-key="n${p.id}" role="option" aria-selected="${p.id === active}" data-do="select" data-plan="${p.id}" data-menu-of="plan">${esc(p.name)}</button>`).join('')}
      ${line('已学', (p) => hoursOf(p))}
      ${line('预计做完', (p, f) => (f.end ? `${short(f.end)}${f.late > 0 ? `<b>晚 ${f.late} 天</b>` : ''}` : '算不出'))}
      ${line('期限', (p) => short(p.due))}
      ${line('每天', (p) => fmt.minutes(p.daily))}
      ${line('学习日', (p) => fmt.weekdays(p.weekdays))}
      <div class="cell name">阶段</div>${plans.map((p) => `<div class="cell own">${p.staged ? stageLines(p) : ''}</div>`).join('')}
      <div class="cell name low">最近 14 天</div>${plans.map((p) => `<div class="cell low"><div class="slot" data-slot="recent-${p.id}"></div></div>`).join('')}
    </div>
    <div class="head" style="margin-top:10px"><span class="gap"></span><button class="btn quiet" data-do="editPlan" data-plan="${active}">编辑计划</button><button class="btn" data-do="newPlan">新建计划</button></div>
  </section>`;
}
export const planView = () => (multi ? multiPlan(store.plans()) : singlePlan(store.plans()[0]));
