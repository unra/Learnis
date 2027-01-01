// 像素：每个计划是一颗星球，学一分钟亮一块。这里是窗口：标题栏、页面、键盘、分隔条。
import { useEffect, useReducer, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addDays, fmt, store } from '../store.js';
import './cursor.js';
import { Deck } from './deck.jsx';
import { MonthPage } from './month.jsx';
import { PlansPage } from './plans.jsx';
import { reading, readingText } from './reading.jsx';
import { Side } from './shell.jsx';
import { DaySide } from './side.jsx';
import { MultiSpace, SingleSpace } from './space.jsx';
import { Strip } from './strip.jsx';
import {
  Button,
  Icon,
  MenuHost,
  PopHost,
  Px,
  TipHost,
  say,
  set,
  ui,
  useData,
  useTick,
} from './ui.jsx';

const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plans', '计划'],
];

/** 切页；点「今天」总是回到今天 */
const goto = (page) => set(page === 'today' ? { page, date: store.today } : { page });

/** 不在今天页时，标题栏里的小计时器 */
function MiniTimer() {
  const [, redraw] = useReducer((n) => n + 1, 0);
  useTick(redraw);
  const t = store.timer();
  return (
    <div className="mini">
      <span className="cut">{t.plan.name}</span>
      <Px t={readingText(t).replace('+', '')} m />
      <Button
        icon={t.running ? 'pause' : 'play'}
        kind="flat"
        tip={t.running ? '暂停' : '开始'}
        onClick={store.toggle}
      />
    </div>
  );
}

/** 标题中间：在看哪天、哪个月 */
function Where() {
  if (ui.page === 'plans') return null;
  const today = ui.page === 'today';
  const [year, month] = ui.month.split('-').map(Number);
  const step = (n) => {
    if (today) return set({ date: addDays(ui.date, n) });
    const at = new Date(Date.UTC(year, month - 1 + n, 1));
    set({ month: at.toISOString().slice(0, 7) });
  };
  const away = today ? ui.date !== store.today : ui.month !== store.today.slice(0, 7);
  return (
    <div className="where">
      <Button icon="prev" kind="flat" tip={today ? '前一天' : '上个月'} onClick={() => step(-1)} />
      <span className="where-name">
        {today ? `${fmt.date(ui.date)} ${fmt.weekday(ui.date)}` : `${year}年${month}月`}
      </span>
      <Button icon="next" kind="flat" tip={today ? '后一天' : '下个月'} onClick={() => step(1)} />
      {away && (
        <Button
          kind="flat"
          onClick={() => set(today ? { date: store.today } : { month: store.today.slice(0, 7) })}
        >
          {today ? '回到今天' : '回到这个月'}
        </Button>
      )}
    </div>
  );
}

function TitleBar() {
  const [full, setFull] = useState(false);
  const skip = () => say('原型里没做');
  return (
    <header className="title">
      <nav>
        {PAGES.map(([key, name], i) => (
          <button
            key={key}
            type="button"
            aria-current={ui.page === key ? 'page' : undefined}
            data-tip={`Ctrl+${i + 1}`}
            onClick={() => goto(key)}
          >
            <Icon name={key} />
            {name}
          </button>
        ))}
      </nav>
      <Where />
      {ui.page !== 'today' && <MiniTimer />}
      <div className="caption">
        <button type="button" data-tip="设置" aria-label="设置" onClick={skip}>
          <Icon name="gear" />
        </button>
        <button type="button" data-tip="最小化" aria-label="最小化" onClick={skip}>
          <Icon name="min" />
        </button>
        <button
          type="button"
          data-tip={full ? '还原' : '最大化'}
          aria-label={full ? '还原' : '最大化'}
          onClick={() => setFull(!full)}
        >
          <Icon name={full ? 'restore' : 'max'} />
        </button>
        <button type="button" className="quit" data-tip="关闭" aria-label="关闭" onClick={skip}>
          <Icon name="close" />
        </button>
      </div>
    </header>
  );
}

function Today() {
  return (
    <div className="today">
      <Deck />
      <div className="columns">
        <div className="middle">
          {store.mode === 'multi' ? <MultiSpace /> : <SingleSpace />}
          <Strip />
        </div>
        <Side>
          <DaySide date={ui.date} />
        </Side>
      </div>
    </div>
  );
}

/** 左右键换日子，上下键在待办和记录里移动 */
function onKey(e) {
  const typing = e.target.closest?.('input, select, textarea');
  if (e.ctrlKey && '123'.includes(e.key)) {
    e.preventDefault();
    return goto(PAGES[e.key - 1][0]);
  }
  if (e.key === 'Escape') {
    if (ui.pop || ui.menu) return set({ pop: null, menu: null });
    if (ui.selected) return set({ selected: null });
    if (ui.page === 'today' && ui.date !== store.today) return set({ date: store.today });
    return;
  }
  if (typing || ui.pop || ui.menu || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') {
    if (e.target.closest?.('button')) e.target.blur();
    e.preventDefault();
    return store.toggle();
  }
  const side = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  const row = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (ui.page === 'plans') {
    if (row && store.mode === 'multi') {
      const ids = store.plans().map((p) => p.id);
      set({ plan: ids.at((ids.indexOf(ui.plan) + row + ids.length) % ids.length) });
    }
    return;
  }
  if (ui.page === 'month') {
    const step = side ?? (row && row * 7);
    if (!step) return;
    e.preventDefault();
    const date = addDays(ui.date, step);
    return set({ date, month: date.slice(0, 7) });
  }
  if (side) return set({ date: addDays(ui.date, side) });
  const day = store.day(ui.date);
  const list = [
    ...day.todos.map((t) => ({ kind: 'todo', id: t.id })),
    ...day.sessions.map((s) => ({ kind: 'session', id: s.id, open: s.open })),
  ];
  const at = list.findIndex((it) => it.kind === ui.selected?.kind && it.id === ui.selected.id);
  if (row && list.length) {
    e.preventDefault();
    const next = at < 0 ? (row > 0 ? 0 : list.length - 1) : (at + row + list.length) % list.length;
    return set({ selected: list[next] });
  }
  if (at < 0) return;
  const it = list[at];
  if (e.key === 'Delete') {
    if (it.kind === 'todo') store.removeTodo(it.id);
    else if (!it.open) store.removeSession(it.id);
    else say('先暂停，再删这一段');
  }
  if (e.key === 'Enter' && it.kind === 'todo') {
    store.updateTodo(it.id, { done: !day.todos.find((t) => t.id === it.id).done });
  }
}

function App() {
  useData();
  const t = store.timer();
  const state = !t.running ? 'pause' : reading(t).plus || !t.left ? 'extra' : 'run';
  useEffect(() => {
    addEventListener('keydown', onKey);
    const off = () => document.body.classList.add('away');
    const on = () => document.body.classList.remove('away');
    addEventListener('blur', off);
    addEventListener('focus', on);
    return () => {
      removeEventListener('keydown', onKey);
      removeEventListener('blur', off);
      removeEventListener('focus', on);
    };
  }, []);
  return (
    <div className={`window ${state} ${t.otherRunning ? 'other' : ''}`}>
      <TitleBar />
      {ui.page === 'today' && <Today />}
      {ui.page === 'month' && <MonthPage />}
      {ui.page === 'plans' && <PlansPage />}
      <MenuHost />
      <PopHost />
      <TipHost />
      {ui.note && (
        <div className="note" role="status">
          {ui.note}
        </div>
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
