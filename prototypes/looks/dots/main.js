// 点阵：状态、排版、操作
import { addDays, fmt, range, store, TODAY, weekdayOf } from '../store.js';
import { DotLayer } from './dots.js';
import { describe, QUARTER } from './model.js';
import * as today from './layout-today.js';
import * as month from './layout-month.js';
import * as plan from './layout-plan.js';
import { page, status, titlebar } from './panels.js';
import * as forms from './forms.js';
import { $, closeFloat, esc, floating, hideTip, morph, openMenu, showTip } from './ui.js';

const multi = store.mode === 'multi';
export const ui = {
  page: 'today',
  date: TODAY, // 「今天」页和月历共用：正在看哪一天
  month: TODAY.slice(0, 7),
  show: 'left',
  pick: null, // { kind: 'todo' | 'session', id }
  edit: null, // 正在改名的待办
  drag: null, // 正在拖的读数，秒
  range: null, // 时刻带上拖选的一段
  preview: null, // 没学够的要排到哪几天
  focus: null, // 月历上单看哪个计划
  note: null,
  stripCount: 7,
  stripHeight: 0,
  monthStrip: true, // 月历下面放不放得下时刻带
};
const layer = new DotLayer($('#dots'));
let zones = {};

// ---------- 排版：先放文字和控件，再量出空位，把点填进去 ----------
const rectOf = (name) => $(`[data-slot="${name}"]`)?.getBoundingClientRect();

function measureToday() {
  const view = $('.view')?.getBoundingClientRect();
  if (!view) return null;
  const inner = { width: view.width - 40, height: view.height - 24 };
  if (multi) {
    const pitch = Math.max(6, Math.min(16, Math.floor((inner.width - 100 - 46) / 68)));
    const rows = today.stripRows(ui, 1);
    const stripHeight = today.stripHeight(rows, pitch);
    const blocks = today.weekBlocks(store.plans());
    const field = today.blocksPitch(blocks, inner.width, inner.height - stripHeight - 42);
    return { pitch, rows, stripHeight, blocks, field };
  }
  const sections = today.weekSections(store.plans()[0]);
  const across = Math.floor((inner.width - 60 - 46) / 68);
  const fixed = 28 + 42 + today.sectionHeads(sections);
  // 高度不够时先少看几天，再缩小点
  for (const count of [7, 5, 3, 1]) {
    const rows = today.stripRows(ui, count);
    const down = (p) =>
      (inner.height - fixed - today.stripHeight(rows, p)) / today.sectionRows(sections);
    let pitch = Math.min(across, 18);
    while (pitch > 5 && down(pitch) < pitch) pitch -= 1;
    if (pitch < Math.min(across, 9) && count > 1) continue;
    return { pitch, rows, stripHeight: today.stripHeight(rows, pitch), field: pitch, count };
  }
}

function layoutToday() {
  const m = measureToday();
  const parts = [];
  const field = rectOf('field');
  if (multi) {
    const blocks = today.weekBlocksDots(m.blocks, field, m.field, ui);
    parts.push(blocks);
    zones.blocks = blocks.zones;
  } else parts.push(today.weekField(store.plans()[0], field, m.field, ui));
  const strip = today.strip(ui, rectOf('strip'), m.pitch, m.rows);
  parts.push(strip);
  zones.strip = strip.marks;
  return parts;
}
/** 左栏的点：读数、今天目标 */
function layoutSide() {
  const read = today.readoutDots(ui, rectOf('read'));
  zones = { read: read.marks };
  const { entries } = store.day(ui.date);
  return [
    read,
    ...entries.map((entry) => {
      const rect = rectOf(multi ? `goal-${entry.planId}` : 'goal');
      return rect && { dots: today.goalDots(entry, ui.date, rect, { limit: multi ? 12 : 28 }) };
    }),
  ].filter(Boolean);
}
const views = {
  today: layoutToday,
  month: () => month.layout(ui, rectOf, zones),
  plan: () => plan.layout(ui, rectOf),
};
/** 有些地方要先知道放不放得下，才定要不要画 */
function fit() {
  if (ui.page === 'today') {
    const m = measureToday();
    return { stripHeight: m.stripHeight, stripCount: m.count ?? ui.stripCount };
  }
  if (ui.page === 'month') return { monthStrip: month.roomForStrip(ui, $('.view').clientHeight) };
  return {};
}

