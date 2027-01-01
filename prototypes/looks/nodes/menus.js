// 右键菜单的内容
import { store, TODAY } from '../store.js';
import { fit } from './graph.jsx';
import { arrange, ui } from './ui.js';

const edit = (planId) => ({
  text: '编辑计划…',
  run: () => ui.set({ form: { type: 'plan', planId } }),
});
const add = (date, planId) => ({
  text: '补录…',
  off: date > TODAY,
  run: () => ui.set({ form: { type: 'session', date, planId } }),
});

export function removeSessions(list) {
  const done = list.filter((s) => !s.open);
  for (const s of done) store.removeSession(s.id);
  ui.set({ selected: [] });
  if (done.length)
    ui.toast(done.length > 1 ? `删了 ${done.length} 段学习记录` : '删了 1 段学习记录', () => {
      for (const s of done) store.addSession(s.date, s.planId, s.from, s.to, s.note);
    });
}

export const canvasMenu = () => {
  const { page, date } = ui.get();
  return [
    ...(page === 'today' ? [add(date)] : []),
    ...(page === 'plans'
      ? [{ text: '新建计划…', run: () => ui.set({ form: { type: 'plan' } }) }]
      : []),
    { text: '显示全部', hint: 'Home', run: fit },
  ];
};

export function nodeMenu(n) {
  const { date } = ui.get();
  switch (n.kind) {
    case 'session':
      return [
        n.s.open
          ? { text: '暂停', hint: '空格', run: () => store.pause() }
          : {
              text: '接着学这个',
              off: date !== TODAY,
              run: () => store.start(n.s.planId),
            },
        null,
        {
          text: '删除这段记录',
          hint: 'Delete',
          off: n.s.open,
          run: () => removeSessions([{ ...n.s, date }]),
        },
      ];
    case 'plan':
    case 'day': {
      const t = store.timer();
      const live = t.running && t.planId === n.e.planId;
      return [
        {
          text: live ? '暂停' : '开始',
          hint: live ? '空格' : '',
          off: date !== TODAY,
          run: () => (live ? store.pause() : store.start(n.e.planId)),
        },
        add(date, n.e.planId),
        null,
        edit(n.e.planId),
      ];
    }
    case 'loose':
      return n.item
        ? [
            { text: '均分到后面 5 天', run: () => arrange(n.item, 'spread') },
            { text: '顺延到下一个学习日', run: () => arrange(n.item, 'nextDay') },
            { text: '拆分…', run: () => ui.set({ split: { id: n.item.id, items: {} } }) },
            null,
            { text: '看那一天', run: () => ui.open(n.item.date) },
          ]
        : [{ text: '撤销这次调整', run: () => store.undoAdjustment(n.adjustment.id) }];
    case 'target':
    case 'tile':
      return [{ text: '打开这一天', hint: '双击', run: () => ui.open(n.date) }, add(n.date)];
    case 'week':
      return [
        {
          text: '在月历里看',
          run: () => ui.go('month', { month: n.week.to.split('-').slice(0, 2).map(Number) }),
        },
        {
          text: '打开这周第一天',
          run: () => ui.open(n.week.from),
        },
      ];
    case 'stage':
    case 'gate':
      return [
        ...(n.stage.state === 'current'
          ? [
              { text: '完成，开始下一个', run: () => finish(n.plan.id) },
              { text: '延长…', run: () => ui.set({ form: { type: 'extend', planId: n.plan.id } }) },
              null,
            ]
          : []),
        edit(n.plan.id),
      ];
    default:
      return [
        ...(n.planId ? [{ text: '开始', run: () => store.start(n.planId) }, edit(n.planId)] : []),
        { text: '显示全部', hint: 'Home', run: fit },
      ];
  }
}

export function finish(planId) {
  const { current, stages } = store.plan(planId);
  const next = stages[stages.findIndex((s) => s.id === current.id) + 1];
  store.finishStage(planId);
  ui.toast(next ? `${current.name}做完了，明天开始${next.name}` : `${current.name}做完了`);
}
