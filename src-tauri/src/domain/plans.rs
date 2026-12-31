//! 学习计划：增删改查。每天学多少由进行中的阶段决定，见 [`super::stages`]。

use chrono::{Duration, NaiveDate};
use rusqlite::{Connection, OptionalExtension, Row, params};

use super::Ctx;
use super::allocation::ALL_WEEKDAYS;
use super::model::{AllocationPreview, Plan, PlanInput, PlanSummary};
use super::{sessions, stages};
use crate::error::{AppError, AppResult};
use crate::time::{format_date, parse_date};

/// 可选的计划颜色（前端按名字映射到具体色值）
pub const COLORS: &[&str] = &[
    "blue", "purple", "pink", "red", "orange", "yellow", "green", "teal", "gray",
];

pub(super) const MAX_NAME_CHARS: usize = 40;
pub(super) const MAX_GOAL_CHARS: usize = 500;
pub(super) const MAX_TOTAL_MINUTES: i64 = 100_000 * 60;
pub(super) const MAX_RANGE_DAYS: i64 = 3660;

const SELECT_PLAN: &str = "SELECT id, name, goal, color, total_minutes, start_date, end_date, \
                           study_weekdays, archived, created_at, updated_at FROM plans";

fn map_plan(row: &Row) -> rusqlite::Result<Plan> {
    Ok(Plan {
        id: row.get(0)?,
        name: row.get(1)?,
        goal: row.get(2)?,
        color: row.get(3)?,
        total_minutes: row.get(4)?,
        start_date: row.get(5)?,
        end_date: row.get(6)?,
        study_weekdays: row.get(7)?,
        archived: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

/// 校验计划自己的内容，返回去掉首尾空格的名称和目标说明；阶段的由 [`stages`] 校验
fn validate(input: &PlanInput) -> AppResult<(&str, &str)> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::invalid("请填写计划名称"));
    }
    if name.chars().count() > MAX_NAME_CHARS {
        return Err(AppError::invalid(format!(
            "计划名称不能超过 {MAX_NAME_CHARS} 个字"
        )));
    }
    let goal = input.goal.trim();
    if goal.chars().count() > MAX_GOAL_CHARS {
        return Err(AppError::invalid(format!(
            "目标说明不能超过 {MAX_GOAL_CHARS} 个字"
        )));
    }
    if !COLORS.contains(&input.color.as_str()) {
        return Err(AppError::invalid("不支持的计划颜色"));
    }
    match input.total_minutes {
        Some(..=0) => return Err(AppError::invalid("总时长必须大于 0")),
        Some(minutes) if minutes > MAX_TOTAL_MINUTES => {
            return Err(AppError::invalid("总时长过大"));
        }
        _ => {}
    }
    if input.study_weekdays == 0 || input.study_weekdays > ALL_WEEKDAYS {
        return Err(AppError::invalid("请至少选择一个学习日"));
    }
    Ok((name, goal))
}

pub fn get(conn: &Connection, id: i64) -> AppResult<Plan> {
    conn.query_row(&format!("{SELECT_PLAN} WHERE id = ?1"), [id], map_plan)
        .optional()?
        .ok_or(AppError::NotFound("该计划"))
}

pub fn list(conn: &Connection, include_archived: bool) -> AppResult<Vec<Plan>> {
    let sql = if include_archived {
        format!("{SELECT_PLAN} ORDER BY archived, start_date, id")
    } else {
        format!("{SELECT_PLAN} WHERE archived = 0 ORDER BY start_date, id")
    };
    let mut stmt = conn.prepare(&sql)?;
    let plans = stmt
        .query_map([], map_plan)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(plans)
}

/// 计划卡片上的柱状图看最近几天
const RECENT_DAYS: i64 = 14;

/// 计划列表 + 各阶段 + 累计学习时长 + 最近 14 天每天学了多久
pub fn list_summaries(
    conn: &Connection,
    ctx: &Ctx,
    include_archived: bool,
) -> AppResult<Vec<PlanSummary>> {
    let recent_days: Vec<NaiveDate> = (0..RECENT_DAYS)
        .rev()
        .map(|back| ctx.today - Duration::days(back))
        .collect();
    let recent = sessions::studied_by_plan_day(conn, ctx, recent_days[0], ctx.today)?;

    list(conn, include_archived)?
        .into_iter()
        .map(|plan| {
            let progress = stages::progress(conn, ctx, plan.id)?;
            let recent_seconds = recent_days
                .iter()
                .map(|date| recent.get(&(plan.id, *date)).copied().unwrap_or(0))
                .collect();
            Ok(PlanSummary {
                plan,
                studied_seconds: progress.studied_seconds,
                stages: progress.stages,
                daily_minutes: progress.daily_minutes,
                recent_seconds,
            })
        })
        .collect()
}

