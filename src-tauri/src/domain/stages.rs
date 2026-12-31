//! 计划的阶段：一个计划分成几段来做，同一时间只进行一段，每日目标只由这一段产生（#143）。
//!
//! 学习记录不贴标签：阶段只记从什么时候到什么时候，记录落在谁的时间里就归谁，跨过分界的切开，
//! 和跨过 0 点切成两天一样。分界平时在 0 点；当天做完一个接着做下一个时，在那一刻。

use std::collections::{BTreeMap, HashMap};

use chrono::NaiveDate;
use chrono_tz::Tz;
use rusqlite::{Connection, OptionalExtension, Row, params};

use super::Ctx;
use super::allocation::{distribute, study_days};
use super::model::{
    AllocationPreview, FinishPreview, Plan, Stage, StageEdge, StageInput, StageSummary,
};
use super::plans::{self, MAX_GOAL_CHARS, MAX_NAME_CHARS, MAX_RANGE_DAYS, MAX_TOTAL_MINUTES};
use crate::error::{AppError, AppResult};
use crate::time::{date_of, day_start_ms, format_date, next_day, parse_date, prev_day};

/// 不到一分钟的不算学过
pub(super) const MINUTE_MS: i64 = 60_000;

const SELECT_STAGE: &str = "SELECT id, plan_id, name, goal, estimate_minutes, \
                            first_estimate_minutes, due_date, start_date, start_at, end_date, \
                            end_at FROM stages";

fn map_stage(row: &Row) -> rusqlite::Result<Stage> {
    let edge = |date: Option<String>, at| date.map(|date| StageEdge { date, at });
    Ok(Stage {
        id: row.get(0)?,
        plan_id: row.get(1)?,
        name: row.get(2)?,
        goal: row.get(3)?,
        estimate_minutes: row.get(4)?,
        first_estimate_minutes: row.get(5)?,
        due_date: row.get(6)?,
        start: edge(row.get(7)?, row.get(8)?),
        end: edge(row.get(9)?, row.get(10)?),
    })
}

/// 开始了的按时间先后，没开始的排在后面
pub fn list(conn: &Connection, plan_id: i64) -> AppResult<Vec<Stage>> {
    let mut stmt = conn.prepare(&format!(
        "{SELECT_STAGE} WHERE plan_id = ?1 ORDER BY start_date IS NULL, start_date, start_at, id"
    ))?;
    let stages = stmt
        .query_map([plan_id], map_stage)?
        .collect::<rusqlite::Result<_>>()?;
    Ok(stages)
}

fn get(conn: &Connection, id: i64) -> AppResult<Stage> {
    conn.query_row(&format!("{SELECT_STAGE} WHERE id = ?1"), [id], map_stage)
        .optional()?
        .ok_or(AppError::NotFound("该阶段"))
}

/// 进行中的阶段
pub fn current(conn: &Connection, plan_id: i64) -> AppResult<Option<Stage>> {
    Ok(list(conn, plan_id)?.into_iter().find(is_current))
}

fn is_current(stage: &Stage) -> bool {
    stage.start.is_some() && stage.end.is_none()
}

// ---------- 阶段的两头和时刻互相换算 ----------

pub(super) fn start_ms(edge: &StageEdge, tz: Tz) -> AppResult<i64> {
    match edge.at {
        Some(at) => Ok(at),
        None => Ok(day_start_ms(parse_date(&edge.date)?, tz)),
    }
}

fn end_ms(edge: &StageEdge, tz: Tz) -> AppResult<i64> {
    match edge.at {
        Some(at) => Ok(at),
        None => Ok(day_start_ms(next_day(parse_date(&edge.date)?), tz)),
    }
}

/// 从某一刻开始。在 0 点的只记日期，以后改了时区，分界还在那天的 0 点
pub(super) fn start_edge(at: i64, tz: Tz) -> StageEdge {
    let date = date_of(at, tz);
    StageEdge {
        date: format_date(date),
        at: (at != day_start_ms(date, tz)).then_some(at),
    }
}

/// 做到某一刻为止。在 0 点的算到前一天整天
pub(super) fn end_edge(at: i64, tz: Tz) -> StageEdge {
    let date = date_of(at, tz);
    if at == day_start_ms(date, tz) {
        StageEdge {
            date: format_date(prev_day(date)),
            at: None,
        }
    } else {
        StageEdge {
            date: format_date(date),
            at: Some(at),
        }
    }
}

/// 开始了的阶段占着 `[from, to)`，没做完的 `to` 是 `i64::MAX`；还没开始的没有
fn span(stage: &Stage, tz: Tz) -> AppResult<Option<(i64, i64)>> {
    let Some(start) = &stage.start else {
        return Ok(None);
    };
    let to = match &stage.end {
        Some(end) => end_ms(end, tz)?,
        None => i64::MAX,
    };
    Ok(Some((start_ms(start, tz)?, to)))
}

