// 小浮层里的表单：补录、拆分、完成阶段、延长、编辑计划
import { addDays, fmt, store, TODAY } from '../store.js';
import { go, say } from './main.js';
import { $, closeFloat, esc, openFloat } from './ui.js';

const multi = store.mode === 'multi';
const box = () => $('#float');
let submit = null; // 点「确定」时做什么；返回一句话就是没填对
const ends = (ok, note = '') =>
  `<p class="wrong" role="alert">${note}</p><div class="ends"><button class="btn quiet" type="button" data-do="cancel">取消</button><button class="btn main" type="submit">${ok}</button></div>`;
const field = (label, input) => `<label><span>${label}</span>${input}</label>`;
const value = (name) => $(`[name=${name}]`, box()).value.trim();
const minuteOf = (text) => {
  const [, h, m] = /^(\d{1,2})[:：](\d{2})$/.exec(text) ?? [];
  return h && h < 25 && m < 60 ? h * 60 + Number(m) : null;
};
function open(html, at, onSubmit, wide = '') {
  submit = onSubmit;
  openFloat(`<form class="form ${wide}" novalidate>${html}</form>`, at);
}
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const wrong = submit?.();
  if (wrong) $('.wrong', box()).textContent = wrong;
  else closeFloat();
});

export const actions = {
  cancel: () => closeFloat(),
  choose(el) {
    for (const it of el.parentElement.children) it.setAttribute('aria-pressed', it === el);
  },
  toggleDay: (el) => el.setAttribute('aria-pressed', el.getAttribute('aria-pressed') !== 'true'),
  removeSession(el) {
    closeFloat();
    const id = el.dataset.id;
    store.removeSession(Number(id) || id);
  },
  /** 拆分里的加减：每次 5 分钟，剩多少实时算 */
  more(el) {
    const input = el.parentElement.querySelector('input');
    input.value = Math.max(0, Number(input.value) + Number(el.dataset.by));
    left();
  },
};

const choices = (list, picked) =>
  `<div class="choices">${list.map(([id, name]) => `<button type="button" data-do="choose" data-value="${id}" aria-pressed="${id === picked}">${esc(name)}</button>`).join('')}</div>`;

/** 最近的一段空档，最长一小时：默认填的时间不会一确定就说重叠 */
function freeSlot(date, now) {
  let end = date === TODAY ? Math.floor(now) : 20 * 60;
  const list = store.day(date).sessions.toReversed();
  for (const s of list) if (s.to > end - 15 && s.from < end) end = Math.floor(s.from);
  const before = list.find((s) => s.to <= end);
  return [Math.max(end - 60, Math.ceil(before?.to ?? 0)), end];
}

/** 补录。range：在时刻带上拖选的一段 */
export function session(at, ui, range = {}) {
  const { date } = ui;
  const now = store.now().minute;
  const [from, to] = range.to ? [range.from, range.to] : freeSlot(date, now);
  const plans = store.plans().filter((p) => date >= p.start);
  const picked = range.planId ?? store.timer().planId;
  open(
    `<p>补录　<span class="dim">${fmt.date(date)}</span></p>
    ${
      multi
        ? `<div class="row"><span>计划</span>${choices(
            plans.map((p) => [p.id, p.name]),
            picked,
          )}</div>`
        : ''
    }
    <div class="row"><span>时间</span><span class="pair"><input class="edit" name="from" value="${fmt.time(from)}" aria-label="开始" autofocus /><i>–</i><input class="edit" name="to" value="${fmt.time(to)}" aria-label="结束" /></span></div>
    ${field('备注', '<input class="edit" name="note" />')}${ends('补录')}`,
    at,
    () => {
      const [a, b] = [minuteOf(value('from')), minuteOf(value('to'))];
      if (a === null || b === null) return '时间写成 14:30 这样';
      if (b <= a) return '结束要晚于开始';
      if (date === TODAY && b > now + 0.5) return '还没到这个时间';
      const planId =
        Number($('[data-do=choose][aria-pressed=true]', box())?.dataset.value) || picked;
      if (store.day(date).sessions.some((s) => s.from < b - 0.01 && s.to > a + 0.01))
        return '和已有的记录重叠了';
      go({ range: null });
      store.addSession(date, planId, a, b, value('note'));
    },
  );
}

/** 一条学习记录的详情 */
export function detail(at, s) {
  const { plan } = s;
  openFloat(
    `<div class="form"><p>${esc(plan.name)}</p>
    <p class="dim">${fmt.date(s.date)}　${fmt.time(s.from)}–${s.open ? '现在' : fmt.time(s.to)}　${fmt.minutes(s.to - s.from)}</p>
    ${s.note ? `<p>${esc(s.note)}</p>` : ''}${s.source === 'manual' ? '<p class="dim">补录</p>' : ''}
    <div class="ends"><button class="btn" data-do="removeSession" data-id="${s.id}" ${s.open ? 'disabled' : ''}>删除</button></div></div>`,
    at,
  );
}