/** move：点怎么走。不传就是立刻到位 */
export function render(move = {}) {
  morph($('#titlebar'), titlebar(ui));
  morph($('#status'), status(ui));
  morph($('#page'), page(ui));
  const next = fit();
  if (Object.keys(next).some((k) => next[k] !== ui[k])) {
    Object.assign(ui, next);
    morph($('#page'), page(ui));
  }
  const parts = [...layoutSide(), ...views[ui.page]()];
  layer.set(
    parts.flatMap((p) => p.dots ?? []),
    move,
  );
  morph(
    $('#labels'),
    parts
      .flatMap((p) => p.labels ?? [])
      .map(
        (l) =>
          `<span class="${l.cls ?? ''}" style="left:${Math.round(l.x)}px;top:${Math.round(l.y)}px">${esc(l.text)}</span>`,
      )
      .join(''),
  );
  if (ui.edit) {
    const input = $('[data-edit]');
    if (input && document.activeElement !== input) {
      input.focus();
      input.select();
    }
  }
}
const NOW = { time: 0 };
const SOFT = { time: 180 };
const FLY = { time: 300, spread: 90 }; // 换页：同一批点飞到新的位置

/** 改状态、重画。跨页时点会飞过去 */
export function go(patch, move) {
  const far = patch.page && patch.page !== ui.page;
  if (far) closeFloat();
  Object.assign(ui, patch);
  hideTip();
  render(move ?? (far ? FLY : SOFT));
}

// ---------- 操作 ----------
const nextDays = (planId, n) => {
  const { weekdays, due } = store.plans().find((p) => p.id === planId);
  return range(addDays(TODAY, 1), due)
    .filter((d) => weekdays.includes(weekdayOf(d)))
    .slice(0, n);
};
const spreadOf = (item, how) =>
  how === 'nextDay'
    ? [{ date: nextDays(item.planId, 1)[0], minutes: item.minutes }]
    : nextDays(item.planId, 5).map((date, i) => ({
        date,
        minutes: Math.floor(item.minutes / 5) + (i < item.minutes % 5 ? 1 : 0),
      }));
let noteTimer = 0;
/** 状态栏上说一句，过一会儿自己消失 */
export function say(text) {
  ui.note = text;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => go({ note: null }), 4000);
  render(SOFT);
}
const openDay = (date) => go({ date, month: date.slice(0, 7), pick: null, range: null });

