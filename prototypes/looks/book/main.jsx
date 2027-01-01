// 窗口外壳：标题栏（切页、翻日子、正在计时）、三个页面、状态栏、快捷键
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { ChevronLeft, ChevronRight, Settings } from 'lucide-react';
import { addDays, fmt, store, TODAY } from '../store.js';
import { lookVars } from './book.js';
import { MonthPage } from './month.jsx';
import { PlansPage } from './plans.jsx';
import { turnPage } from './spread.jsx';
import { TodayPage } from './today.jsx';
import { closeLayers, Layer, layerOpen, toast, useData, useLive } from './ui.jsx';

const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plans', '计划'],
];
const monthOf = (date) => date.slice(0, 7);

function WindowButtons() {
  const say = () => toast('原型里没做');
  return (
    <div className="winbtns">
      <button aria-label="最小化" onClick={say}>
        <svg viewBox="0 0 10 10">
          <path d="M0 5.5h10" />
        </svg>
      </button>
      <button aria-label="最大化" onClick={say}>
        <svg viewBox="0 0 10 10">
          <path d="M.5 .5h9v9h-9z" />
        </svg>
      </button>
      <button aria-label="关闭" className="close" onClick={say}>
        <svg viewBox="0 0 10 10">
          <path d="M0 0l10 10M10 0L0 10" />
        </svg>
      </button>
    </div>
  );
}

/** 看别的页、别的日子时，标题栏里留着正在走的计时 */
function RunningBar({ onOpen }) {
  const text = useLive(() => {
    const t = store.timer();
    const running = t.running ? t.plan : t.otherRunning;
    if (!running) return '';
    const e = store.day(TODAY).entries.find((it) => it.planId === running.id);
    return `${running.id}|${running.name}|${e.left > 0 ? `剩余 ${fmt.clock(e.left)}` : `额外学习 ${fmt.clock(e.extra || e.studied)}`}`;
  });
  if (!text) return null;
  const [id, name, reading] = text.split('|');
  return (
    <button className="running" style={lookVars(id)} onClick={() => onOpen(Number(id))}>
      <i />
      {store.mode === 'multi' && <span>{name}</span>}
      <b>{reading}</b>
    </button>
  );
}

