// 就地弹出的小表单：补录、延长、新建和编辑计划
import { useEffect, useRef, useState } from 'react';
import { addDays, fmt, store, TODAY } from '../store.js';
import { Icon } from './kit.jsx';
import { single, ui, useUI } from './ui.js';

const toMinute = (text) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};

/** 系统的时间控件跟着语言变成 12 小时制，这里直接写 24 小时制 */
const CLOCK = {
  required: true,
  pattern: '([01]?\\d|2[0-3]):[0-5]\\d',
  title: '写成 15:30 这样',
};

export function Sheet() {
  const { form } = useUI();
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.querySelector('input, select')?.focus();
  }, [form]);
  if (!form) return null;
  const Body = { session: SessionForm, extend: ExtendForm, plan: PlanForm }[form.type];
  return (
    <div className="sheet" ref={ref} role="dialog">
      <Body key={form.type} {...form} close={() => ui.set({ form: null })} />
    </div>
  );
}

function Frame({ title, ok, error, onOk, close, children }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onOk(new FormData(e.currentTarget));
      }}
    >
      <h2>
        {title}
        <button type="button" onClick={close} aria-label="关闭">
          <Icon name="close" />
        </button>
      </h2>
      {children}
      <p className="acts">
        {error && <em role="alert">{error}</em>}
        <button type="button" onClick={close}>
          取消
        </button>
        <button className="main">{ok}</button>
      </p>
    </form>
  );
}

const Field = ({ label, children }) => (
  <label>
    <span>{label}</span>
    {children}
  </label>
);

function SessionForm({ date, planId, close }) {
  const [error, setError] = useState('');
  const now = date === TODAY ? store.now().minute : 21 * 60;
  const save = (data) => {
    const [from, to] = [toMinute(data.get('from')), toMinute(data.get('to'))];
    if (!(to > from)) return setError('结束要晚于开始');
    if (date === TODAY && to > store.now().minute) return setError('还没到这个时间');
    const clash = store.day(date).sessions.find((s) => s.from < to && s.to > from);
    if (clash) return setError(`和 ${fmt.time(clash.from)} 那段重叠了`);
    store.addSession(date, Number(data.get('plan') ?? 1), from, to, data.get('note'));
    return close();
  };
  return (
    <Frame title={`补录 ${fmt.dayName(date)}`} ok="补录" error={error} onOk={save} close={close}>
      {!single && (
        <Field label="计划">
          <select name="plan" defaultValue={planId ?? store.timer().planId}>
            {store.plans().map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="开始">
        <input name="from" {...CLOCK} defaultValue={fmt.time(Math.max(0, now - 210))} />
      </Field>
      <Field label="结束">
        <input name="to" {...CLOCK} defaultValue={fmt.time(Math.max(1, now - 180))} />
      </Field>
      <Field label="备注">
        <input name="note" />
      </Field>
    </Frame>
  );
}

function ExtendForm({ planId, close }) {
  const { current, staged, name } = store.plan(planId);
  const save = (data) => {
    store.extendStage(planId, Number(data.get('hours')) * 60, data.get('due'));
    ui.toast(`${staged ? current.name : name}加了 ${data.get('hours')} 小时`);
    close();
  };
  return (
    <Frame title={`延长 ${staged ? current.name : name}`} ok="延长" onOk={save} close={close}>
      <Field label="再加几小时">
        <input type="number" name="hours" min="1" max="500" defaultValue="20" />
      </Field>
      <Field label="期限改到">
        <input
          type="date"
          name="due"
          min={TODAY}
          defaultValue={addDays(current.due ?? TODAY, 14)}
        />
      </Field>
    </Frame>
  );
}

function PlanForm({ planId, close }) {
  const plan = planId && store.plan(planId);
  const save = () => {
    ui.toast('原型里不保存计划');
    close();
  };
  return (
    <Frame
      title={plan ? '编辑计划' : '新建计划'}
      ok={plan ? '保存' : '新建'}
      onOk={save}
      close={close}
    >
      <Field label="名称">
        <input name="name" defaultValue={plan?.name} />
      </Field>
      <Field label="想做到">
        <input name="goal" defaultValue={plan?.goal} />
      </Field>
      <Field label="总共几小时">
        <input type="number" name="hours" min="1" defaultValue={plan ? plan.estimate / 60 : 100} />
      </Field>
      <Field label="期限">
        <input type="date" name="due" defaultValue={plan?.due ?? '2027-06-30'} />
      </Field>
      <fieldset>
        <legend>学习日</legend>
        {[...'一二三四五六日'].map((d, i) => (
          <label key={d}>
            <input type="checkbox" defaultChecked={plan ? plan.weekdays.includes(i) : i < 5} />
            <span>{d}</span>
          </label>
        ))}
      </fieldset>
    </Frame>
  );
}