const actions = {
  page: (el) => go({ page: el.dataset.page, pick: null, edit: null, preview: null }),
  day: (el) => openDay(el.dataset.date),
  shift: (el) => openDay(addDays(ui.date, Number(el.dataset.by))),
  toggle: () => store.toggle(),
  show: (el) => go({ show: el.dataset.show }),
  unfix: (el) => store.removeCorrection(Number(el.dataset.id)),
  select(el) {
    const id = Number(el.dataset.plan);
    if (ui.date === TODAY) store.select(id);
  },
  arrange(el) {
    ui.preview = null;
    store.arrange(el.dataset.id, el.dataset.how);
    say(el.dataset.how === 'spread' ? '已均分到后面 5 个学习日' : '已顺延到下一个学习日');
  },
  unarrange: (el) => store.undoAdjustment(Number(el.dataset.id)),
  splitUp(el) {
    const item = store.pending().find((p) => p.id === el.dataset.id);
    forms.split(el, item, nextDays(item.planId, 5));
  },
  addSession: (el) => forms.session(el, ui),
  check(el) {
    const id = Number(el.dataset.id);
    const todo = store.day(ui.date).todos.find((t) => t.id === id);
    store.updateTodo(id, { done: !todo.done });
  },
  drop: (el) => store.removeTodo(Number(el.dataset.id)),
  pick: (el) => go({ pick: { kind: el.dataset.kind, id: Number(el.dataset.id) } }),
  settings: () => say('原型里没做'),
  none: () => {},
  shiftMonth: (el) => moveMonth(Number(el.dataset.by)),
  thisMonth: () => go({ month: TODAY.slice(0, 7), date: TODAY }),
  focus: (el) =>
    go({ focus: ui.focus === Number(el.dataset.plan) ? null : Number(el.dataset.plan) }),
  finishStage: (el) => forms.finish(el, Number(el.dataset.plan)),
  extendStage: (el) => forms.extend(el, Number(el.dataset.plan)),
  editPlan: (el) =>
    forms.plan(
      el,
      store.plans().find((p) => p.id === Number(el.dataset.plan)),
    ),
  newPlan: (el) => forms.plan(el, null),
};
function moveMonth(by) {
  const [y, m] = ui.month.split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
  go({ month: at }); // 左边看的那一天不跟着变
}
addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el && !el.closest('#float')) actions[el.dataset.do]?.(el, e);
  else if (el) forms.actions[el.dataset.do]?.(el, e);
});
addEventListener('dblclick', (e) => {
  const row = e.target.closest('[data-plan][role=option]');
  if (row && ui.date === TODAY) return start(Number(row.dataset.plan));
  const todo = e.target.closest('[data-kind=todo]');
  if (todo) return go({ edit: Number(todo.dataset.id) });
  const m = layer.hit(e.clientX, e.clientY)?.m;
  if (ui.page === 'month' && (m?.date || e.target.closest('[data-slot=grid]')))
    go({ page: 'today' });
  else if (ui.page === 'plan' && m?.date) go({ page: 'today', date: m.date });
});
const start = (planId) => {
  const t = store.timer();
  if (t.planId !== planId || !t.running) store.start(planId);
};

// ---------- 待办：加、改名 ----------
addEventListener('keydown', (e) => {
  const input = e.target;
  if (input.id === 'add' && e.key === 'Enter' && input.value.trim()) {
    store.addTodo(ui.date, input.value.trim(), multi ? null : store.plans()[0].id);
    input.value = '';
  }
  if (input.dataset?.edit && e.key === 'Enter') input.blur();
  if (input.dataset?.edit && e.key === 'Escape') {
    input.value = '';
    input.blur();
    e.stopImmediatePropagation();
  }
});
addEventListener('focusout', (e) => {
  const id = Number(e.target.dataset?.edit);
  if (!id || ui.edit !== id) return;
  const title = e.target.value.trim();
  ui.edit = null;
  if (title) store.updateTodo(id, { title });
  else render(SOFT);
});