/// 开始了的阶段和它们占的时间，按时间先后
pub(super) fn started(
    conn: &Connection,
    ctx: &Ctx,
    plan_id: i64,
) -> AppResult<Vec<(Stage, (i64, i64))>> {
    let mut started = Vec::new();
    for stage in list(conn, plan_id)? {
        if let Some(span) = span(&stage, ctx.tz)? {
            started.push((stage, span));
        }
    }
    Ok(started)
}

// ---------- 学了多久、排了多少 ----------

/// 一个计划的学习记录、手动修正和每天排的目标，算阶段时要反复查
pub(super) struct History {
    pub(super) tz: Tz,
    /// 开始、结束、按住了多久；正在进行的算到现在
    pub(super) sessions: Vec<(i64, i64, i64)>,
    /// 改的时刻、毫秒。修正没有起止时间，按最后一次改的时刻归阶段
    corrections: Vec<(i64, i64)>,
    /// 每天排的目标（分钟），不含挪进挪出的
    pub(super) base: BTreeMap<NaiveDate, i64>,
}

impl History {
    pub(super) fn load(conn: &Connection, ctx: &Ctx, plan_id: i64) -> AppResult<Self> {
        let sessions = conn
            .prepare(
                "SELECT start_at, COALESCE(end_at, ?2), held_ms FROM sessions
                 WHERE plan_id = ?1 ORDER BY start_at",
            )?
            .query_map(params![plan_id, ctx.now_ms], |row| {
                Ok((row.get(0)?, row.get(1)?, row.get(2)?))
            })?
            .collect::<rusqlite::Result<_>>()?;
        let corrections = conn
            .prepare("SELECT updated_at, seconds * 1000 FROM corrections WHERE plan_id = ?1")?
            .query_map([plan_id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let days: Vec<(String, i64)> = conn
            .prepare("SELECT date, base_minutes FROM plan_days WHERE plan_id = ?1")?
            .query_map([plan_id], |row| Ok((row.get(0)?, row.get(1)?)))?
            .collect::<rusqlite::Result<_>>()?;
        let mut base = BTreeMap::new();
        for (date, minutes) in days {
            base.insert(parse_date(&date)?, minutes);
        }
        Ok(Self {
            tz: ctx.tz,
            sessions,
            corrections,
            base,
        })
    }

    /// `[from, to)` 里学了多少毫秒。按住的时间算在开始的那一段，和按天统计时一样
    pub(super) fn studied_ms(&self, (from, to): (i64, i64)) -> i64 {
        let recorded: i64 = self
            .sessions
            .iter()
            .map(|&(start, end, held)| {
                let held = if (from..to).contains(&start) { held } else { 0 };
                (end.min(to) - start.max(from)).max(0) - held
            })
            .sum();
        let corrected: i64 = self
            .corrections
            .iter()
            .filter(|(at, _)| (from..to).contains(at))
            .map(|(_, ms)| ms)
            .sum();
        (recorded + corrected).max(0)
    }

    /// 从 `at` 开始的阶段，目标从哪天排起：那天前面已经学过上一个阶段的，从第二天排，
    /// 不然上午学的会把新目标顶成多学
    fn first_target_day(&self, at: i64) -> NaiveDate {
        let date = date_of(at, self.tz);
        if self.studied_ms((day_start_ms(date, self.tz), at)) >= MINUTE_MS {
            next_day(date)
        } else {
            date
        }
    }

    /// `[from, until)` 这几天一共排了多少分钟
    fn allotted(&self, from: NaiveDate, until: NaiveDate) -> i64 {
        self.base
            .iter()
            .filter(|(date, _)| (from..until).contains(*date))
            .map(|(_, minutes)| minutes)
            .sum()
    }

    /// 一个做完了的阶段一共排了多少分钟
    pub(super) fn allotted_in(&self, (from, to): (i64, i64)) -> i64 {
        self.allotted(self.first_target_day(from), self.first_target_day(to))
    }
}

fn round_minutes(ms: i64) -> i64 {
    (ms + MINUTE_MS / 2) / MINUTE_MS
}

/// 计划卡片要的数：累计学了多久、各阶段学了多久、接下来每天多少分钟
pub struct Progress {
    pub studied_seconds: i64,
    pub stages: Vec<StageSummary>,
    pub daily_minutes: i64,
}

pub fn progress(conn: &Connection, ctx: &Ctx, plan_id: i64) -> AppResult<Progress> {
    let history = History::load(conn, ctx, plan_id)?;
    let mut daily_minutes = 0;
    let mut stages = Vec::new();
    for stage in list(conn, plan_id)? {
        let span = span(&stage, ctx.tz)?;
        if let Some((from, i64::MAX)) = span {
            let from = history.first_target_day(from).max(ctx.today);
            let mut coming = history.base.range(from..).map(|(_, minutes)| *minutes);
            daily_minutes = coming.find(|minutes| *minutes > 0).unwrap_or(0);
        }
        stages.push(StageSummary {
            studied_seconds: span.map_or(0, |span| history.studied_ms(span)) / 1000,
            stage,
        });
    }
    Ok(Progress {
        studied_seconds: history.studied_ms((i64::MIN, i64::MAX)) / 1000,
        stages,
        daily_minutes,
    })
}

/// 各计划从哪天起没学够的要提醒：进行中的阶段的第一天。做完的阶段不再追究，
/// 已归档的、没有进行中阶段的计划不在里面
pub fn pending_since(conn: &Connection, ctx: &Ctx) -> AppResult<HashMap<i64, NaiveDate>> {
    let mut since = HashMap::new();
    for plan in plans::list(conn, false)? {
        if let Some(start) = current(conn, plan.id)?.and_then(|stage| stage.start) {
            let date = match start.at {
                Some(at) => History::load(conn, ctx, plan.id)?.first_target_day(at),
                None => parse_date(&start.date)?,
            };
            since.insert(plan.id, date);
        }
    }
    Ok(since)
}

// ---------- 每日目标 ----------

/// 重排今天及以后的目标，以前的不动。进行中的阶段还要排的 =
/// 预估 −（今天以前排过的、已经学了的，取大的）：没学够的在「没学够」里等着处理，不重复排；
/// 学超了的不再排一遍。都做完了就只是清掉以后的目标。
pub(super) fn reallocate(
    conn: &Connection,
    ctx: &Ctx,
    plan: &Plan,
) -> AppResult<AllocationPreview> {
    let mut preview = AllocationPreview {
        study_day_count: 0,
        min_daily_minutes: 0,
        max_daily_minutes: 0,
    };
    let Some((stage, (from, to))) = started(conn, ctx, plan.id)?.pop() else {
        return Ok(preview);
    };
    let history = History::load(conn, ctx, plan.id)?;
    let boundary = if stage.end.is_none() { from } else { to };
    let first = history.first_target_day(boundary).max(ctx.today);
    conn.execute(
        "DELETE FROM plan_days WHERE plan_id = ?1 AND date >= ?2",
        params![plan.id, format_date(first)],
    )?;
    if stage.end.is_some() {
        // 挪到以后几天、还没轮到的也不用做了
        conn.execute(
            "DELETE FROM adjustment_items WHERE to_date >= ?2
             AND adjustment_id IN (SELECT id FROM adjustments WHERE plan_id = ?1)",
            params![plan.id, format_date(first)],
        )?;
        conn.execute(
            "DELETE FROM adjustments WHERE plan_id = ?1
             AND id NOT IN (SELECT adjustment_id FROM adjustment_items)",
            [plan.id],
        )?;
        return Ok(preview);
    }
    let (Some(estimate), Some(due)) = (stage.estimate_minutes, &stage.due_date) else {
        return Ok(preview);
    };

    let due = parse_date(due)?;
    let allotted = history.allotted(history.first_target_day(from), ctx.today);
    let studied = history.studied_ms((from, day_start_ms(ctx.today, ctx.tz)));
    let left = estimate - allotted.max(round_minutes(studied));
    let days = study_days(first, due, plan.study_weekdays);
    if left > 0 && days.is_empty() && first <= due {
        return Err(AppError::invalid("结束日期之前没有勾选的学习日"));
    }
    let parts = distribute(left, &days);
    let mut stmt =
        conn.prepare("INSERT INTO plan_days (plan_id, date, base_minutes) VALUES (?1, ?2, ?3)")?;
    for (date, minutes) in &parts {
        stmt.execute(params![plan.id, format_date(*date), minutes])?;
    }
    preview.study_day_count = parts.len() as i64;
    preview.min_daily_minutes = parts.iter().map(|(_, m)| *m).min().unwrap_or(0);
    preview.max_daily_minutes = parts.iter().map(|(_, m)| *m).max().unwrap_or(0);
    Ok(preview)
}

// ---------- 增删改 ----------

/// 写进数据库；`id` 是 0 的新增一条
pub(super) fn put(conn: &Connection, ctx: &Ctx, stage: &Stage) -> AppResult<()> {
    let (start_date, start_at) = stage.start.clone().map(|e| (e.date, e.at)).unzip();
    let (end_date, end_at) = stage.end.clone().map(|e| (e.date, e.at)).unzip();
    conn.execute(
        "INSERT INTO stages (id, plan_id, name, goal, estimate_minutes, first_estimate_minutes,
                due_date, start_date, start_at, end_date, end_at, created_at, updated_at)
         VALUES (NULLIF(?1, 0), ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?12)
         ON CONFLICT (id) DO UPDATE SET name = ?3, goal = ?4, estimate_minutes = ?5,
                first_estimate_minutes = ?6, due_date = ?7, start_date = ?8, start_at = ?9,
                end_date = ?10, end_at = ?11, updated_at = ?12",
        params![
            stage.id,
            stage.plan_id,
            stage.name,
            stage.goal,
            stage.estimate_minutes,
            stage.first_estimate_minutes,
            stage.due_date,
            start_date,
            start_at.flatten(),
            end_date,
            end_at.flatten(),
            ctx.now_ms
        ],
    )?;
    Ok(())
}

pub(super) fn name_of(input: &str, index: usize) -> AppResult<String> {
    let name = input.trim();
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::invalid(format!(
            "阶段名称不能超过 {MAX_NAME_CHARS} 个字"
        )));
    }
    Ok(if name.is_empty() {
        format!("第 {} 阶段", index + 1)
    } else {
        name.into()
    })
}

