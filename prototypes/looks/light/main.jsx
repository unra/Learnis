// 光影：整扇窗口是一张被阳光斜照的白桌面，厚度是学过的时间，影子的方向是现在几点。
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { TODAY, addDays, fmt, store } from '../store.js';
import {
  Icon,
  LayerHost,
  TipHost,
  closeLayer,
  desk,
  openPop,
  setText,
  useStore,
  useTick,
} from './ui.jsx';
import { Adjusted, Pending, Records, Side, Todos } from './side.jsx';
import { TodayPage } from './today.jsx';
import { MonthPage } from './month.jsx';
import { PlansPage } from './plans.jsx';
import { createSurface } from './surface.js';
import { lightAt, paintVars } from './sun.js';
import { momentOf } from './plan.js';

const PAGES = [
  ['today', '今天'],
  ['month', '月历'],
  ['plans', '计划'],
];
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** 光跟着时刻走；差得多就很快地转过去，不硬跳 */
function useLight(target) {
  const shown = useRef(null);
  useLayoutEffect(() => {
    let frame;
    const from = shown.current ?? target;
    const began = performance.now();
    const show = (minute) => {
      shown.current = minute;
      desk.light = lightAt(minute);
      paintVars(desk.light);
      desk.setLight(desk.light);
    };
    const step = (t) => {
      const p = Math.min(1, (t - began) / 200);
      show(from + (target - from) * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    if (Math.abs(target - from) < 4 || calm.matches) show(target);
    else frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
}

/** 不在今天页时，计时缩成标题栏上的一颗键 */
function MiniTimer({ open }) {
  const time = useRef(null);
  const t = store.timer();
  useTick(() => {
    const now = store.timer();
    const text =
      now.target && now.left > 0
        ? fmt.clock(now.left)
        : `${now.target ? '+' : ''}${fmt.clock(now.target ? now.extra : now.studied)}`;
    setText(time.current, text);
  });
  return (
    <div className="mini">
      <button
        type="button"
        data-z=""
        className={`key square ${t.running ? 'on' : ''}`}
        aria-label={t.running ? '暂停' : '开始'}
        data-tip={t.running ? '暂停' : '开始'}
        onClick={() => store.toggle()}
      >
        {t.running ? <Icon name="pause" /> : <Icon name="play" />}
      </button>
      <button type="button" className="flat" onClick={open} data-tip="回到计时器">
        <b ref={time} />
        <span>{t.plan.name}</span>
      </button>
    </div>
  );
}

function App() {
  const canvas = useRef(null);
  const root = useRef(null);
  const [page, setPage] = useState('today');
  const [date, setDate] = useState(TODAY);
  const [month, setMonth] = useState([2026, 12]);
  const [planId, setPlanId] = useState(1);
  const [width, setWidth] = useState(innerWidth < 1100 ? 250 : 288);
  const [away, setAway] = useState(false);
  useStore();

  useLayoutEffect(() => {
    const surface = createSurface(canvas.current, root.current);
    desk.draw = surface.draw;
    desk.setLight = surface.setLight;
  }, []);
  useLight(Math.floor(page === 'plans' ? store.now().minute : momentOf(date)));

  const go = useCallback((next) => {
    closeLayer();
    setPage(next);
  }, []);
  const goDay = useCallback(
    (d) => {
      setDate(d);
      go('today');
    },
    [go],
  );
  const openPlan = useCallback(
    (id) => {
      setPlanId(id);
      go('plans');
    },
    [go],
  );
  const turn = useCallback(
    (by) =>
      setMonth(([y, m]) => {
        const n = y * 12 + m - 1 + by;
        return [Math.floor(n / 12), (n % 12) + 1];
      }),
    [],
  );

  useEffect(() => {
    const keys = (e) => {
      if (e.ctrlKey && '123'.includes(e.key)) {
        e.preventDefault();
        go(PAGES[e.key - 1][0]);
      }
      const busy = e.target.closest?.(
        'input, textarea, select, button, [role=dialog], [role=menu]',
      );
      if (e.code === 'Space' && !busy) {
        e.preventDefault();
        store.toggle();
      }
    };
    const blur = () => setAway(true);
    const focus = () => setAway(false);
    const noMenu = (e) => e.preventDefault();
    // 鼠标点按钮不抢焦点，空格始终是开始 / 暂停
    const press = (e) => {
      if (!e.target.closest?.('button')) return;
      e.preventDefault();
      if (document.activeElement?.matches('input, select')) document.activeElement.blur();
    };
    addEventListener('mousedown', press);
    addEventListener('keydown', keys);
    addEventListener('blur', blur);
    addEventListener('focus', focus);
    addEventListener('contextmenu', noMenu);
    return () => {
      removeEventListener('keydown', keys);
      removeEventListener('blur', blur);
      removeEventListener('focus', focus);
      removeEventListener('contextmenu', noMenu);
      removeEventListener('mousedown', press);
    };
  }, [go]);

  const say = (text) => (e) => openPop(e, () => <p className="say">{text}</p>);
  const stepper = (label, back, next, reset) => (
    <div className="stepper">
      <button type="button" className="icon" aria-label="往前" onClick={back}>
        <Icon name="back" />
      </button>
      <button type="button" className="icon" aria-label="往后" onClick={next}>
        <Icon name="next" />
      </button>
      <b>{label}</b>
      {reset && (
        <button type="button" className="flat" onClick={reset}>
          回到今天
        </button>
      )}
    </div>
  );

  return (
    <>
      <canvas ref={canvas} aria-hidden="true" />
      <div ref={root} className={`window ${away ? 'away' : ''}`}>
        <header className="bar" data-z="">
          <nav className="switch" aria-label="页面">
            {PAGES.map(([id, name], i) => (
              <button
                key={id}
                type="button"
                data-z=""
                className="key"
                aria-pressed={page === id}
                aria-current={page === id ? 'page' : undefined}
                data-tip={`Ctrl+${i + 1}`}
                onClick={() => {
                  if (id === 'today' && page === 'today') setDate(TODAY);
                  go(id);
                }}
              >
                {name}
              </button>
            ))}
          </nav>
          {page === 'today' &&
            stepper(
              `${fmt.date(date)} ${fmt.weekday(date)}`,
              () => setDate(addDays(date, -1)),
              () => setDate(addDays(date, 1)),
              date !== TODAY && (() => setDate(TODAY)),
            )}
          {page === 'month' &&
            stepper(
              `${month[0]}年${month[1]}月`,
              () => turn(-1),
              () => turn(1),
              (month[0] !== 2026 || month[1] !== 12) &&
                (() => {
                  setMonth([2026, 12]);
                  setDate(TODAY);
                }),
            )}
          <i className="drag" />
          {(page !== 'today' || date !== TODAY) && (
            <MiniTimer
              open={() => {
                setDate(TODAY);
                go('today');
              }}
            />
          )}
          <button
            type="button"
            className="sys"
            aria-label="设置"
            data-tip="设置"
            onClick={say('原型里没做设置')}
          >
            <Icon name="settings" />
          </button>
          <button
            type="button"
            className="sys"
            aria-label="最小化"
            onClick={say('原型里没有接窗口')}
          >
            <Icon name="minus" />
          </button>
          <button
            type="button"
            className="sys"
            aria-label="最大化"
            onClick={say('原型里没有接窗口')}
          >
            <Icon name="square" />
          </button>
          <button
            type="button"
            className="sys close"
            aria-label="关闭"
            onClick={say('原型里没有接窗口')}
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="body">
          {page === 'today' && (
            <>
              <TodayPage {...{ date, goDay, openPlan }} />
              <Side width={width} setWidth={setWidth} label="这一天">
                <Pending />
                <Todos date={date} />
                <Records date={date} />
                <Adjusted date={date} />
              </Side>
            </>
          )}
          {page === 'month' && (
            <MonthPage {...{ month, turn, date, setDate, goDay, width, setWidth }} />
          )}
          {page === 'plans' && <PlansPage {...{ planId, setPlanId, goDay, width, setWidth }} />}
        </div>
      </div>
      <LayerHost />
      <TipHost />
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
