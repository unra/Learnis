// 正在耕今天那一垄的拖拉机和犁，可以抓着往前往后拖
import { useRef } from 'react';
import { store } from '../store.js';
import { preview } from './ui.jsx';

export function Plough({ row, at, cam, running, planId }) {
  const grip = useRef(null);
  const x = Math.max(0, row.done);
  const [p, q] = [at(row.point(x, row.width / 2)), at(row.point(x + 8, row.width / 2))];
  const angle = (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI;
  const k = Math.max(0.62, Math.min(4.4, cam.zoom * (row.width / 13)));
  const down = (e) => {
    if (e.button) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    grip.current = [e.clientX, e.clientY, store.timer().studied];
  };
  const move = (e) => {
    if (!grip.current) return;
    const [x0, y0, studied] = grip.current;
    const a = (angle * Math.PI) / 180;
    const along = ((e.clientX - x0) * Math.cos(a) + (e.clientY - y0) * Math.sin(a)) / cam.zoom;
    preview.set(planId, Math.max(-studied, Math.round(along) * 60));
  };
  const up = () => {
    if (!grip.current) return;
    grip.current = null;
    const { seconds } = preview;
    preview.set(0, 0);
    if (seconds) store.correct(planId, seconds);
  };
  return (
    <g
      className="plough"
      data-running={running || undefined}
      transform={`translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      data-tip="拖动犁来调整今天学了多久"
    >
      <g transform={`rotate(${angle.toFixed(1)}) scale(${k.toFixed(2)})`}>
        {running && <path fill="url(#beam)" d="M11.6 -1.6L30 -7V7L11.6 1.6Z" />}
        <rect x="-3" y="-7" width="18" height="14" fill="transparent" />
        {/* 犁铧 */}
        <path fill="#3a2b27" d="M-1 -5.4h1.3v10.8h-1.3zM.3 -.35h3v.7h-3z" />
        <path
          fill="#b9aea2"
          d="M-1 -5l-1.6 .8l1.6 .7zM-1 -2.6l-1.6 .8l1.6 .7zM-1 -.2l-1.6 .8l1.6 .7zM-1 2.2l-1.6 .8l1.6 .7zM-1 4.4l-1.6 .6l1.6 .5z"
        />
        {/* 后轮、前轮 */}
        <path
          fill="#1d1513"
          d="M3.1 -4.5h4.1v1.7h-4.1zM3.1 2.8h4.1v1.7h-4.1zM9 -2.9h2.5v1h-2.5zM9 1.9h2.5v1h-2.5z"
        />
        <path fill="#4b3a33" d="M3.1 -3.9h4.1v.25h-4.1zM3.1 3.6h4.1v.25h-4.1z" />
        <path
          fill="#a8311f"
          d="M3 -2.1h4.6l.5 .6h3.4q.9 0 .9 .9v1.2q0 .9 -.9 .9h-3.4l-.5 .6h-4.6z"
        />
        <path fill="#d4563c" d="M8.1 -1.1h3.2v.8h-3.2z" />
        <rect x="3.5" y="-1.9" width="3.7" height="3.8" rx=".5" fill="#f3e4cb" />
        <path fill="#fffaf0" d="M3.7 -1.7h3.3v1.1h-3.3z" />
      </g>
    </g>
  );
}