/// 新建（`id` 为空）或编辑一个阶段。只有进行中阶段的开始、时长、结束日期变了才重排目标，
/// 改名字、改做完的阶段都不动
pub fn save(
    conn: &mut Connection,
    ctx: &Ctx,
    plan_id: i64,
    id: Option<i64>,
    input: &StageInput,
) -> AppResult<()> {
    let tx = conn.transaction()?;
    save_in(&tx, ctx, &plans::get(&tx, plan_id)?, id, input)?;
    tx.commit()?;
    Ok(())
}

/// 保存后每天多少：照样存一遍，看完结果再撤销，所以和真的保存一定对得上
pub fn preview(
    conn: &mut Connection,
    ctx: &Ctx,
    plan_id: i64,
    id: Option<i64>,
    input: &StageInput,
) -> AppResult<AllocationPreview> {
    let tx = conn.transaction()?;
    save_in(&tx, ctx, &plans::get(&tx, plan_id)?, id, input)?;
    reallocate(&tx, ctx, &plans::get(&tx, plan_id)?)
}

pub(super) fn save_in(
    conn: &Connection,
    ctx: &Ctx,
    plan: &Plan,
    id: Option<i64>,
    input: &StageInput,
) -> AppResult<()> {
    let stages = list(conn, plan.id)?;
    let index = match id {
        Some(id) => stages.iter().position(|stage| stage.id == id),
        None => Some(stages.len()),
    }
    .ok_or(AppError::NotFound("该阶段"))?;
    let old = stages.get(index);

    let goal = input.goal.trim();
    if goal.chars().count() > MAX_GOAL_CHARS {
        return Err(AppError::invalid(format!(
            "说明不能超过 {MAX_GOAL_CHARS} 个字"
        )));
    }
    let start = match &input.start {
        Some(edge) => Some(start_edge(start_ms(edge, ctx.tz)?, ctx.tz)),
        None => old.and_then(|stage| stage.start.clone()),
    };
    let mut stage = Stage {
        id: id.unwrap_or(0),
        plan_id: plan.id,
        name: name_of(&input.name, index)?,
        goal: goal.into(),
        estimate_minutes: input.estimate_minutes,
        first_estimate_minutes: old.and_then(|stage| stage.first_estimate_minutes),
        due_date: input.due_date.clone(),
        start,
        end: old.and_then(|stage| stage.end.clone()),
    };
    if let Some(more) = input.extend_minutes {
        if more <= 0 {
            return Err(AppError::invalid("还想学的时长必须大于 0"));
        }
        let studied = match span(&stage, ctx.tz)? {
            Some(span) => History::load(conn, ctx, plan.id)?.studied_ms(span),
            None => 0,
        };
        let estimate = old.and_then(|stage| stage.estimate_minutes);
        stage.estimate_minutes = Some(round_minutes(studied) + more);
        stage.first_estimate_minutes = stage.first_estimate_minutes.or(estimate);
    }
    match stage.estimate_minutes {
        Some(..=0) => return Err(AppError::invalid("预估时长必须大于 0")),
        Some(minutes) if minutes > MAX_TOTAL_MINUTES => {
            return Err(AppError::invalid("预估时长过大"));
        }
        _ => {}
    }
    if let Some(due) = &stage.due_date {
        let from = match &stage.start {
            Some(start) => parse_date(&start.date)?,
            None => ctx.today,
        };
        let days = (parse_date(due)? - from).num_days();
        if days < 0 {
            return Err(AppError::invalid("结束日期不能早于开始日期"));
        }
        if days > MAX_RANGE_DAYS {
            return Err(AppError::invalid("一个阶段不能超过 10 年"));
        }
    }
    if is_current(&stage) && stages.iter().any(|s| is_current(s) && s.id != stage.id) {
        return Err(AppError::conflict("已经有进行中的阶段，先完成它"));
    }

    put(conn, ctx, &stage)?;
    check_order(conn, ctx, plan)?;
    let allocation = |s: &Stage| (s.start.clone(), s.estimate_minutes, s.due_date.clone());
    if is_current(&stage) && old.map(allocation) != Some(allocation(&stage)) {
        reallocate(conn, ctx, plan)?;
    }
    Ok(())
}