/// 保存后每天多少（`id` 为空是新建）：照样存一遍，看完结果再撤销，所以和真的保存一定对得上
pub fn preview(
    conn: &mut Connection,
    ctx: &Ctx,
    id: Option<i64>,
    input: &PlanInput,
) -> AppResult<AllocationPreview> {
    let tx = conn.transaction()?;
    let id = match id {
        Some(id) => update_in(&tx, ctx, id, input).map(|()| id)?,
        None => create_in(&tx, ctx, input)?,
    };
    stages::reallocate(&tx, ctx, &get(&tx, id)?)
}

/// 新建计划和它的第一个阶段
pub fn create(conn: &mut Connection, ctx: &Ctx, input: &PlanInput) -> AppResult<Plan> {
    let tx = conn.transaction()?;
    let id = create_in(&tx, ctx, input)?;
    tx.commit()?;
    get(conn, id)
}

fn create_in(conn: &Connection, ctx: &Ctx, input: &PlanInput) -> AppResult<i64> {
    let (name, goal) = validate(input)?;
    let Some((stage, start)) = input
        .stage
        .as_ref()
        .and_then(|stage| Some((stage, stage.start.as_ref()?)))
    else {
        return Err(AppError::invalid("请设定从哪天开始"));
    };
    conn.execute(
        "INSERT INTO plans (name, goal, color, total_minutes, start_date, end_date, study_weekdays, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
        params![
            name,
            goal,
            input.color,
            input.total_minutes,
            format_date(parse_date(&start.date)?),
            input.end_date,
            input.study_weekdays,
            ctx.now_ms
        ],
    )?;
    let id = conn.last_insert_rowid();
    stages::save_in(conn, ctx, &get(conn, id)?, None, stage)?;
    Ok(id)
}

/// 编辑计划。学习日变了才重排今天及以后的目标；已有的调整（调入 / 调出）不受影响。
/// 只有一个阶段的计划可以连那个阶段一起改
pub fn update(conn: &mut Connection, ctx: &Ctx, id: i64, input: &PlanInput) -> AppResult<Plan> {
    let tx = conn.transaction()?;
    update_in(&tx, ctx, id, input)?;
    tx.commit()?;
    get(conn, id)
}

fn update_in(conn: &Connection, ctx: &Ctx, id: i64, input: &PlanInput) -> AppResult<()> {
    let (name, goal) = validate(input)?;
    let old = get(conn, id)?;
    if let Some(end) = &input.end_date {
        let days = (parse_date(end)? - parse_date(&old.start_date)?).num_days();
        if days < 0 {
            return Err(AppError::invalid("期限不能早于开始日期"));
        }
        if days > MAX_RANGE_DAYS {
            return Err(AppError::invalid("期限不能超过 10 年"));
        }
    }
    conn.execute(
        "UPDATE plans SET name = ?1, goal = ?2, color = ?3, total_minutes = ?4, end_date = ?5,
                study_weekdays = ?6, updated_at = ?7
         WHERE id = ?8",
        params![
            name,
            goal,
            input.color,
            input.total_minutes,
            input.end_date,
            input.study_weekdays,
            ctx.now_ms,
            id
        ],
    )?;
    if let Some(stage) = &input.stage {
        let [only] = &stages::list(conn, id)?[..] else {
            return Err(AppError::conflict("这个计划已经分了阶段，请到计划里改"));
        };
        stages::save_in(conn, ctx, &get(conn, id)?, Some(only.id), stage)?;
    }
    if old.study_weekdays != input.study_weekdays {
        stages::reallocate(conn, ctx, &get(conn, id)?)?;
    }
    Ok(())
}

