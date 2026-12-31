import {
  keepPreviousData,
  type QueryKey,
  useMutation,
  type UseMutationOptions,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { type ApiError, api } from './client';
import { broadcastDataChanged } from './dataChanged';
import type {
  AdjustRequest,
  PlanInput,
  SessionInput,
  Settings,
  StageEdge,
  StageInput,
  StagePiece,
  TodoInput,
  TodoPatch,
} from './types';

/** 统一的查询键，便于失效刷新 */
export const queryKeys = {
  clock: ['clock'] as const,
  settings: ['settings'] as const,
  autostart: ['autostart'] as const,
  timezones: ['timezones'] as const,
  plans: (includeArchived: boolean) => ['plans', includeArchived] as const,
  timeline: (planId: number, pieces: StagePiece[] | null) => ['timeline', planId, pieces] as const,
  month: (year: number, month: number) => ['month', year, month] as const,
  day: (date: string) => ['day', date] as const,
  timer: ['timer'] as const,
  countdownReminder: ['countdownReminder'] as const,
  away: ['away'] as const,
  pending: ['pending'] as const,
  windowMaterial: ['windowMaterial'] as const,
} satisfies Record<string, QueryKey | ((...args: never[]) => QueryKey)>;

// ---------- 查询 ----------

/** 今天是几号。跨天时后端会通知刷新，不用定时查 */
export const useClock = () => useQuery({ queryKey: queryKeys.clock, queryFn: api.getClock });

export const useSettings = () =>
  useQuery({ queryKey: queryKeys.settings, queryFn: api.getSettings });

/** 开机自启以系统里的实际登记为准，不存在设置里 */
export const useAutostart = () =>
  useQuery({ queryKey: queryKeys.autostart, queryFn: api.getAutostart });

export const useTimezones = () =>
  useQuery({ queryKey: queryKeys.timezones, queryFn: api.listTimezones, staleTime: Infinity });

export const usePlans = (includeArchived = false) =>
  useQuery({
    queryKey: queryKeys.plans(includeArchived),
    queryFn: () => api.listPlans(includeArchived),
  });

/** 时间线；pieces 是正在调整的划分，没在调整时是 null。拖动时先留着上一次的，不闪 */
export const useTimeline = (planId: number, pieces: StagePiece[] | null = null, enabled = true) =>
  useQuery({
    queryKey: queryKeys.timeline(planId, pieces),
    queryFn: () => api.getTimeline(planId, pieces),
    enabled,
    placeholderData: keepPreviousData,
    // 拖动途中的样子看过就不用留
    ...(pieces && { gcTime: 0 }),
  });

/**
 * 填表时先看一眼的都用完就丢，下次打开重新算。
 * static：保存后的整体刷新不碰它们，不然面板关上之前会闪一下「这个阶段没有在进行」
 */
const PREVIEW = { placeholderData: keepPreviousData, gcTime: 0, staleTime: 'static' } as const;

/** 保存后每天多少 */
export const usePlanPreview = (id: number | null, input: PlanInput) =>
  useQuery({
    queryKey: ['plan-preview', id, input],
    queryFn: () => api.previewPlan(id, input),
    ...PREVIEW,
  });

export const useStagePreview = (
  planId: number,
  id: number | null,
  input: StageInput,
  enabled = true,
) =>
  useQuery({
    queryKey: ['stage-preview', planId, id, input],
    queryFn: () => api.previewStage(planId, id, input),
    enabled,
    ...PREVIEW,
  });

export const useFinishPreview = (id: number, end: StageEdge | null) =>
  useQuery({
    queryKey: ['finish-preview', id, end],
    queryFn: () => api.previewFinish(id, end),
    ...PREVIEW,
  });

export const useMonth = (year: number, month: number, enabled = true) =>
  useQuery({
    queryKey: queryKeys.month(year, month),
    queryFn: () => api.getMonth(year, month),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useDay = (date: string | null) =>
  useQuery({
    queryKey: queryKeys.day(date ?? ''),
    queryFn: () => api.getDay(date ?? ''),
    enabled: date !== null,
  });

export const useTimerStatus = () =>
  useQuery({ queryKey: queryKeys.timer, queryFn: api.getTimerStatus });

export const useCountdownReminder = () =>
  useQuery({ queryKey: queryKeys.countdownReminder, queryFn: api.getCountdownReminder });

export const useAway = () => useQuery({ queryKey: queryKeys.away, queryFn: api.getAway });

export const usePending = () => useQuery({ queryKey: queryKeys.pending, queryFn: api.listPending });

// ---------- 修改 ----------

/**
 * 修改后整体刷新：数据都在本机，量很小，
 * 全部失效比逐个推算受影响的查询更简单可靠。同时通知其他窗口（悬浮窗 / 主窗口）刷新。
 */
function useDataMutation<TData, TVariables>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  options?: Omit<UseMutationOptions<TData, ApiError, TVariables>, 'mutationFn'>,
) {
  const queryClient = useQueryClient();
  return useMutation<TData, ApiError, TVariables>({
    ...options,
    mutationFn,
    onSettled: async (...args) => {
      broadcastDataChanged();
      await queryClient.invalidateQueries();
      await options?.onSettled?.(...args);
    },
  });
}

export const useUpdateSettings = () =>
  useDataMutation((patch: Partial<Settings>) => api.updateSettings(patch));

export const useSetAutostart = () =>
  useDataMutation((enabled: boolean) => api.setAutostart(enabled));

export const useCreatePlan = () => useDataMutation((input: PlanInput) => api.createPlan(input));

export const useUpdatePlan = () =>
  useDataMutation(({ id, input }: { id: number; input: PlanInput }) => api.updatePlan(id, input));

export const useSetPlanArchived = () =>
  useDataMutation(({ id, archived }: { id: number; archived: boolean }) =>
    api.setPlanArchived(id, archived),
  );

export const useDeletePlan = () => useDataMutation((id: number) => api.deletePlan(id));

export const useSaveStage = () =>
  useDataMutation(
    ({ planId, id, input }: { planId: number; id: number | null; input: StageInput }) =>
      api.saveStage(planId, id, input),
  );

export const useFinishStage = () =>
  useDataMutation(({ id, end }: { id: number; end: StageEdge | null }) => api.finishStage(id, end));

export const useReopenStage = () => useDataMutation((id: number) => api.reopenStage(id));

export const useDeleteStage = () => useDataMutation((id: number) => api.deleteStage(id));

export const useDivideStages = () =>
  useDataMutation(({ planId, pieces }: { planId: number; pieces: StagePiece[] }) =>
    api.divideStages(planId, pieces),
  );

export const useAnswerCountdownReminder = () =>
  useDataMutation(({ sessionId, pause }: { sessionId: number; pause: boolean }) =>
    api.answerCountdownReminder(sessionId, pause),
  );

export const useAnswerAway = () =>
  useDataMutation(({ leftAt, keep }: { leftAt: number; keep: boolean }) =>
    api.answerAway(leftAt, keep),
  );

export const useAddSession = () => useDataMutation((input: SessionInput) => api.addSession(input));

export const useUpdateSession = () =>
  useDataMutation(({ id, input }: { id: number; input: SessionInput }) =>
    api.updateSession(id, input),
  );

export const useDeleteSession = () => useDataMutation((id: number) => api.deleteSession(id));

export const useClearCorrection = () =>
  useDataMutation(({ planId, date }: { planId: number; date: string }) =>
    api.clearCorrection(planId, date),
  );

export const useAdjustDay = () =>
  useDataMutation((request: AdjustRequest) => api.adjustDay(request));

export const useUndoAdjustment = () => useDataMutation((id: number) => api.undoAdjustment(id));

export const useCreateTodo = () => useDataMutation((input: TodoInput) => api.createTodo(input));

export const useUpdateTodo = () =>
  useDataMutation(({ id, patch }: { id: number; patch: TodoPatch }) => api.updateTodo(id, patch));

export const useDeleteTodo = () => useDataMutation((id: number) => api.deleteTodo(id));

export const useReorderTodos = () =>
  useDataMutation(({ date, ids }: { date: string; ids: number[] }) => api.reorderTodos(date, ids));