/// 阶段不能重叠，没做完的只能是最后一个；计划的开始日期跟着第一个阶段
fn check_order(conn: &Connection, ctx: &Ctx, plan: &Plan) -> AppResult<()> {
    let started = started(conn, ctx, plan.id)?;
    if started.iter().any(|(_, (from, to))| from >= to) {
        return Err(AppError::invalid("做完的时间要晚于开始的时间"));
    }
    if started.windows(2).any(|pair| pair[0].1.1 > pair[1].1.0) {
        return Err(AppError::invalid("和别的阶段时间重叠了"));
    }
    let Some(start) = started.first().and_then(|(stage, _)| stage.start.as_ref()) else {
        return Ok(());
    };
    if start.date == plan.start_date {
        return Ok(());
    }
    if plan.end_date.as_ref().is_some_and(|end| *end < start.date) {
        return Err(AppError::invalid("开始日期不能晚于计划的期限"));
    }
    conn.execute(
        "UPDATE plans SET start_date = ?1, updated_at = ?2 WHERE id = ?3",
        params![start.date, ctx.now_ms, plan.id],
    )?;
    conn.execute(
        "DELETE FROM plan_days WHERE plan_id = ?1 AND date < ?2",
        params![plan.id, start.date],
    )?;
    Ok(())
}