pub fn set_archived(conn: &Connection, ctx: &Ctx, id: i64, archived: bool) -> AppResult<Plan> {
    let changed = conn.execute(
        "UPDATE plans SET archived = ?1, updated_at = ?2 WHERE id = ?3",
        params![archived, ctx.now_ms, id],
    )?;
    if changed == 0 {
        return Err(AppError::NotFound("该计划"));
    }
    get(conn, id)
}

/// 最近计时过的未归档计划；从未计时则取第一个未归档计划（快捷键 / 托盘开始计时用）
pub fn last_used(conn: &Connection) -> AppResult<Option<Plan>> {
    let recent = conn
        .query_row(
            &format!(
                "{SELECT_PLAN} WHERE archived = 0 AND id = (
                    SELECT s.plan_id FROM sessions s JOIN plans p ON p.id = s.plan_id
                    WHERE p.archived = 0 ORDER BY s.start_at DESC LIMIT 1)"
            ),
            [],
            map_plan,
        )
        .optional()?;
    match recent {
        Some(plan) => Ok(Some(plan)),
        None => Ok(list(conn, false)?.into_iter().next()),
    }
}

/// 删除计划及其全部阶段、分配、调整和学习记录
pub fn delete(conn: &Connection, id: i64) -> AppResult<()> {
    let changed = conn.execute("DELETE FROM plans WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(AppError::NotFound("该计划"));
    }
    Ok(())
}

#[cfg(test)]
use super::model::{StageEdge, StageInput};