// ---------- 键盘 ----------
function remove() {
  if (!ui.pick) return;
  const { kind, id } = ui.pick;
  ui.pick = null;
  if (kind === 'todo') store.removeTodo(id);
  else store.removeSession(id);
}
const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
function arrow([dx, dy]) {
  if (ui.page === 'month') {
    // 选中的那天不在眼前这个月，就从 1 号开始
    const here = ui.date.startsWith(ui.month);
    const date = here ? addDays(ui.date, dx + dy * 7) : `${ui.month}-01`;
    return go({ date, month: date.slice(0, 7) });
  }
  if (ui.page === 'plan' && dx) return plan.step(dx);
  if (dx) return openDay(addDays(ui.date, dx));
  if (ui.pick?.kind === 'todo') {
    const list = store.day(ui.date).todos;
    const i = list.findIndex((t) => t.id === ui.pick.id) + dy;
    if (list[i]) go({ pick: { kind: 'todo', id: list[i].id } });
    return;
  }
  if (!multi || ui.date !== TODAY) return;
  const ids = store.plans().map((p) => p.id);
  const next = ids[ids.indexOf(store.timer().planId) + dy];
  if (next) store.select(next);
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (closeFloat()) return;
    return go({ pick: null, range: null, focus: null, edit: null });
  }
  if (e.ctrlKey && '123'.includes(e.key)) {
    e.preventDefault();
    return go({ page: ['today', 'month', 'plan'][Number(e.key) - 1], pick: null });
  }
  if (floating() || e.target.matches('input') || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') {
    // 焦点停在别的按钮上时，空格仍然归那个按钮
    if (e.target.matches('button') && e.target.matches(':focus-visible')) return;
    e.preventDefault();
    store.toggle();
  } else if (e.target.matches('[data-split]') && arrows[e.key]?.[0]) {
    resize(side + arrows[e.key][0] * 16);
  } else if (arrows[e.key]) {
    e.preventDefault();
    arrow(arrows[e.key]);
  } else if (e.key === 'Delete') remove();
  else if (e.key === 'F2' && ui.pick?.kind === 'todo') go({ edit: ui.pick.id });
  else if (e.key === 'Enter' && ui.page === 'month' && !e.target.matches('button'))
    go({ page: 'today' });
});

// ---------- 右键菜单 ----------
addEventListener('contextmenu', (e) => {
  e.preventDefault();
  hideTip();
  const at = { x: e.clientX, y: e.clientY };
  const el = e.target.closest('[data-menu-of]');
  if (el?.dataset.menuOf === 'todo') {
    const id = Number(el.dataset.id);
    const todo = store.day(ui.date).todos.find((t) => t.id === id);
    go({ pick: { kind: 'todo', id } });
    return openMenu(
      [
        [todo.done ? '标为没完成' : '标为完成', () => store.updateTodo(id, { done: !todo.done })],
        ['改名', () => go({ edit: id }), 'F2'],
        ...(multi
          ? [
              '-',
              ...[null, ...store.plans()].map((p) => [
                `${(todo.planId ?? null) === (p?.id ?? null) ? '● ' : '　 '}${p?.name ?? '不属于计划'}`,
                () => store.updateTodo(id, { planId: p?.id ?? null }),
              ]),
            ]
          : []),
        '-',
        ['删除', () => store.removeTodo(id), 'Delete'],
      ],
      at,
    );
  }
  const dot = layer.hit(e.clientX, e.clientY);
  const planId = Number(el?.dataset.plan) || planAt(e) || dot?.m?.planId;
  if (e.target.closest('[data-slot=read]') && ui.date === TODAY) {
    const fix = store.day(TODAY).corrections.find((c) => c.planId === store.timer().planId);
    return openMenu(
      [
        [store.timer().running ? '暂停' : '开始', () => store.toggle(), '空格'],
        [
          ui.show === 'left' ? '看已学' : '看剩余',
          () => go({ show: ui.show === 'left' ? 'done' : 'left' }),
        ],
        '-',
        ['撤销手动修正', fix && (() => store.removeCorrection(fix.id))],
      ],
      at,
    );
  }
  if (dot?.m?.kind === 'slot' && dot.m.session) {
    const s = dot.m.session;
    go({ pick: { kind: 'session', id: s.id } });
    return openMenu(
      [
        ['看详情', () => forms.detail(at, s, ui)],
        '-',
        ['删除这条记录', s.open ? null : () => store.removeSession(s.id), 'Delete'],
      ],
      at,
    );
  }
  const date = dot?.m?.date ?? month.dayAt(e);
  const p = planId && store.plans().find((it) => it.id === planId);
  const items = [];
  if (p && multi) items.push([`开始 ${p.name}`, () => start(p.id)]);
  if (date && date !== ui.date) items.push([`看${fmt.dayName(date)}`, () => openDay(date)]);
  if (date && date <= TODAY)
    items.push(['补录到这天', () => (openDay(date), forms.session(at, ui, { planId }))]);
  if (p) items.push(...(items.length ? ['-'] : []), ['编辑计划', () => forms.plan(at, p)]);
  if (items.length) openMenu(items, at);
});
const planAt = ({ clientX: x, clientY: y }) =>
  zones.blocks?.find((z) => x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h)?.planId;

