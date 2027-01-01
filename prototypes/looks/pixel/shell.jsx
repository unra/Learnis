// 右侧栏的外框。
import { useState } from 'react';
import { set, ui } from './ui.jsx';

/** 右侧栏，左边那条线能拖宽窄 */
export function Side({ children }) {
  const [drag, setDrag] = useState(false);
  const width = Math.min(ui.side, Math.max(248, innerWidth * 0.34));
  return (
    <aside className="side" style={{ width: Math.round(width / 8) * 8 }}>
      <div
        className={`split ${drag ? 'on' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(true);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          const next = Math.round((innerWidth - e.clientX) / 8) * 8;
          set({ side: Math.max(248, Math.min(440, next)) });
        }}
        onPointerUp={() => setDrag(false)}
        onDoubleClick={() => set({ side: 296 })}
      />
      <div className="scroll">{children}</div>
    </aside>
  );
}
