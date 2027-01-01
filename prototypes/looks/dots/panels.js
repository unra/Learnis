// 各页的文字和控件。圆点不在这里画，这里只留出 data-slot 的位置
import { diffDays, fmt, store, TODAY } from '../store.js';
import { forecast, forecastText, need } from './model.js';
import { short, stripRows, studiedDots } from './layout-today.js';
import { monthView, planView } from './panels-more.js';
import { esc, icons } from './ui.js';

const multi = store.mode === 'multi';
/** 今天、昨天、明天；更远的写日期，不带年份 */
const dayName = (date) => (Math.abs(diffDays(TODAY, date)) > 1 ? short(date) : fmt.dayName(date));
const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plan', '计划'],
];

export function titlebar(ui) {
  const t = store.timer();
  const current = ui.date === TODAY; // 左栏已经有计时器了
  const plan = t.otherRunning ?? t.plan;
  return `<nav class="nav" aria-label="页面">${PAGES.map(
    ([id, name], i) =>
      `<button data-do="page" data-page="${id}" ${ui.page === id ? 'aria-current="page"' : `data-tip="${name}　Ctrl+${i + 1}"`} aria-label="${name}">${icons[id]}<span>${id === 'today' && ui.page === id ? dayName(ui.date) : name}</span></button>`,
  ).join('')}</nav>
  ${
    current
      ? ''
      : `<div class="now ${t.running ? 'on' : ''}"><i></i><span>${esc(plan.name)}</span><b>${t.left ? fmt.clock(Math.ceil(t.left)) : t.target ? `+${fmt.clock(t.extra)}` : fmt.clock(t.studied)}</b><button class="icon" data-do="toggle" data-tip="${t.running ? '暂停' : '开始'}　空格" aria-label="${t.running ? '暂停' : '开始'}">${t.running ? icons.pause : icons.play}</button></div>`
  }
  <div class="drag"></div>
  <button class="icon" data-do="settings" data-tip="设置" aria-label="设置">${icons.gear}</button>
  <span style="width:8px"></span>
  <button class="win" data-do="none" aria-label="最小化">${icons.min}</button>
  <button class="win" data-do="none" aria-label="最大化">${icons.max}</button>
  <button class="win close" data-do="none" aria-label="关闭">${icons.shut}</button>`;
}

export function status(ui) {
  const day = store.day(TODAY);
  const left = day.entries.reduce((sum, e) => sum + e.left, 0);
  const right =
    ui.note ??
    (left > 30 ? `今天还剩 ${fmt.seconds(left)}` : `今天学了 ${fmt.seconds(day.studied)}`);
  const line = {
    today: '一行一周',
    month: '',
    plan: multi ? '一行是一周的量' : '一行 5 小时',
  }[ui.page];
  return `<span class="unit">15 分钟</span><span>${line}</span><span class="gap"></span><span>${esc(right)}</span>`;
}

// ---------- 今天 ----------
export function dayHead(ui) {
  const { date } = ui;
  const far = Math.abs(diffDays(TODAY, date)) > 1;
  const gap = diffDays(TODAY, date);
  const sub = far
    ? `${fmt.weekdayShort(date)}　${Math.abs(gap)} 天${gap > 0 ? '后' : '前'}`
    : fmt.weekday(date);
  return `<div class="head"><h1>${short(date)}<span>${sub}</span></h1><span class="gap"></span>
    ${date === TODAY ? '' : '<button class="btn quiet" data-do="day" data-date="' + TODAY + '">回到今天</button>'}
    <button class="icon" data-do="shift" data-by="-1" data-tip="前一天" aria-label="前一天">${icons.prev}</button><button class="icon" data-do="shift" data-by="1" data-tip="后一天" aria-label="后一天" style="margin:0 -6px 0 -6px">${icons.next}</button></div>`;
}

const stageName = (plan) => {
  const full = store.plan(plan.id);
  return full.staged && full.current ? full.current.name : '';
};

