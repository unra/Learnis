// 摊开的书：左书口 + 左页 + 右页 + 右书口。从左到右就是整个计划的时间，中间两页是翻开的地方。
// 书口上一线是一页（一天），从上往下染色，染多高是那天学了目标的几成；没到的日子是白纸。
import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, fmt, store, TODAY } from '../store.js';
import { cn, LOOK, lookVars, pagesOf, placeOf, stageStart } from './book.js';
import { hideTip, showTip, useData, useLive, useSize } from './ui.jsx';

const BOARD = 6; // 封皮露出来的宽度
const SPACE = { x: 18, top: 28, bottom: 26 }; // 书和桌边的距离

/** 窗口多大、最厚的书多少页，决定页面多宽、一页纸画多厚。几本书用同一个厚度，才能互相比 */
function measure({ w, h }) {
  const thickest = Math.max(...store.plans().map((p) => pagesOf(p.id).length));
  const pageH = h - SPACE.top - SPACE.bottom - BOARD * 2;
  const room = w - SPACE.x * 2 - BOARD * 2;
  const widthAt = (k) => Math.floor((room - thickest * k) / 2);
  const wanted = Math.max(396, pageH * 0.55);
  const k =
    [4, 3, 2, 1, 0.5].find((it) => widthAt(it) >= wanted) ?? (widthAt(0.5) > 336 ? 0.5 : 0.25);
  return { k, pageH, pageW: Math.min(widthAt(k), Math.round(pageH * 0.95)) };
}

/** 画一整叠书口；翻页时只移动它，不重画 */
function paint(canvas, pages, k, height, look, stageAt) {
  const dpr = Math.round(devicePixelRatio * 100) / 100;
  const step = k * dpr; // 一页占几个设备像素，可能不到一个
  const w = Math.round(Math.round(pages.length * k) * dpr);
  const h = Math.round(height * dpr);
  Object.assign(canvas, { width: w, height: h });
  const ctx = canvas.getContext('2d');
  for (let x = 0; x < w; x++) {
    const from = Math.floor(x / step);
    const some = pages.slice(from, Math.max(from + 1, Math.ceil((x + 1) / step)));
    const ratio = some.reduce((sum, p) => sum + p.ratio, 0) / some.length;
    ctx.fillStyle = '#f3f6f6';
    ctx.fillRect(x, 0, 1, h);
    ctx.fillStyle = ratio > 1.04 ? look.deep : look.cover;
    ctx.fillRect(x, 0, 1, Math.round(Math.min(1, ratio) * h));
    // 纸和纸之间的缝
    const seam = step >= 2 ? Math.floor((x + 1) / step) > from : x % 3 === 2;
    if (seam) {
      ctx.fillStyle = 'rgb(23 33 47 / 0.13)';
      ctx.fillRect(x, 0, 1, h);
    }
  }
  ctx.fillStyle = '#17212f';
  for (const at of stageAt) ctx.fillRect(Math.round(at * step), 0, Math.max(1, Math.round(dpr)), h);
}

function Edges({ side, planId, pages, k, height, count, width, stageAt, go }) {
  const canvas = useRef(null);
  const box = useRef(null);
  const [over, setOver] = useState(null); // 鼠标指着第几页
  const total = pages.length;
  useEffect(
    () => paint(canvas.current, pages, k, height, LOOK[planId], stageAt),
    [pages, k, height, planId, stageAt],
  );
  const first = side === 'left' ? 0 : total - count;
  const at = (e) => {
    const x = e.clientX - box.current.getBoundingClientRect().left;
    return first + Math.max(0, Math.min(count - 1, Math.floor(x / k)));
  };
  const probe = (e) => {
    const i = at(e);
    const p = pages[i];
    if (!p) return;
    setOver(i);
    showTip({
      x: e.clientX,
      y: e.clientY,
      content: (
        <>
          <b>
            {fmt.date(p.date)} {fmt.weekdayShort(p.date)}
          </b>
          {'　'}
          {p.date > TODAY
            ? fmt.minutes(p.target)
            : p.studied >= 60
              ? fmt.seconds(p.studied)
              : '没学'}
          <small>
            第 {i + 1} 页{pageStage(planId, p) && `，${pageStage(planId, p)}`}
          </small>
        </>
      ),
    });
  };
  return (
    <div
      ref={box}
      className={`edges ${side}`}
      style={{ width, height }}
      onPointerMove={probe}
      onPointerLeave={() => {
        setOver(null);
        hideTip();
      }}
      onClick={(e) => {
        hideTip();
        setOver(null);
        go(pages[at(e)].date);
      }}
    >
      <div className="clip">
        <canvas ref={canvas} style={{ width: Math.round(total * k), height }} />
      </div>
      {over !== null && over >= first && over < first + count && (
        <i className="lifted" style={{ left: (over - first) * k - 1, width: Math.max(2, k) + 1 }} />
      )}
    </div>
  );
}
function pageStage(planId, page) {
  const plan = store.plan(planId);
  return plan.staged ? plan.stages[page.stage]?.name : '';
}