/// 读取某计划的全部基础分配（测试与调试用）
#[cfg(test)]
pub fn base_allocation(conn: &Connection, plan_id: i64) -> Vec<(String, i64)> {
    let mut stmt = conn
        .prepare("SELECT date, base_minutes FROM plan_days WHERE plan_id = ?1 ORDER BY date")
        .unwrap();
    stmt.query_map([plan_id], |row| Ok((row.get(0)?, row.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap()
}

/// 一个阶段的计划：`total_minutes` 分到 `start` ~ `end`
#[cfg(test)]
pub(crate) fn sample_input(total_minutes: i64, start: &str, end: &str) -> PlanInput {
    PlanInput {
        name: "AE".into(),
        goal: String::new(),
        color: "blue".into(),
        total_minutes: None,
        end_date: None,
        study_weekdays: ALL_WEEKDAYS,
        stage: Some(StageInput {
            name: String::new(),
            goal: String::new(),
            estimate_minutes: Some(total_minutes),
            due_date: Some(end.into()),
            start: Some(StageEdge {
                date: start.into(),
                at: None,
            }),
            extend_minutes: None,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::testing::{conn, ctx_at};

    #[test]
    fn summaries_include_last_14_days() {
        let mut conn = conn();
        let plan = create(
            &mut conn,
            &ctx_at("2026-11-01", 9),
            &sample_input(600, "2026-11-01", "2026-11-30"),
        )
        .unwrap();
        // 11 月 1 日在 14 天之外；2 日学 1 小时，15 日（今天）正在计时 30 分钟
        for (date, hours) in [("2026-11-01", 2), ("2026-11-02", 1)] {
            sessions::start(&conn, &ctx_at(date, 9), plan.id).unwrap();
            sessions::stop(&conn, &ctx_at(date, 9 + hours)).unwrap();
        }
        sessions::start(&conn, &ctx_at("2026-11-15", 9), plan.id).unwrap();
        let mut now = ctx_at("2026-11-15", 9);
        now.now_ms += 30 * 60 * 1000;

        let summary = &list_summaries(&conn, &now, false).unwrap()[0];
        let mut expected = vec![0; 14];
        expected[0] = 3600;
        expected[13] = 1800;
        assert_eq!(summary.recent_seconds, expected);
        assert_eq!(summary.studied_seconds, 3 * 3600 + 1800);
    }

    #[test]
    fn create_distributes_total_over_study_days() {
        let mut conn = conn();
        let ctx = ctx_at("2026-11-01", 9);
        let plan = create(
            &mut conn,
            &ctx,
            &sample_input(600, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        let days = base_allocation(&conn, plan.id);
        assert_eq!(days.len(), 10);
        assert!(days.iter().all(|(_, m)| *m == 60));
    }

    #[test]
    fn create_rejects_invalid_input() {
        let mut conn = conn();
        let ctx = ctx_at("2026-11-01", 9);
        let mut input = sample_input(600, "2026-11-10", "2026-11-01");
        assert!(create(&mut conn, &ctx, &input).is_err());
        input = sample_input(0, "2026-11-01", "2026-11-10");
        assert!(create(&mut conn, &ctx, &input).is_err());
        input = sample_input(600, "2026-11-01", "2026-11-10");
        input.name = "   ".into();
        assert!(create(&mut conn, &ctx, &input).is_err());
        // 2026-11-14 / 15 是周末，只勾选周一
        input = sample_input(600, "2026-11-14", "2026-11-15");
        input.study_weekdays = 0b000_0001;
        assert!(create(&mut conn, &ctx, &input).is_err());
    }

    #[test]
    fn update_keeps_past_allocation_and_redistributes_rest() {
        let mut conn = conn();
        let created = create(
            &mut conn,
            &ctx_at("2026-11-01", 9),
            &sample_input(600, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        // 11-06 时把总时长改成 900：前 5 天各 60 分钟保留，剩余 600 分到 11-06 ~ 11-10
        let input = sample_input(900, "2026-11-01", "2026-11-10");
        update(&mut conn, &ctx_at("2026-11-06", 9), created.id, &input).unwrap();
        let days = base_allocation(&conn, created.id);
        let past: i64 = days.iter().take(5).map(|(_, m)| m).sum();
        assert_eq!(past, 300);
        assert!(days.iter().skip(5).all(|(_, m)| *m == 120));
        assert_eq!(days.iter().map(|(_, m)| m).sum::<i64>(), 900);
    }

    #[test]
    fn update_without_allocation_change_keeps_days() {
        let mut conn = conn();
        let created = create(
            &mut conn,
            &ctx_at("2026-11-01", 9),
            &sample_input(601, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        let before = base_allocation(&conn, created.id);
        let mut input = sample_input(601, "2026-11-01", "2026-11-10");
        input.name = "After Effects".into();
        let updated = update(&mut conn, &ctx_at("2026-11-06", 9), created.id, &input).unwrap();
        assert_eq!(updated.name, "After Effects");
        assert_eq!(base_allocation(&conn, created.id), before);
    }

    #[test]
    fn preview_reports_daily_range() {
        let mut conn = conn();
        let ctx = ctx_at("2026-11-01", 9);
        let input = sample_input(1000, "2026-11-01", "2026-11-03");
        let preview = preview(&mut conn, &ctx, None, &input).unwrap();
        // 只是看看，什么都没留下
        assert!(list(&conn, true).unwrap().is_empty());
        assert_eq!(preview.study_day_count, 3);
        assert_eq!(preview.min_daily_minutes, 333);
        assert_eq!(preview.max_daily_minutes, 334);
    }

    #[test]
    fn archive_and_delete() {
        let mut conn = conn();
        let ctx = ctx_at("2026-11-01", 9);
        let plan = create(
            &mut conn,
            &ctx,
            &sample_input(600, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        assert!(set_archived(&conn, &ctx, plan.id, true).unwrap().archived);
        assert!(list(&conn, false).unwrap().is_empty());
        assert_eq!(list(&conn, true).unwrap().len(), 1);
        delete(&conn, plan.id).unwrap();
        assert!(base_allocation(&conn, plan.id).is_empty());
        assert!(matches!(get(&conn, plan.id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn last_used_prefers_most_recent_session() {
        let mut conn = conn();
        let ctx = ctx_at("2026-11-01", 9);
        assert!(last_used(&conn).unwrap().is_none());
        let first = create(
            &mut conn,
            &ctx,
            &sample_input(600, "2026-11-01", "2026-11-10"),
        )
        .unwrap();
        let second = create(
            &mut conn,
            &ctx,
            &sample_input(600, "2026-11-02", "2026-11-10"),
        )
        .unwrap();
        // 没有计时记录时取第一个计划
        assert_eq!(last_used(&conn).unwrap().unwrap().id, first.id);
        crate::domain::sessions::start(&conn, &ctx, second.id).unwrap();
        assert_eq!(last_used(&conn).unwrap().unwrap().id, second.id);
        // 归档后不再选它
        set_archived(&conn, &ctx, second.id, true).unwrap();
        assert_eq!(last_used(&conn).unwrap().unwrap().id, first.id);
    }
}