function clock(ui) {
  const t = store.timer();
  const extra = !t.left && t.target;
  const fix = store.day(TODAY).corrections.find((c) => c.planId === t.planId);
  const sign = fix && `${fix.seconds < 0 ? '−' : '+'}${fmt.clock(fix.seconds)}`;
  return `<div class="who"><b>${esc(t.plan.name)}</b><span class="dim">${esc(stageName(t.plan))}</span><span class="gap"></span>${t.otherRunning ? `<span class="other">${esc(t.otherRunning.name)}正在计时</span>` : ''}</div>
    <div class="slot read grab" data-slot="read" role="slider" aria-label="${t.left ? '剩余' : '已学'}" aria-valuetext="${fmt.seconds(t.left || t.studied)}" aria-valuenow="${Math.round(t.studied)}"></div>
    <div class="line">${
      t.target
        ? `<div class="seg"><button data-do="show" data-show="left" aria-pressed="${ui.show === 'left'}">${extra ? '额外学习' : '剩余'}</button><button data-do="show" data-show="done" aria-pressed="${ui.show === 'done'}">已学</button></div><span class="gap"></span><span class="dim">今天目标 ${fmt.minutes(t.target)}</span>`
        : '<span>已学</span><span class="gap"></span><span class="dim">今天休息</span>'
    }</div>
    ${multi ? '' : goal(store.day(TODAY).entries[0], TODAY)}
    <div class="line" style="margin-top:12px"><button class="btn go ${t.running ? '' : 'main'}" data-do="toggle">${t.running ? icons.pause : icons.play}${t.running ? '暂停' : '开始'}</button>
      ${fix ? `<span class="dim">手动修正 ${sign}</span><button class="btn quiet" data-do="unfix" data-id="${fix.id}">撤销</button>` : t.since !== null && t.running ? `<span class="dim">${fmt.time(t.since)} 开始</span>` : ''}</div>`;
}
const goal = (entry, date) => {
  const studied = studiedDots(entry.planId, date, entry.studied).length;
  const total = Math.max(need(entry.target), studied);
  const rows = Math.max(1, Math.ceil(total / Math.max(10, need(entry.target))));
  return `<div class="slot" data-slot="goal" style="height:${rows * 28}px;margin-top:8px"></div>`;
};

/** 别的日子：没有计时器，读数就是那天的合计 */
function oldDay(ui) {
  const day = store.day(ui.date);
  const e = day.entries[0];
  const future = ui.date > TODAY;
  const short = day.target * 60 - day.studied;
  const word = future
    ? day.target
      ? ''
      : '休息日'
    : !day.target
      ? '休息日'
      : day.status === 'missed'
        ? `少学 ${fmt.seconds(short)}`
        : day.studied - day.target * 60 >= 360
          ? `多学 ${fmt.seconds(-short)}`
          : '达标';
  return `<div class="who"><b>${multi ? '全部计划' : esc(e?.plan.name ?? '')}</b></div>
    <div class="slot read" data-slot="read"></div>
    <div class="line"><span>${future ? '这天目标' : '已学'}</span><span class="dim">${word}</span><span class="gap"></span>${future || !day.target ? '' : `<span class="dim">目标 ${fmt.minutes(day.target)}</span>`}</div>
    ${multi || !e || !(e.target || e.studied) ? '' : goal(e, ui.date)}`;
}

function board(ui) {
  if (!multi) return '';
  const day = store.day(ui.date);
  const today = ui.date === TODAY;
  const active = today ? store.timer().planId : null;
  return `<div class="board ${today ? '' : 'still'}" role="listbox" aria-label="计划">${day.entries
    .map((e) => {
      const off = !e.target && !e.studied;
      const value = off
        ? '休息'
        : today && e.left > 30
          ? fmt.hm(Math.ceil(e.left / 60))
          : today
            ? '学完'
            : fmt.hm(ui.date > TODAY ? e.target : e.studied / 60);
      return `<button class="plan-row ${off ? 'off' : ''}" role="option" data-key="p${e.planId}" data-do="select" data-plan="${e.planId}" data-menu-of="plan" aria-selected="${e.planId === active}"><span>${esc(e.plan.name)}</span><span class="slot" data-slot="goal-${e.planId}"></span><span class="${off || value === '学完' ? 'dim' : ''}">${value}</span></button>`;
    })
    .join('')}</div>`;
}