/// 完成到什么时候（不给就是现在），连同开始一起返回
fn finish_span(ctx: &Ctx, stage: &Stage, end: Option<&StageEdge>) -> AppResult<(i64, i64)> {
    let Some((from, i64::MAX)) = span(stage, ctx.tz)? else {
        return Err(AppError::conflict("这个阶段没有在进行"));
    };
    let to = match end {
        Some(edge) => end_ms(edge, ctx.tz)?,
        None => ctx.now_ms,
    };
    if to <= from {
        return Err(AppError::invalid("做完的时间要晚于开始的时间"));
    }
    if to > day_start_ms(next_day(ctx.today), ctx.tz) {
        return Err(AppError::invalid("不能算到还没到的日子"));
    }
    Ok((from, to))
}

pub fn preview_finish(
    conn: &Connection,
    ctx: &Ctx,
    id: i64,
    end: Option<&StageEdge>,
) -> AppResult<FinishPreview> {
    let stage = get(conn, id)?;
    let (from, to) = finish_span(ctx, &stage, end)?;
    let history = History::load(conn, ctx, stage.plan_id)?;
    let last = date_of(to - 1, ctx.tz);
    Ok(FinishPreview {
        studied_seconds: history.studied_ms((from, to)) / 1000,
        after_seconds: history.studied_ms((to, i64::MAX)) / 1000,
        days: (last - date_of(from, ctx.tz)).num_days() + 1,
    })
}

/// 完成进行中的阶段。之后学的归下一个阶段
pub fn finish(conn: &mut Connection, ctx: &Ctx, id: i64, end: Option<&StageEdge>) -> AppResult<()> {
    let tx = conn.transaction()?;
    let mut stage = get(&tx, id)?;
    let (_, to) = finish_span(ctx, &stage, end)?;
    stage.end = Some(end_edge(to, ctx.tz));
    put(&tx, ctx, &stage)?;
    reallocate(&tx, ctx, &plans::get(&tx, stage.plan_id)?)?;
    tx.commit()?;
    Ok(())
}

/// 撤销完成：最后做完的那个接着做
pub fn reopen(conn: &mut Connection, ctx: &Ctx, id: i64) -> AppResult<()> {
    let tx = conn.transaction()?;
    let mut stage = get(&tx, id)?;
    let last = started(&tx, ctx, stage.plan_id)?.pop();
    if stage.end.is_none() || last.is_none_or(|(last, _)| last.id != id) {
        return Err(AppError::conflict("后面已经开始了别的阶段"));
    }
    stage.end = None;
    put(&tx, ctx, &stage)?;
    reallocate(&tx, ctx, &plans::get(&tx, stage.plan_id)?)?;
    tx.commit()?;
    Ok(())
}

