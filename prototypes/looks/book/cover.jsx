// 封面和书顶。封面的图案由计划决定：一周七栏，学哪几天印哪几栏，横着按阶段切开，学到哪染到哪。
import { useEffect, useRef, useState } from 'react';
import { fmt, store, TODAY } from '../store.js';
import { LOOK, lookVars, pagesOf } from './book.js';
import { hideTip, showTip, useLive, useSize } from './ui.jsx';

/** 封面。plan 只要有名字、目标、学习日、阶段（预估和进度）就画得出来，新建时也用它预览 */
export function Cover({ plan, look = lookVars(plan.id), pages = 0, read = 0 }) {
  const total = plan.stages.reduce((sum, s) => sum + s.estimate, 0) || 1;
  return (
    <span className="cover" style={look}>
      <span className="front">
        <b>{plan.name || '名字'}</b>
        <small>{plan.goal}</small>
        <span className="art">
          {plan.stages.map((s, i) => (
            <span key={s.id ?? i} style={{ flex: `${s.estimate / total} 0 0` }}>
              {Array.from({ length: 7 }, (_, d) => (
                <i
                  key={d}
                  className={plan.weekdays.includes(d) ? 'on' : ''}
                  style={{ '--read': `${Math.min(1, s.progress ?? 0) * 100}%` }}
                />
              ))}
            </span>
          ))}
        </span>
      </span>
      {/* 厚度：多少页就多厚，读过的那一半染了色 */}
      <span className="thick" style={{ width: Math.max(3, Math.round(pages * 0.11)) }}>
        <i style={{ width: `${read * 100}%` }} />
      </span>
    </span>
  );
}

function paint(canvas, pages, w, h, look, most) {
  const dpr = devicePixelRatio;
  Object.assign(canvas, { width: Math.round(w * dpr), height: Math.round(h * dpr) });
  const ctx = canvas.getContext('2d');
  const full = canvas.height;
  const at = (i) => Math.round((i / pages.length) * canvas.width);
  const y = (minutes) => Math.round((minutes / most) * full);
  pages.forEach((p, i) => {
    const x = at(i);
    const width = at(i + 1) - x;
    ctx.fillStyle = '#f5f7f8';
    ctx.fillRect(x, 0, width, full);
    // 目标的位置先铺一层浅色，学过的盖上去
    ctx.fillStyle = '#dde4e7';
    ctx.fillRect(x, full - y(p.target), width, y(p.target));
    const minutes = p.studied / 60;
    ctx.fillStyle = look.cover;
    ctx.fillRect(x, full - y(minutes), width, y(minutes));
    if (minutes > p.target + 4) {
      ctx.fillStyle = look.deep;
      ctx.fillRect(x, full - y(minutes), width, y(minutes - p.target));
    }
    ctx.fillStyle = 'rgb(23 33 47 / 0.2)';
    ctx.fillRect(x + width - 1, 0, 1, full);
  });
}

/** 从书顶看这本书：封皮、每一页、封底，从左到右就是从开始到期限。点哪页翻开哪天 */
export function BookTop({ plan, height, onOpen, marks = [] }) {
  useLive(() => Math.floor(store.now().minute));
  const canvas = useRef(null);
  const [ref, size] = useSize();
  const [over, setOver] = useState(null);
  const pages = pagesOf(plan.id);
  const w = size?.w ?? 0;
  const most = Math.max(...pages.map((p) => Math.max(p.target, p.studied / 60))) * 1.12;
  useEffect(() => {
    if (w) paint(canvas.current, pages, w, height, LOOK[plan.id], most);
  }, [pages, w, height, plan.id, most]);
  const indexOf = (date) => {
    const i = pages.findIndex((p) => p.date >= date);
    return i < 0 ? pages.length : i;
  };
  const x = (i) => `${(i / pages.length) * 100}%`;
  const at = (e) => {
    const r = ref.current.getBoundingClientRect();
    return Math.max(
      0,
      Math.min(pages.length - 1, Math.floor(((e.clientX - r.left) / r.width) * pages.length)),
    );
  };
  const months = pages.reduce((list, p, i) => {
    const m = Number(p.date.slice(5, 7));
    if (m !== list.at(-1)?.m) list.push({ m, i });
    return list;
  }, []);
  return (
    <div className="book-top" style={{ ...lookVars(plan.id), '--h': `${height}px` }}>
      <div className="boards">
        <div
          className="sheets"
          ref={ref}
          onPointerMove={(e) => {
            const i = at(e);
            const p = pages[i];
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
                    第 {i + 1} 页
                    {p.date <= TODAY && p.target > 0 && `，目标 ${fmt.minutes(p.target)}`}
                  </small>
                </>
              ),
            });
          }}
          onPointerLeave={() => {
            setOver(null);
            hideTip();
          }}
          onClick={(e) => {
            hideTip();
            onOpen(pages[at(e)].date);
          }}
        >
          <canvas ref={canvas} style={{ width: '100%', height }} />
          {plan.stages.map((s, i) => {
            const start = i && pages.findIndex((p) => p.stage === i);
            return start > 0 ? (
              <i key={s.id} className="divider" style={{ left: x(start) }} />
            ) : null;
          })}
          {over !== null && (
            <i
              className="lifted"
              style={{ left: x(over), width: `calc(100% / ${pages.length})` }}
            />
          )}
        </div>
      </div>
      <i
        className="top-ribbon"
        style={{ left: `calc(9px + (100% - 18px) * ${(indexOf(TODAY) + 0.5) / pages.length})` }}
      />
      {marks.map((m) => (
        <span
          key={m.text}
          className={`flag ${m.side ?? ''}`}
          style={{ left: `calc(9px + (100% - 18px) * ${indexOf(m.date) / pages.length})` }}
        >
          {m.text}
        </span>
      ))}
      <div className="months">
        {months.map(({ m, i }, n) =>
          n && i / pages.length > 0.96 ? null : (
            <span key={n} style={{ left: x(i) }}>
              {m}月
            </span>
          ),
        )}
      </div>
    </div>
  );
}
