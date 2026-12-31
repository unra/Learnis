import { Button } from '../../components/ui/Button';
import { formatShortDate } from '../../lib/dates';
import { formatHours } from '../../lib/format';
import { expectedEnd } from '../../lib/stages';

/** 没设结束日期时劝一句：有时长就按最近的速度推算哪天学完，点一下设上 */
export function DueSuggestion({
  estimateMinutes,
  studiedSeconds,
  pace,
  today,
  onPick,
}: {
  estimateMinutes: number | null;
  studiedSeconds: number;
  /** 最近平均每天学多少分钟 */
  pace: number;
  today: string;
  onPick: (due: string) => void;
}) {
  const due = expectedEnd(estimateMinutes, studiedSeconds, pace, today);
  if (!due) return '没有结束日期就没有每日目标。建议设一个，更容易做完。';
  return (
    <>
      最近两周平均每天 {formatHours(pace)} 小时，照这样大约 {formatShortDate(due, today)} 学完。
      <Button size="sm" variant="plain" onClick={() => onPick(due)}>
        设成结束日期
      </Button>
    </>
  );
}