let splitting = null;
function left() {
  const used = [...box().querySelectorAll('[data-date]')].reduce(
    (sum, el) => sum + Number(el.value || 0),
    0,
  );
  const rest = splitting.minutes - used;
  $('.rest', box()).textContent =
    rest > 0 ? `还有 ${rest} 分钟没排` : rest < 0 ? `多排了 ${-rest} 分钟` : '正好排完';
  return rest;
}
/** 没学够的自己拆到几天里 */
export function split(at, item, days) {
  splitting = item;
  const each = Math.ceil(item.minutes / 2 / 5) * 5;
  open(
    `<p>拆分　<span class="dim">${multi ? `${esc(item.planName)}　` : ''}少学 ${fmt.minutes(item.minutes)}</span></p>
    ${days
      .map(
        (date, i) =>
          `<div class="row"><span>${fmt.dayName(date).length > 2 ? `${fmt.weekdayShort(date)} ${Number(date.slice(8))}日` : fmt.dayName(date)}</span><span class="step"><button type="button" class="btn" data-do="more" data-by="-5" aria-label="少 5 分钟">−</button><input class="edit" data-date="${date}" value="${[each, item.minutes - each][i] ?? 0}" inputmode="numeric" aria-label="${fmt.date(date)}分钟数" /><button type="button" class="btn" data-do="more" data-by="5" aria-label="多 5 分钟">+</button><i>分钟</i></span></div>`,
      )
      .join('')}<p class="rest dim">正好排完</p>${ends('拆分')}`,
    at,
    () => {
      const items = [...box().querySelectorAll('[data-date]')]
        .map((el) => ({ date: el.dataset.date, minutes: Number(el.value) || 0 }))
        .filter((i) => i.minutes > 0);
      if (left()) return '要正好排完才能拆分';
      store.arrange(item.id, items);
      say(`已拆到 ${items.length} 天`);
    },
  );
}
document.addEventListener('input', (e) => e.target.matches('#float [data-date]') && left());

export function finish(at, planId) {
  const { stages, current } = store.plan(planId);
  const next = stages[stages.indexOf(current) + 1];
  open(
    `<p>完成「${esc(current.name)}」</p><p class="dim">学了 ${fmt.hours(current.studied / 60)} 小时，预估 ${fmt.hours(current.estimate)} 小时。${next ? `明天开始「${esc(next.name)}」。` : ''}</p>${ends('完成')}`,
    at,
    () => {
      store.finishStage(planId);
      say(`「${current.name}」已完成`);
    },
  );
}

export function extend(at, planId) {
  const { current } = store.plan(planId);
  open(
    `<p>延长「${esc(current.name)}」</p>${field('再加', '<span class="step"><input class="edit" name="hours" value="20" inputmode="decimal" autofocus /><i>小时</i></span>')}
    ${field('期限', `<input class="edit" name="due" value="${current.due ? addDays(current.due, 14) : store.plan(planId).due}" />`)}${ends('延长')}`,
    at,
    () => {
      const hours = Number(value('hours'));
      if (!(hours >= 0)) return '小时数要写数字';
      if (!/^\d{4}-\d\d-\d\d$/.test(value('due')) || value('due') <= TODAY) return '期限要晚于今天';
      store.extendStage(planId, Math.round(hours * 60), value('due'));
      say(`「${current.name}」已延长 ${hours} 小时`);
    },
  );
}

/** 新建、编辑：只做样子，不保存 */
export function plan(at, it) {
  const days = [...'一二三四五六日'];
  const full = it && store.plan(it.id);
  open(
    `<p>${it ? '编辑计划' : '新建计划'}</p>
    ${field('名称', `<input class="edit" name="name" value="${esc(it?.name ?? '')}" autofocus />`)}
    ${field('目标', `<input class="edit" name="goal" value="${esc(it?.goal ?? '')}" />`)}
    ${field('总时长', `<span class="step"><input class="edit" value="${full ? fmt.hours(full.estimate) : 100}" /><i>小时</i></span>`)}
    ${field('期限', `<input class="edit" value="${it?.due ?? addDays(TODAY, 90)}" />`)}
    ${field('每天', `<span class="step"><input class="edit" value="${it?.daily ?? 60}" /><i>分钟</i></span>`)}
    <div class="row"><span>学习日</span><div class="choices days">${days.map((d, i) => `<button type="button" data-do="toggleDay" aria-pressed="${!it || it.weekdays.includes(i)}">${d}</button>`).join('')}</div></div>
    ${full?.staged ? `<div class="row top"><span>阶段</span><div>${full.stages.map((s) => `<p>${esc(s.name)}　<i>${fmt.hours(s.estimate)} 小时</i></p>`).join('')}</div></div>` : ''}
    ${ends(it ? '保存' : '新建')}`,
    at,
    () => say('原型里不保存'),
    'wide',
  );
}