function shortfall(ui) {
  const list = store.pending().filter((p) => ui.date === TODAY || p.date === ui.date);
  if (!list.length) return '';
  return `<section class="short"><h2>没学够</h2>${list
    .map(
      (
        p,
      ) => `<div data-key="${p.id}"><p>${fmt.dayName(p.date)}${multi ? `　${esc(p.planName)}` : ''}　少学 ${fmt.minutes(p.minutes)}</p>
      <div class="line"><button class="btn" data-do="arrange" data-id="${p.id}" data-how="spread">均分</button><button class="btn" data-do="arrange" data-id="${p.id}" data-how="nextDay">顺延</button><button class="btn" data-do="splitUp" data-id="${p.id}">拆分</button></div></div>`,
    )
    .join('')}</section>`;
}

function todos(ui) {
  const { todos: list } = store.day(ui.date);
  return `<section><h2>待办</h2>${list
    .map(
      (
        t,
      ) => `<div class="item ${t.done ? 'done' : ''} ${ui.pick?.id === t.id ? 'pick' : ''}" data-key="t${t.id}" data-do="pick" data-kind="todo" data-id="${t.id}" data-menu-of="todo">
      <button class="check" data-do="check" data-id="${t.id}" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)}">${icons.check}</button>
      ${ui.edit === t.id ? `<input class="edit" data-key="edit" data-edit="${t.id}" value="${esc(t.title)}" />` : `<span class="title" data-key="title">${esc(t.title)}</span>${multi && t.plan ? `<span class="dim">${esc(t.plan.name)}</span>` : ''}<button class="icon" data-do="drop" data-id="${t.id}" data-tip="删除　Delete" aria-label="删除">${icons.close}</button>`}</div>`,
    )
    .join(
      '',
    )}<input class="add" data-key="add" id="add" placeholder="加一条待办" aria-label="加一条待办" /></section>`;
}

function adjusts(ui) {
  const { adjustments } = store.day(ui.date);
  if (!adjustments.length) return '';
  const plan = (id) => store.plans().find((p) => p.id === id).name;
  return `<section><h2>调整记录</h2>${adjustments
    .map((a) => {
      const own = a.items.filter((i) => i.date === ui.date).reduce((sum, i) => sum + i.minutes, 0);
      const all = a.items.reduce((sum, i) => sum + i.minutes, 0);
      const to = a.items.length > 1 ? `后面 ${a.items.length} 天` : fmt.date(a.items[0].date);
      const text =
        a.from === ui.date
          ? `调出 ${fmt.minutes(all)}，到${to}`
          : `调入 ${fmt.minutes(own)}，来自${fmt.date(a.from)}`;
      return `<div class="item" data-key="a${a.id}"><span class="title">${multi ? `${esc(plan(a.planId))}　` : ''}${text}</span><button class="btn quiet" data-do="unarrange" data-id="${a.id}">撤销</button></div>`;
    })
    .join('')}</section>`;
}

function todayView(ui) {
  const rows = stripRows(ui, ui.stripCount);
  const plan = store.plans()[0];
  const top = multi
    ? ''
    : `<div class="head"><h1>${fmt.hours(plan.studied / 60)}<span>/ ${fmt.hours(plan.estimate)} 小时</span></h1><span class="gap"></span><span class="dim">${forecastText(forecast(plan).end, plan.due)}</span></div>`;
  return `<section class="view">${top}
      <div class="slot fill" data-slot="field"></div>
      <div class="head" style="margin-top:14px"><h2>学习记录</h2>${multi || rows.length < 2 ? '' : `<span class="dim">最近 ${rows.length} 天</span>`}<span class="gap"></span>${ui.date > TODAY ? '' : '<button class="btn quiet" data-do="addSession">补录</button>'}</div>
      <div class="slot" data-slot="strip" style="height:${ui.stripHeight}px"></div></section>`;
}

/** 左边是「这一天」，三页都一样，换页时不动；右边换看的范围 */
export function page(ui) {
  const view = { today: todayView, month: monthView, plan: planView }[ui.page];
  return `<section class="side">${dayHead(ui)}${ui.date === TODAY ? clock(ui) : oldDay(ui)}${board(ui)}
      <div class="lists" data-key="lists">${shortfall(ui)}${todos(ui)}${adjusts(ui)}</div></section>
    <div class="split" data-split role="separator" aria-orientation="vertical" tabindex="0" aria-label="调整左右宽窄"></div>
    ${view(ui).replace('<section class="view"', `<section class="view" data-key="${ui.page}"`)}`;
}
