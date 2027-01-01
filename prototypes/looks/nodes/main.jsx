// 窗口：标题栏、画布、属性栏、计时条，和键盘
import { createRoot } from 'react-dom/client';
import { useEffect } from 'react';
import { addDays, fmt, store, TODAY } from '../store.js';
import { Dock } from './dock.jsx';
import { drag, fit, Graph, stage, zoom } from './graph.jsx';
import { Icon, Menu, Tip, Toast } from './kit.jsx';
import { removeSessions } from './menus.js';
import { Panel, Sheet } from './panel.jsx';
import { ui, useUI } from './ui.js';

const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plans', '计划'],
];

/** 标题栏：三页连成一条线，时间从今天流进月，再流进计划 */
function Title() {
  const { page, date, month } = useUI();
  const nav =
    page === 'today'
      ? [
          ui.shiftDay,
          `${fmt.date(date)} ${fmt.weekday(date)}`,
          date !== TODAY && (() => ui.open(TODAY)),
          '天',
        ]
      : page === 'month'
        ? [
            ui.shiftMonth,
            `${month[0]}年${month[1]}月`,
            month.join() !== '2026,12' && (() => ui.set({ month: [2026, 12], selected: [] })),
            '月',
          ]
        : null;
  return (
    <header className="title">
      <nav>
        {PAGES.map(([id, name], i) => (
          <button
            key={id}
            data-page={id}
            className={page === id ? 'on' : ''}
            onClick={() => ui.go(id)}
            data-tip={`${name}（Ctrl+${i + 1}）`}
          >
            {name}
          </button>
        ))}
      </nav>
      {nav && (
        <div className="date">
          <button
            onClick={() => nav[0](-1)}
            aria-label={`前一${nav[3]}`}
            data-tip={`前一${nav[3]}（Page Up）`}
          >
            <Icon name="left" />
          </button>
          <button
            onClick={() => nav[0](1)}
            aria-label={`后一${nav[3]}`}
            data-tip={`后一${nav[3]}（Page Down）`}
          >
            <Icon name="right" />
          </button>
          <b>{nav[1]}</b>
          {nav[2] && (
            <button className="text" onClick={nav[2]}>
              回到今天
            </button>
          )}
        </div>
      )}
      <div className="tools">
        <span className="unit" data-tip="画面上一根细线是多少时间">
          <svg width="16" height="9">
            <path d="M0 1.5H16M0 4.5H16M0 7.5H16" />
          </svg>
          <span id="unit" />
        </span>
        {page === 'today' && date <= TODAY && (
          <button className="text" onClick={() => ui.set({ form: { type: 'session', date } })}>
            补录
          </button>
        )}
        {page === 'plans' && (
          <button className="text" onClick={() => ui.set({ form: { type: 'plan' } })}>
            新建计划
          </button>
        )}
        <button className="text" onClick={fit} data-tip="显示全部（Home）">
          <Icon name="fit" />
          <span id="zoom">100%</span>
        </button>
        <button onClick={() => ui.toast('设置在原型里没做')} aria-label="设置" data-tip="设置">
          <Icon name="set" />
        </button>
      </div>
      <div className="window">
        <button aria-label="最小化">
          <Icon name="min" />
        </button>
        <button aria-label="最大化">
          <Icon name="max" />
        </button>
        <button aria-label="关闭" className="shut">
          <Icon name="close" />
        </button>
      </div>
    </header>
  );
}

/** 方向键：往那个方向找最近的节点 */
function step(dx, dy) {
  const { nodes } = stage.graph;
  const { selected } = ui.get();
  const from = nodes.find((n) => n.id === selected.at(-1));
  if (!from) {
    const start = nodes.find((n) => n.now) ?? nodes.find((n) => n.kind !== 'session') ?? nodes[0];
    return start && ui.set({ selected: [start.id] });
  }
  const mid = (n) => [n.x + n.w / 2, n.y + n.h / 2];
  const [x, y] = mid(from);
  let best = null;
  for (const n of nodes) {
    if (n === from) continue;
    const [nx, ny] = mid(n);
    const along = (nx - x) * dx + (ny - y) * dy;
    const side = Math.abs((nx - x) * dy) + Math.abs((ny - y) * dx);
    if (along < 8) continue;
    const far = along + side * 2.5;
    if (!best || far < best.far) best = { n, far };
  }
  if (best) ui.set({ selected: [best.n.id] });
}

function keys(e) {
  const state = ui.get();
  if (e.key === 'Escape') {
    ui.set({
      menu: null,
      form: null,
      split: null,
      selected: state.menu || state.form ? state.selected : [],
    });
    return;
  }
  if (e.ctrlKey && '123'.includes(e.key)) {
    e.preventDefault();
    ui.go(PAGES[e.key - 1][0]);
    return;
  }
  const typing = e.target.matches?.('input, select, textarea');
  if (typing || e.ctrlKey || e.altKey || state.menu) return;
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const act = {
    ' ': store.toggle,
    Home: fit,
    '+': () => zoom(1.2),
    '=': () => zoom(1.2),
    '-': () => zoom(1 / 1.2),
    PageUp: () => (state.page === 'month' ? ui.shiftMonth(-1) : ui.shiftDay(-1)),
    PageDown: () => (state.page === 'month' ? ui.shiftMonth(1) : ui.shiftDay(1)),
    Delete: () =>
      removeSessions(
        stage.graph.nodes
          .filter((n) => n.kind === 'session' && state.selected.includes(n.id))
          .map((n) => ({ ...n.s, date: state.date })),
      ),
    Enter: () => {
      const n = stage.graph.nodes.find((it) => it.id === state.selected[0]);
      if (n?.date) ui.open(n.date);
    },
  }[e.key];
  if (arrows[e.key]) step(...arrows[e.key]);
  else if (!act) return;
  // 焦点在按钮上时，空格和回车留给按钮自己
  else if ((e.key === ' ' || e.key === 'Enter') && e.target.matches?.('button:focus-visible'))
    return;
  else act();
  e.preventDefault();
}

function App() {
  const { panel, page } = useUI();
  useEffect(() => {
    const blur = () => document.documentElement.classList.toggle('blurred', !document.hasFocus());
    const away = (e) => {
      if (ui.get().menu && !e.target.closest?.('.menu, .graph, [data-menu]'))
        ui.set({ menu: null });
    };
    const still = (e) => e.target.closest?.('input') || e.preventDefault();
    addEventListener('keydown', keys);
    addEventListener('blur', blur);
    addEventListener('focus', blur);
    addEventListener('pointerdown', away);
    addEventListener('contextmenu', still);
    return () => {
      removeEventListener('keydown', keys);
      removeEventListener('blur', blur);
      removeEventListener('focus', blur);
      removeEventListener('pointerdown', away);
      removeEventListener('contextmenu', still);
    };
  }, []);
  const size = (e) =>
    drag(
      e,
      (dx) => ui.set({ panel: Math.max(212, Math.min(innerWidth / 4, ui.get().panel - dx)) }),
      null,
      'sizing',
    );
  return (
    <div className="app" style={{ '--panel': `min(${panel}px, 25vw)` }}>
      <Title />
      <Graph />
      <aside className="panel">
        <span className="split" onPointerDown={size} onDoubleClick={() => ui.set({ panel: 264 })} />
        <Panel key={page} />
      </aside>
      <Dock />
      <Sheet />
      <Menu />
      <Toast />
      <Tip />
    </div>
  );
}

// 调试和截图用
globalThis.nodesUI = { ui, store, stage, addDays };
createRoot(document.getElementById('root')).render(<App />);