// ---------- 指着点：说这是哪天哪一段 ----------
let over = null;
addEventListener('pointermove', (e) => {
  if (press) return press.move?.(e);
  const inside = e.target.closest?.('[data-slot]');
  const dot = inside && !floating() ? layer.hit(e.clientX, e.clientY) : null;
  if (dot?.m) {
    const [title, more] = describe(dot.m);
    const text = [more].flat().filter(Boolean).join('　');
    showTip(`${esc(title)}${text ? `<p>${esc(text)}</p>` : ''}`, e.clientX + 14, e.clientY + 18);
    over = dot;
  } else if (over) {
    over = null;
    hideTip();
  }
});
addEventListener('pointerleave', hideTip);

// 停在「均分 / 顺延」上，先看到这些点会落到哪几天
addEventListener('pointerover', (e) => {
  const el = e.target.closest?.('[data-do=arrange]');
  const item = el && store.pending().find((p) => p.id === el.dataset.id);
  if (item) go({ preview: { planId: item.planId, items: spreadOf(item, el.dataset.how) } });
  else if (ui.preview) go({ preview: null });
});

// ---------- 按住拖：读数、时刻带、分隔线 ----------
let press = null;
let side = Number(sessionStorage.dotsSide) || 316;
function resize(width) {
  side = Math.round(Math.max(296, Math.min(width, innerWidth - 560, 480)));
  sessionStorage.dotsSide = side;
  document.documentElement.style.setProperty('--side', `${side}px`);
  render(NOW);
}

function dragRead(e) {
  // 按住时、分、秒哪一段就调哪一段：往上拖加，往下拖减；拖得快，走得多
  const marks = zones.read;
  const colons = marks.filter((m) => m.char === ':');
  const after = colons.filter((m) => m.from > e.clientX).length;
  const unit = [1, 60, 3600][after] ?? 60;
  const t = store.timer();
  const sign = ui.show === 'left' && t.left ? -1 : 1;
  const max = 24 * 3600 - 60;
  const el = $('[data-slot=read]');
  let [y, at, sum, speed] = [e.clientY, e.timeStamp, 0, 0];
  el.classList.add('on');
  const show = () => {
    const raw = Math.round(sum) * unit * sign;
    ui.drag = Math.max(-t.studied, Math.min(raw, max - t.studied));
    render({ time: 90 });
  };
  const add = (dy, dt) => {
    speed = dy / Math.max(1, dt);
    sum += (dy / 14) * (1 + Math.min(5, Math.abs(speed) * 2.2)); // 慢慢拖 14 像素走一格
    show();
  };
  press = {
    move(ev) {
      add(y - ev.clientY, ev.timeStamp - at);
      [y, at] = [ev.clientY, ev.timeStamp];
    },
    up() {
      el.classList.remove('on');
      const seconds = Math.round(ui.drag ?? 0);
      ui.drag = null;
      if (seconds) store.correct(t.planId, seconds);
      else render(SOFT);
    },
  };
}

