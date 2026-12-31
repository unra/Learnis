import { useDivideStages, useTimeline } from '../../api/hooks';
import type { Clock, PlanSummary, StagePiece, TimelineDay } from '../../api/types';
import { Button } from '../../components/ui/Button';
import { DatePicker } from '../../components/ui/DatePicker';
import forms from '../../components/ui/forms.module.css';
import { useToast } from '../../components/ui/toast/ToastContext';
import { addDays, formatTimeOfDay } from '../../lib/dates';
import { useKept } from '../../lib/kept';
import { edgeText, hoursText, startedOf } from '../../lib/stages';
import blocks from '../../styles/blocks.module.css';
import styles from './Arrange.module.css';
import cards from './card.module.css';
import { Timeline } from './Timeline';

/** 时间线。点「调整划分」后可以把过去的时间重新分段：拖分界、选日期、起名字、并进上一段 */
export function Arrange({ plan, clock }: { plan: PlanSummary; clock: Clock }) {
  const { today, timezone } = clock;
  /** 正在调整的划分，没在调整时是 null */
  const [draft, setDraft] = useKept<StagePiece[] | null>(`plan.${plan.id}.pieces`, null);
  const { data: timeline, error } = useTimeline(plan.id, draft);
  const divide = useDivideStages();
  const toast = useToast();
  if (!timeline || timeline.days.length === 0)
    return error && <p className={blocks.errorText}>{error.message}</p>;

  const { days, stages, longestBreak } = timeline;
  const pieces: StagePiece[] =
    draft ?? startedOf(plan.stages).map(({ id, name, start }) => ({ id, name, start }));
  /** 从停得最久的那次之后分开 */
  const withCut = () => {
    if (!longestBreak) return pieces;
    const index = pieces.filter((piece) => piece.start.date < longestBreak).length;
    const piece = { id: null, name: '', start: { date: longestBreak, at: null } };
    return [...pieces.slice(0, index), piece, ...pieces.slice(index)];
  };
  const change = (index: number, patch: Partial<StagePiece>) =>
    setDraft(pieces.map((piece, i) => (i === index ? { ...piece, ...patch } : piece)));
  const save = () =>
    divide.mutate(
      { planId: plan.id, pieces },
      {
        onSuccess: () => {
          setDraft(null);
          toast.show('划分已更新，学习记录没有变', 'success');
        },
        onError: toast.error,
      },
    );

  const single = pieces.length === 1;
  // 刚开始几天，一共没几根柱子，还没什么好看、好分的
  if (single && !draft && days.length < 7) return null;
  return (
    <section className={cards.card}>
      <div className={styles.head}>
        <h2 className={blocks.sectionTitle}>时间线</h2>
        {!draft && !plan.archived && (!single || longestBreak) && (
          <Button size="sm" onClick={() => setDraft(single ? withCut() : pieces)}>
            {single ? '把过去的时间分成几段' : '调整划分'}
          </Button>
        )}
      </div>
      {draft && (
        <p className={cards.note}>
          拖动竖线，或者在下面选日期。学习记录和每天的目标都不变，只是换一下归到哪个阶段。
        </p>
      )}

      <Timeline
        data={timeline}
        today={today}
        onMove={draft ? (index, date) => change(index, { start: { date, at: null } }) : undefined}
      />

      {draft && (
        <>
          <ol className={styles.pieces}>
            {draft.map((piece, index) => {
              const stage = stages.at(index);
              return (
                <li key={piece.id ?? `new-${index}`} className={styles.piece}>
                  <input
                    className={forms.input}
                    value={piece.name}
                    maxLength={40}
                    aria-label={`第 ${index + 1} 段的名字`}
                    placeholder={`第 ${index + 1} 段做的是什么`}
                    onChange={(event) => change(index, { name: event.target.value })}
                  />
                  {index === 0 ? (
                    <span className={styles.pieceStart}>
                      {edgeText(piece.start, today, timezone)}
                    </span>
                  ) : (
                    <StartField
                      pieces={draft}
                      index={index}
                      cuts={cutsOn(days, piece.start.date)}
                      clock={clock}
                      onChange={(start) => change(index, { start })}
                    />
                  )}
                  <span className={styles.pieceEnd}>
                    {stage?.end ? `到 ${edgeText(stage.end, today, timezone)}` : '到现在'}
                  </span>
                  <b className={styles.pieceHours}>{stage && hoursText(stage.studiedSeconds)}</b>
                  <Button
                    size="sm"
                    variant="plain"
                    disabled={index === 0}
                    className={index === 0 ? styles.hidden : undefined}
                    onClick={() => setDraft(draft.filter((_, i) => i !== index))}
                  >
                    并进上一段
                  </Button>
                </li>
              );
            })}
          </ol>
          {error && <p className={blocks.errorText}>{error.message}</p>}
          <div className={cards.actions}>
            <Button disabled={!longestBreak} onClick={() => setDraft(withCut())}>
              再分一段
            </Button>
            <span className={cards.spacer} />
            <Button onClick={() => setDraft(null)}>取消</Button>
            <Button variant="primary" disabled={divide.isPending} onClick={save}>
              保存划分
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

const cutsOn = (days: TimelineDay[], date: string) =>
  days.find((day) => day.date === date)?.cuts ?? [];

/** 这一段从哪天开始；当天前面还学过别的时，可以选从哪条记录开始 */
function StartField({
  pieces,
  index,
  cuts,
  clock: { today, timezone },
  onChange,
}: {
  pieces: StagePiece[];
  index: number;
  cuts: number[];
  clock: Clock;
  onChange: (start: StagePiece['start']) => void;
}) {
  const { date, at } = pieces[index].start;
  const next = pieces.at(index + 1);
  // 当时点「完成」的那一刻不一定是某条记录的开头，也列上
  const options = at === null || cuts.includes(at) ? cuts : [at, ...cuts].sort((a, b) => a - b);
  return (
    <span className={styles.pieceStart}>
      <DatePicker
        ariaLabel={`第 ${index + 1} 段从哪天开始`}
        value={date}
        today={today}
        min={addDays(pieces[index - 1].start.date, 1)}
        max={next ? addDays(next.start.date, -1) : today}
        onChange={(value) => onChange({ date: value, at: null })}
      />
      <select
        className={forms.select}
        aria-label="当天从什么时候开始"
        value={at ?? ''}
        disabled={options.length === 0}
        onChange={({ target: { value } }) => onChange({ date, at: value ? Number(value) : null })}
      >
        <option value="">整天都算</option>
        {options.map((start) => (
          <option key={start} value={start}>
            从 {formatTimeOfDay(start, timezone)} 起
          </option>
        ))}
      </select>
    </span>
  );
}