function App() {
  useData();
  const [page, setPage] = useState('today');
  const [date, setDate] = useState(TODAY);
  const [month, setMonth] = useState(monthOf(TODAY));
  const [picked, setPicked] = useState(TODAY); // 月历里选中的那天
  const planId = store.timer().planId;
  const busy = useRef(false);

  /** 翻到某一天：先把现在的两页拍下来，换好内容，再让那一叠纸翻过去 */
  const go = useCallback(
    (next) => {
      const plan = store.plan(store.timer().planId);
      const to = next < plan.start ? plan.start : next > plan.due ? plan.due : next;
      if (to === date) return;
      const before = turnPage.shoot();
      flushSync(() => setDate(to));
      turnPage.play(before, to > date);
    },
    [date],
  );
  /** 换一本书 */
  const open = useCallback(
    (id) => {
      if (id === store.timer().planId) return;
      const plan = store.plan(id);
      if (date < plan.start || date > plan.due) setDate(TODAY);
      store.select(id);
      turnPage.enter();
    },
    [date],
  );
  const show = useCallback((name) => {
    closeLayers();
    setPage(name);
  }, []);
  const openDay = useCallback((to, id) => {
    if (id) store.select(id);
    setDate(to);
    setPage('today');
  }, []);
  const stepMonth = useCallback((by) => {
    setMonth((m) => {
      const [y, n] = m.split('-').map(Number);
      const at = y * 12 + n - 1 + by;
      const next = `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
      setPicked(next === monthOf(TODAY) ? TODAY : `${next}-01`);
      return next;
    });
  }, []);
  const pick = useCallback((to) => {
    setPicked(to);
    setMonth(monthOf(to));
  }, []);

  useEffect(() => {
    const blur = () => document.documentElement.classList.add('blurred');
    const focus = () => document.documentElement.classList.remove('blurred');
    addEventListener('blur', blur);
    addEventListener('focus', focus);
    return () => {
      removeEventListener('blur', blur);
      removeEventListener('focus', focus);
    };
  }, []);

  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') return closeLayers();
      if (layerOpen()) return;
      const typing = e.target.closest?.('input, textarea, select');
      if (e.ctrlKey && '123'.includes(e.key)) {
        e.preventDefault();
        return show(PAGES[e.key - 1][0]);
      }
      if (typing || e.ctrlKey || e.altKey) return;
      if (e.key === ' ') {
        e.preventDefault();
        if (e.repeat || busy.current) return;
        return store.toggle();
      }
      const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -1, PageDown: 1 }[e.key];
      const row = { ArrowUp: -1, ArrowDown: 1 }[e.key];
      if (page === 'today') {
        if (step) go(addDays(date, step));
        else if (e.key === 'Home') go(TODAY);
        else if (row && store.mode === 'multi') {
          e.preventDefault();
          const ids = store.plans().map((p) => p.id);
          open(ids[(ids.indexOf(planId) + row + ids.length) % ids.length]);
        }
      } else if (page === 'month') {
        if (e.key.startsWith('Page')) stepMonth(step);
        else if (step || row) {
          e.preventDefault();
          pick(addDays(picked, step ?? row * 7));
        } else if (e.key === 'Enter') openDay(picked);
      }
    };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  });

  const away = page === 'today' ? date !== TODAY : page === 'month' && month !== monthOf(TODAY);
  const arrows = useMemo(
    () =>
      page === 'today'
        ? { back: '回到今天', home: () => go(TODAY), step: (n) => go(addDays(date, n)), unit: '天' }
        : page === 'month'
          ? { back: '回到本月', home: () => pick(TODAY), step: stepMonth, unit: '月' }
          : null,
    [page, date, go, pick, stepMonth],
  );
  const [y, m] = month.split('-').map(Number);

  return (
    <div className="window" style={lookVars(planId)}>
      <header className="titlebar">
        <nav>
          {PAGES.map(([name, label], i) => (
            <button
              key={name}
              data-page={name}
              data-tip={`${label}　Ctrl+${i + 1}`}
              aria-current={page === name ? 'page' : undefined}
              onClick={() => show(name)}
            >
              {label}
            </button>
          ))}
        </nav>
        {page === 'month' && <h1 className="bar-title">{`${y}年${m}月`}</h1>}
        <span className="grow" />
        {(page !== 'today' || date !== TODAY) && <RunningBar onOpen={(id) => openDay(TODAY, id)} />}
        {arrows && (
          <div className="arrows">
            {away && (
              <button className="back" onClick={arrows.home}>
                {arrows.back}
              </button>
            )}
            <button aria-label={`前一${arrows.unit}`} onClick={() => arrows.step(-1)}>
              <ChevronLeft size={16} />
            </button>
            <button aria-label={`后一${arrows.unit}`} onClick={() => arrows.step(1)}>
              <ChevronRight size={16} />
            </button>
          </div>
        )}
        <button
          className="gear"
          data-tip="设置"
          aria-label="设置"
          onClick={() => toast('原型里没做')}
        >
          <Settings size={15} strokeWidth={1.75} />
        </button>
        <WindowButtons />
      </header>
      <main>
        {page === 'today' && <TodayPage date={date} planId={planId} go={go} open={open} />}
        {page === 'month' && (
          <MonthPage year={y} month={m} picked={picked} pick={pick} openDay={openDay} />
        )}
        {page === 'plans' && <PlansPage planId={planId} openDay={openDay} />}
      </main>
      <Layer />
    </div>
  );
}

const root = (window.__book ??= createRoot(document.getElementById('root')));
root.render(<App />);