/// 删掉还没开始的阶段。开始了的只能并进前一个（见 [`super::timeline`]），不然学过的时间没有着落
pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    if get(conn, id)?.start.is_some() {
        return Err(AppError::conflict("已经开始的阶段不能删除"));
    }
    conn.execute("DELETE FROM stages WHERE id = ?1", [id])?;
    Ok(())
}

#[cfg(test)]
pub(super) mod tests {
    use super::*;
    use crate::domain::adjustments::{self, load_ledger};
    use crate::domain::model::{AdjustMode, AdjustRequest, SessionInput};
    use crate::domain::plans::{base_allocation, create, list_summaries, sample_input};
    use crate::domain::sessions;
    use crate::domain::testing::{HOUR_MS, conn, ctx_at, d, ms_at};

    /// 11-01 ~ 11-10，每天 60 分钟
    pub(in crate::domain) fn setup() -> (Connection, i64) {
        let mut conn = conn();
        let plan = create(
            &mut conn,
            &ctx_at("2026-11-01", 0),
            &sample_input(600, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        (conn, plan.id)
    }

    pub(in crate::domain) fn study(
        conn: &Connection,
        plan_id: i64,
        date: &str,
        from_hour: i64,
        to_hour: i64,
    ) {
        let input = SessionInput {
            plan_id,
            start_at: ms_at(date, from_hour),
            end_at: ms_at(date, to_hour),
            note: String::new(),
        };
        sessions::add_manual(conn, &ctx_at("2026-12-31", 0), &input).unwrap();
    }

    pub(in crate::domain) fn day(date: &str) -> StageEdge {
        StageEdge {
            date: date.into(),
            at: None,
        }
    }

    pub(in crate::domain) fn at(date: &str, hour: i64) -> StageEdge {
        StageEdge {
            date: date.into(),
            at: Some(ms_at(date, hour)),
        }
    }

    pub(in crate::domain) fn input(
        estimate: Option<i64>,
        due: Option<&str>,
        start: Option<StageEdge>,
    ) -> StageInput {
        StageInput {
            name: "下一个".into(),
            goal: String::new(),
            estimate_minutes: estimate,
            due_date: due.map(Into::into),
            start,
            extend_minutes: None,
        }
    }

    /// 各阶段学了几小时
    pub(in crate::domain) fn hours(conn: &Connection, plan_id: i64) -> Vec<i64> {
        let progress = progress(conn, &ctx_at("2026-12-31", 0), plan_id).unwrap();
        let seconds = progress.stages.iter().map(|stage| stage.studied_seconds);
        seconds.map(|seconds| seconds / 3600).collect()
    }

    pub(in crate::domain) fn estimates(conn: &Connection, plan_id: i64) -> Vec<Option<i64>> {
        let stages = list(conn, plan_id).unwrap();
        stages.iter().map(|stage| stage.estimate_minutes).collect()
    }

    /// 从某天起每天的目标
    fn targets(conn: &Connection, plan_id: i64, from: &str) -> Vec<(String, i64)> {
        let mut days = base_allocation(conn, plan_id);
        days.retain(|(date, _)| date.as_str() >= from);
        days
    }

    #[test]
    fn a_new_plan_has_one_current_stage() {
        let (conn, plan) = setup();
        let stages = list(&conn, plan).unwrap();
        assert_eq!(stages.len(), 1);
        assert_eq!(stages[0].name, "第 1 阶段");
        assert_eq!(stages[0].start, Some(day("2026-11-01")));
        assert_eq!(current(&conn, plan).unwrap().unwrap().id, stages[0].id);
    }

    #[test]
    fn finishing_at_the_deadline_leaves_later_time_to_the_next_stage() {
        let (mut conn, plan) = setup();
        let first = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-09", 9, 12);
        study(&conn, plan, "2026-11-12", 9, 10);
        let ctx = ctx_at("2026-11-13", 9);

        let end = day("2026-11-10");
        let look = preview_finish(&conn, &ctx, first, Some(&end)).unwrap();
        assert_eq!(look.studied_seconds, 3 * 3600);
        assert_eq!(look.after_seconds, 3600);
        assert_eq!(look.days, 10);
        finish(&mut conn, &ctx, first, Some(&end)).unwrap();
        assert_eq!(hours(&conn, plan), [3]);

        // 从上一个做完的时候接上：期限之后学的 1 小时算进来
        let next = input(Some(300), Some("2026-11-16"), Some(day("2026-11-11")));
        save(&mut conn, &ctx, plan, None, &next).unwrap();
        assert_eq!(hours(&conn, plan), [3, 1]);
        // 300 − 已学 60，分到 13 ~ 16 日
        assert_eq!(targets(&conn, plan, "2026-11-11").len(), 4);
        assert!(
            targets(&conn, plan, "2026-11-11")
                .iter()
                .all(|(_, m)| *m == 60)
        );
    }

    #[test]
    fn switching_at_noon_splits_the_day() {
        let (mut conn, plan) = setup();
        let first = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-05", 9, 11);
        let noon = ctx_at("2026-11-05", 12);
        finish(&mut conn, &noon, first, None).unwrap();
        let next = input(Some(120), Some("2026-11-07"), Some(at("2026-11-05", 12)));
        save(&mut conn, &noon, plan, None, &next).unwrap();
        study(&conn, plan, "2026-11-05", 14, 15);
        assert_eq!(hours(&conn, plan), [2, 1]);
        // 上午已经学过上一个的：今天的目标不动，新的从明天排
        let expected = [("2026-11-05", 60), ("2026-11-06", 60), ("2026-11-07", 60)];
        assert_eq!(
            targets(&conn, plan, "2026-11-05"),
            expected.map(|(date, minutes)| (date.to_string(), minutes))
        );
        // 今天的归上一个阶段，明天再看不会提醒没学够
        let since = pending_since(&conn, &ctx_at("2026-11-06", 9)).unwrap();
        assert_eq!(since[&plan], d("2026-11-06"));
    }

    #[test]
    fn switching_before_studying_starts_targets_today() {
        let (mut conn, plan) = setup();
        let first = list(&conn, plan).unwrap()[0].id;
        let noon = ctx_at("2026-11-05", 12);
        finish(&mut conn, &noon, first, None).unwrap();
        assert!(targets(&conn, plan, "2026-11-05").is_empty());
        let next = input(Some(180), Some("2026-11-07"), Some(at("2026-11-05", 12)));
        save(&mut conn, &noon, plan, None, &next).unwrap();
        assert_eq!(targets(&conn, plan, "2026-11-05").len(), 3);

        // 第二天再改：昨天排过的 60 分钟要算上，剩下的还是每天 60
        let id = current(&conn, plan).unwrap().unwrap().id;
        let later = input(Some(240), Some("2026-11-08"), None);
        save(&mut conn, &ctx_at("2026-11-06", 9), plan, Some(id), &later).unwrap();
        let days = targets(&conn, plan, "2026-11-06");
        assert_eq!(days.len(), 3);
        assert!(days.iter().all(|(_, minutes)| *minutes == 60));
    }

    #[test]
    fn corrections_follow_the_moment_they_were_made() {
        let (conn, plan) = setup();
        let first = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-05", 9, 11);
        let afternoon = ctx_at("2026-11-05", 15);
        crate::domain::corrections::add_today(&conn, &afternoon, plan, -1800).unwrap();
        let end = at("2026-11-05", 12);
        let look = preview_finish(&conn, &afternoon, first, Some(&end)).unwrap();
        assert_eq!(look.studied_seconds, 2 * 3600);
    }

    #[test]
    fn extending_after_studying_too_much_still_gives_targets() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        for date in 1..=10 {
            study(&conn, plan, &format!("2026-11-{date:02}"), 9, 11);
        }
        let ctx = ctx_at("2026-11-11", 9);
        let more = StageInput {
            extend_minutes: Some(300),
            ..input(Some(600), Some("2026-11-15"), None)
        };
        let look = preview(&mut conn, &ctx, plan, Some(id), &more).unwrap();
        assert_eq!((look.study_day_count, look.max_daily_minutes), (5, 60));
        assert_eq!(estimates(&conn, plan), [Some(600)]);

        save(&mut conn, &ctx, plan, Some(id), &more).unwrap();
        let stage = &list(&conn, plan).unwrap()[0];
        assert_eq!(stage.estimate_minutes, Some(1200 + 300));
        assert_eq!(stage.first_estimate_minutes, Some(600));
        assert_eq!(targets(&conn, plan, "2026-11-11").len(), 5);
        // 再延长一次，最初的预估还是第一次的
        save(&mut conn, &ctx, plan, Some(id), &more).unwrap();
        assert_eq!(
            list(&conn, plan).unwrap()[0].first_estimate_minutes,
            Some(600)
        );
    }

    #[test]
    fn without_a_due_date_there_are_no_targets() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        let ctx = ctx_at("2026-11-05", 9);
        save(
            &mut conn,
            &ctx,
            plan,
            Some(id),
            &input(Some(600), None, None),
        )
        .unwrap();
        // 过去的目标不动，今天起没有了
        assert_eq!(base_allocation(&conn, plan).len(), 4);
        let summary = &list_summaries(&conn, &ctx, false).unwrap()[0];
        assert_eq!(summary.daily_minutes, 0);
    }

