// 要处理的事：没学够还没安排的，和这一天的待办
import { useEffect, useRef, useState } from 'react';
import { TODAY, fmt, store } from '../store.js';
import { tip } from './parts.jsx';
import { say, set, single, ui, useUI } from './ui.js';

export function Todos() {
  useUI();
  const day = store.day(ui.date);
  const pending = store.pending();
  const left = day.todos.filter((t) => !t.done).length;
  return (
    <section className="pane todos" aria-label="待办">
      <header>
        <h2>待办</h2>
        <span>{ui.date === TODAY ? (left ? `还有 ${left} 件` : '') : fmt.dayName(ui.date)}</span>
      </header>
      <div className="scroll">
        {pending.map((p) => (
          <Pending key={p.id} p={p} />
        ))}
        <ul>
          {day.todos.map((t) => (
            <Todo key={t.id} t={t} />
          ))}
        </ul>
        {!day.todos.length && <p className="none">这一天没有待办</p>}
      </div>
      <Add date={ui.date} />
    </section>
  );
}

function Pending({ p }) {
  const arrange = (how, name) => {
    store.arrange(p.id, how);
    const made = store.day(p.date).adjustments.at(-1);
    say(`${name}了 ${fmt.minutes(p.minutes)}`, () => store.undoAdjustment(made.id));
  };
  return (
    <div className="pending">
      <p>
        <b>{fmt.dayName(p.date)}没学够</b>
        <span>
          差 {fmt.minutes(p.minutes)}
          {!single && `，${p.planName}`}
        </span>
      </p>
      <button
        className="button small"
        onClick={() => arrange('spread', '均分')}
        {...tip('分到后面 5 个学习日')}
        aria-label={null}
      >
        均分
      </button>
      <button
        className="button small"
        onClick={() => arrange('nextDay', '顺延')}
        {...tip('加到下一个学习日')}
        aria-label={null}
      >
        顺延
      </button>
    </div>
  );
}

function Todo({ t }) {
  const [editing, setEditing] = useState(false);
  const picked = ui.sel.type === 'todo' && ui.sel.id === t.id;
  const row = useRef(null);
  useEffect(() => {
    if (picked && ui.sel.edit) {
      ui.sel.edit = false;
      setEditing(true);
    }
  });
  const items = [
    { label: '改名', key: 'F2', run: () => setEditing(true) },
    {
      label: t.done ? '标为没做完' : '标为做完',
      run: () => store.updateTodo(t.id, { done: !t.done }),
    },
    null,
    { label: '删除', key: 'Delete', run: () => store.removeTodo(t.id) },
  ];
  return (
    <li
      ref={row}
      className={`${t.done ? 'done' : ''} ${picked ? 'picked' : ''}`}
      onPointerDown={() => !picked && set({ sel: { type: 'todo', id: t.id } })}
      onDoubleClick={() => setEditing(true)}
      onContextMenu={(e) => {
        e.preventDefault();
        set({ menu: { x: e.clientX, y: e.clientY, items } });
      }}
    >
      <input
        type="checkbox"
        checked={t.done}
        aria-label={t.title}
        onChange={() => store.updateTodo(t.id, { done: !t.done })}
        onDoubleClick={(e) => e.stopPropagation()}
      />
      {editing ? (
        <input
          className="typing"
          defaultValue={t.title}
          autoFocus
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = t.title;
              e.currentTarget.blur();
            }
          }}
          onBlur={(e) => {
            const title = e.currentTarget.value.trim();
            if (title && title !== t.title) store.updateTodo(t.id, { title });
            setEditing(false);
          }}
        />
      ) : (
        <span className="title">{t.title}</span>
      )}
      {!single && t.plan && !editing && <small>{t.plan.name}</small>}
    </li>
  );
}

function Add({ date }) {
  const [title, setTitle] = useState('');
  const [planId, setPlanId] = useState(null);
  return (
    <form
      className="add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        store.addTodo(date, title.trim(), single ? store.plans()[0].id : planId);
        setTitle('');
      }}
    >
      <input
        id="add-todo"
        value={title}
        placeholder="添加待办"
        aria-label="添加待办"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      {!single && (
        <select
          aria-label="属于哪个计划"
          value={planId ?? ''}
          onChange={(e) => setPlanId(Number(e.target.value) || null)}
        >
          <option value="">不属于计划</option>
          {store.plans().map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      )}
    </form>
  );
}