/** 阶段的侧标：从书顶露出来，点一下翻到那个阶段的第一页 */
function StageTabs({ plan, xOf, go, date }) {
  if (!plan.staged) return null;
  const now = pagesOf(plan.id).findLast((p) => p.date <= date)?.stage;
  return plan.stages.map((s, i) => {
    const start = stageStart(plan, i);
    return (
      start && (
        <button
          key={s.id}
          className="stage-tab"
          aria-current={now === i || undefined}
          style={{ left: xOf(start) }}
          data-tip={`${s.name}　${s.start ? `${fmt.date(s.start)}开始` : '还没开始'}`}
          onClick={() => go(start)}
        >
          {cn(i + 1)}
        </button>
      )
    );
  });
}

export function Spread({ planId, date, go, verso, recto }) {
  useData();
  const minute = useLive(() => Math.floor(store.now().minute));
  const [ref, size] = useSize();
  const plan = store.plan(planId);
  const pages = pagesOf(planId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => size && measure(size), [size, minute]);
  const stageAt = useMemo(
    () =>
      plan.stages
        .map((_, i) => i && stageStart(plan, i))
        .filter(Boolean)
        .map((start) => pages.findIndex((p) => p.date >= start)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pages],
  );
  if (!geo) return <div className="desk" ref={ref} />;

  const { k, pageH, pageW } = geo;
  const here = placeOf(planId, date);
  const leftCount = here.index;
  const rightCount = pages.length - here.index - (here.own ? 1 : 0);
  // 都取整像素，书口的线才锐利
  const leftW = Math.round(leftCount * k);
  const rightW = Math.round(pages.length * k) - Math.round((pages.length - rightCount) * k);
  const width = BOARD * 2 + leftW + rightW + pageW * 2;
  /** 某天那一页在书上的横坐标（从封皮左边算） */
  const xOf = (day) => {
    const { index } = placeOf(planId, day);
    if (index < here.index) return BOARD + Math.round(index * k);
    const right = BOARD + leftW + pageW * 2;
    return index === here.index ? right - pageW : right + Math.round((index - here.index - 1) * k);
  };
  const opened = date === TODAY;
  const edge = { planId, pages, k, height: pageH, stageAt, go };
  return (
    <div className="desk" ref={ref}>
      <div
        className="book"
        style={{
          ...lookVars(planId),
          '--page-w': `${pageW}px`,
          '--page-h': `${pageH}px`,
          marginLeft: Math.floor((size.w - width) / 2),
        }}
      >
        <StageTabs plan={plan} xOf={xOf} go={go} date={date} />
        <button
          className={`ribbon ${opened ? 'opened' : ''}`}
          style={{ left: opened ? xOf(TODAY) + (pageW < 385 ? 6 : 11) : xOf(TODAY) - 3 }}
          data-tip={opened ? '今天' : '回到今天'}
          aria-label="回到今天"
          onClick={() => go(TODAY)}
        />
        <Edges side="left" count={leftCount} width={leftW} {...edge} />
        <div className="spread">
          <article className="page verso">{verso({ w: pageW, h: pageH })}</article>
          <article className="page recto">{recto({ w: pageW, h: pageH })}</article>
        </div>
        <Edges side="right" count={rightCount} width={rightW} {...edge} />
      </div>
    </div>
  );
}
export const nextDay = (date) => addDays(date, 1);

// ---------- 翻页：内容已经换好，用换之前拍下的两页盖住，再翻过去 ----------
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let cleanup = null;
export const turnPage = {
  shoot() {
    cleanup?.();
    const [left, right] = document.querySelectorAll('.spread > .page');
    return left && { left: left.cloneNode(true), right: right.cloneNode(true) };
  },
  play(before, forward) {
    const spread = document.querySelector('.spread');
    if (!before || !spread || still()) return;
    const [left, right] = spread.querySelectorAll(':scope > .page');
    const cover = forward ? before.left : before.right; // 没翻完之前还看得到的旧页
    const front = forward ? before.right : before.left;
    const back = (forward ? left : right).cloneNode(true);
    const layer = document.createElement('div');
    layer.className = `turning ${forward ? 'forward' : 'backward'}`;
    layer.inert = true;
    const leaf = document.createElement('div');
    leaf.className = 'leaf';
    front.classList.add('face');
    back.classList.add('face', 'reverse');
    leaf.append(front, back);
    layer.append(cover, leaf);
    spread.append(layer);
    const turn = leaf.animate(
      [{ transform: 'rotateY(0)' }, { transform: `rotateY(${forward ? -180 : 180}deg)` }],
      { duration: 220, easing: 'cubic-bezier(.45,.05,.35,1)' },
    );
    cleanup = () => {
      cleanup = null;
      layer.remove();
    };
    turn.onfinish = cleanup;
  },
  /** 换了一本书：从左边那摞的方向滑进来 */
  enter() {
    requestAnimationFrame(() => {
      if (still()) return;
      document.querySelector('.book')?.animate(
        [
          { transform: 'translateX(-36px)', opacity: 0.35 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 180, easing: 'cubic-bezier(.2,.7,.2,1)' },
      );
    });
  },
};