function dragStrip(e) {
  const row = zones.strip?.find((r) => Math.abs(e.clientY - r.y) <= r.h / 2);
  if (!row) return;
  const at = (ev) => row.hour * 60 + Math.floor((ev.clientX - row.left) / row.pitch) * QUARTER;
  const from = at(e);
  if (from < row.hour * 60 || from >= 24 * 60) return;
  const dot = layer.hit(e.clientX, e.clientY);
  if (dot?.m?.session) {
    const s = dot.m.session;
    go({ pick: { kind: 'session', id: s.id }, range: null });
    if (!row.big) openDay(row.date);
    return;
  }
  if (row.date > TODAY) return;
  const last = row.date === TODAY ? store.now().minute : 24 * 60;
  let moved = false;
  press = {
    move(ev) {
      moved = true;
      const to = Math.max(row.hour * 60, Math.min(at(ev), 24 * 60 - QUARTER));
      const [a, b] = [Math.min(from, to), Math.min(last, Math.max(from, to) + QUARTER)];
      if (b <= a) return;
      go({ range: { row: row.id, from: a, to: b }, pick: null }, NOW);
      showTip(
        `${fmt.time(a)}–${fmt.time(b)}<p>${fmt.minutes(b - a)}</p>`,
        ev.clientX + 14,
        ev.clientY + 18,
      );
    },
    up(ev) {
      hideTip();
      const pickRange = ui.range;
      if (moved && pickRange) {
        if (row.date !== ui.date) openDay(row.date);
        forms.session({ x: ev.clientX, y: ev.clientY + 12 }, ui, {
          ...pickRange,
          planId: row.planId,
        });
      } else if (!row.big) openDay(row.date);
      else go({ range: null, pick: null });
    },
  };
}

addEventListener('pointerdown', (e) => {
  if (e.button) return;
  const slot = e.target.closest('[data-slot]')?.dataset.slot;
  if (e.target.closest('[data-split]')) {
    const el = $('.split');
    el.classList.add('on');
    press = { move: (ev) => resize(ev.clientX), up: () => el.classList.remove('on') };
  } else if (slot === 'read' && ui.date === TODAY) dragRead(e);
  else if (slot === 'strip') dragStrip(e);
  else if (slot === 'field') {
    const m = layer.hit(e.clientX, e.clientY)?.m;
    const planId = planAt(e);
    if (planId && ui.date === TODAY && store.timer().planId !== planId) store.select(planId);
    if (m?.date && (!multi || m.kind === 'studied')) openDay(m.date);
  } else if (slot === 'grid') {
    const date = month.dayAt(e);
    if (date) go({ date, month: date.slice(0, 7) });
  }
  if (press) e.target.setPointerCapture?.(e.pointerId);
});
addEventListener('pointerup', (e) => {
  const p = press;
  press = null;
  p?.up?.(e);
});
addEventListener('pointercancel', () => ((press = null), (ui.drag = null), render()));
let wheelTimer = 0;
let turned = 0; // 上次滚轮翻月的时间，滚一下只翻一个月
addEventListener(
  'wheel',
  (e) => {
    if (e.target.closest?.('[data-slot=read]') && ui.date === TODAY && !press) {
      // 滚轮也能调：停手半秒后记下来
      const t = store.timer();
      const after = zones.read.filter((m) => m.char === ':' && m.from > e.clientX).length;
      const sign = ui.show === 'left' && t.left ? -1 : 1;
      ui.drag = Math.max(
        -t.studied,
        (ui.drag ?? 0) - Math.sign(e.deltaY) * [1, 60, 3600][after] * sign,
      );
      render({ time: 90 });
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        const seconds = ui.drag;
        ui.drag = null;
        if (seconds) store.correct(t.planId, seconds);
      }, 500);
    } else if (e.target.closest?.('[data-slot=grid]') && e.timeStamp - turned > 260) {
      turned = e.timeStamp;
      moveMonth(Math.sign(e.deltaY));
    }
  },
  { passive: true },
);

// ---------- 开始 ----------
document.documentElement.style.setProperty('--side', `${side}px`);
addEventListener('resize', () => (layer.resize(), closeFloat(), render(NOW)));
addEventListener('blur', () => document.body.classList.add('blurred'));
addEventListener('focus', () => document.body.classList.remove('blurred'));
store.on((reason) => (reason === 'data' ? render(SOFT) : render({ time: 160 })));
render(NOW);
document.fonts.ready.then(() => render(NOW));