    #[test]
    fn renaming_keeps_targets() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-01", 9, 14);
        let before = base_allocation(&conn, plan);
        let ctx = ctx_at("2026-11-05", 9);
        let same = input(Some(600), Some("2026-11-10"), None);
        save(&mut conn, &ctx, plan, Some(id), &same).unwrap();
        assert_eq!(list(&conn, plan).unwrap()[0].name, "下一个");
        assert_eq!(base_allocation(&conn, plan), before);
    }

    #[test]
    fn only_one_stage_at_a_time() {
        let (mut conn, plan) = setup();
        let ctx = ctx_at("2026-11-05", 9);
        let start = |date: &str| input(None, None, Some(day(date)));
        assert!(save(&mut conn, &ctx, plan, None, &start("2026-11-05")).is_err());
        // 可以先排着，不影响正在做的
        save(&mut conn, &ctx, plan, None, &input(Some(60), None, None)).unwrap();
        let [first, second] = &list(&conn, plan).unwrap()[..] else {
            panic!("应该有两个阶段");
        };
        assert!(delete(&conn, first.id).is_err());
        assert!(finish(&mut conn, &ctx, second.id, None).is_err());

        finish(&mut conn, &ctx, first.id, Some(&day("2026-11-04"))).unwrap();
        // 不能从上一个还没做完的时候开始
        assert!(save(&mut conn, &ctx, plan, Some(second.id), &start("2026-11-04")).is_err());
        save(&mut conn, &ctx, plan, Some(second.id), &start("2026-11-05")).unwrap();
        assert_eq!(current(&conn, plan).unwrap().unwrap().id, second.id);
        assert!(reopen(&mut conn, &ctx, first.id).is_err());
    }

    #[test]
    fn unfinishing_brings_targets_back() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-01", 9, 10);
        let before = base_allocation(&conn, plan);
        let ctx = ctx_at("2026-11-02", 9);
        finish(&mut conn, &ctx, id, None).unwrap();
        assert_eq!(base_allocation(&conn, plan).len(), 1);
        reopen(&mut conn, &ctx, id).unwrap();
        assert_eq!(base_allocation(&conn, plan), before);
    }

    #[test]
    fn finished_stages_leave_no_shortfall_behind() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        let ctx = ctx_at("2026-11-03", 9);
        assert_eq!(adjustments::pending(&conn, &ctx).unwrap().len(), 2);
        let request = AdjustRequest {
            plan_id: plan,
            from_date: "2026-11-01".into(),
            minutes: 60,
            mode: AdjustMode::NextDay,
            items: Vec::new(),
        };
        adjustments::adjust(&mut conn, &ctx, &request, false).unwrap();
        finish(&mut conn, &ctx, id, None).unwrap();
        assert!(adjustments::pending(&conn, &ctx).unwrap().is_empty());
        assert!(adjustments::adjust(&mut conn, &ctx, &request, false).is_err());
        // 挪到今天、还没做的也不用做了
        let ledger = load_ledger(&conn, d("2026-11-03"), d("2026-11-30"), None).unwrap();
        assert!(ledger.values().all(|entry| entry.target() == 0));
        // 又接着做：没学够的重新列出来
        reopen(&mut conn, &ctx, id).unwrap();
        assert_eq!(adjustments::pending(&conn, &ctx).unwrap().len(), 2);
    }

    #[test]
    fn moving_the_first_start_moves_the_plan() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        let ctx = ctx_at("2026-11-05", 9);
        let moved = input(Some(600), Some("2026-11-10"), Some(day("2026-11-04")));
        save(&mut conn, &ctx, plan, Some(id), &moved).unwrap();
        assert_eq!(plans::get(&conn, plan).unwrap().start_date, "2026-11-04");
        let days = base_allocation(&conn, plan);
        assert_eq!(days[0], ("2026-11-04".into(), 60));
        assert_eq!(days.iter().map(|(_, minutes)| minutes).sum::<i64>(), 600);
    }

    #[test]
    fn midnight_edges_survive_a_timezone_change() {
        let tz: Tz = "Asia/Shanghai".parse().unwrap();
        let midnight = day_start_ms(d("2026-11-05"), tz);
        assert_eq!(start_edge(midnight, tz), day("2026-11-05"));
        assert_eq!(end_edge(midnight, tz), day("2026-11-04"));
        assert_eq!(
            start_edge(midnight + HOUR_MS, tz).at,
            Some(midnight + HOUR_MS)
        );
        for edge in [day("2026-11-04"), end_edge(midnight + HOUR_MS, tz)] {
            assert_eq!(end_edge(end_ms(&edge, tz).unwrap(), tz), edge);
        }
    }
}
