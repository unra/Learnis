//! 时间线：计划从开始到今天每天学了多久、归哪个阶段，以及重新划分过去的时间（#143）。
//!
//! 重新划分只换归属，学习记录和每天的目标都不动。

use std::collections::HashSet;

use chrono::NaiveDate;
use chrono_tz::Tz;
use rusqlite::Connection;

use super::Ctx;
use super::model::{Stage, StagePiece, StageSummary, Timeline, TimelineDay, TimelinePart};
use super::stages::{History, MINUTE_MS, end_edge, name_of, put, start_edge, start_ms, started};
use crate::error::{AppError, AppResult};
use crate::time::{date_of, day_start_ms, format_date, next_day};

/// 时间线。传入 `pieces` 时是按它划分以后的样子，不保存
pub fn get(
    conn: &mut Connection,
    ctx: &Ctx,
    plan_id: i64,
    pieces: Option<&[StagePiece]>,
) -> AppResult<Timeline> {
    let tx = conn.transaction()?;
    if let Some(pieces) = pieces {
        divide_in(&tx, ctx, plan_id, pieces)?;
    }
    let started = started(&tx, ctx, plan_id)?;
    let history = History::load(&tx, ctx, plan_id)?;

    let mut days = Vec::new();
    let mut date = match started.first() {
        Some((_, (from, _))) => date_of(*from, ctx.tz),
        None => next_day(ctx.today),
    };
    while date <= ctx.today {
        days.push(timeline_day(&history, &started, date));
        date = next_day(date);
    }
    let longest_break = longest_break(&started, &days, ctx.tz);
    Ok(Timeline {
        stages: started
            .into_iter()
            .map(|(stage, span)| StageSummary {
                stage,
                studied_seconds: history.studied_ms(span) / 1000,
            })
            .collect(),
        days,
        longest_break,
    })
}

fn timeline_day(
    history: &History,
    started: &[(Stage, (i64, i64))],
    date: NaiveDate,
) -> TimelineDay {
    let from = day_start_ms(date, history.tz);
    let to = day_start_ms(next_day(date), history.tz);
    let mut rest = history.studied_ms((from, to)) / 1000;
    let mut parts = Vec::new();
    for (index, (_, span)) in started.iter().enumerate() {
        let part = (from.max(span.0), to.min(span.1));
        if part.0 >= part.1 {
            continue;
        }
        let seconds = history.studied_ms(part) / 1000;
        rest -= seconds;
        if seconds > 0 {
            parts.push(TimelinePart {
                stage: Some(index),
                seconds,
            });
        }
    }
    // 每段各舍掉不到一秒，凑出来的零头不算
    if rest > started.len() as i64 {
        parts.push(TimelinePart {
            stage: None,
            seconds: rest,
        });
    }
    let cuts = history
        .sessions
        .iter()
        .filter(|(start, end, _)| (from..to).contains(start) && end - start >= MINUTE_MS)
        .filter(|(start, _, _)| history.studied_ms((from, *start)) >= MINUTE_MS)
        .map(|(start, _, _)| *start)
        .collect();
    TimelineDay {
        date: format_date(date),
        target_minutes: history.base.get(&date).copied().unwrap_or(0),
        parts,
        cuts,
    }
}

/// 同一个阶段里停得最久的那次之后，再开始学的那天
fn longest_break(started: &[(Stage, (i64, i64))], days: &[TimelineDay], tz: Tz) -> Option<String> {
    let first = date_of(started.first()?.1.0, tz);
    let mut best = (0, None);
    for (_, (from, to)) in started {
        let index = |at: i64| (date_of(at, tz) - first).num_days() as usize;
        let end = if *to == i64::MAX {
            days.len()
        } else {
            days.len().min(index(to - 1) + 1)
        };
        let mut last = None;
        for (i, day) in days.iter().enumerate().take(end).skip(index(*from)) {
            if day.parts.iter().map(|part| part.seconds).sum::<i64>() < 60 {
                continue;
            }
            if let Some(gap) = last.map(|last| i - last)
                && gap > best.0
            {
                best = (gap, Some(day.date.clone()));
            }
            last = Some(i);
        }
    }
    best.1
}

/// 重新划分过去的时间：挪分界、再分一段、并进上一段。学习记录和每天的目标都不动
pub fn divide(
    conn: &mut Connection,
    ctx: &Ctx,
    plan_id: i64,
    pieces: &[StagePiece],
) -> AppResult<()> {
    let tx = conn.transaction()?;
    divide_in(&tx, ctx, plan_id, pieces)?;
    tx.commit()?;
    Ok(())
}

fn divide_in(conn: &Connection, ctx: &Ctx, plan_id: i64, pieces: &[StagePiece]) -> AppResult<()> {
    let tz = ctx.tz;
    let old = started(conn, ctx, plan_id)?;
    let starts = pieces
        .iter()
        .map(|piece| start_ms(&piece.start, tz))
        .collect::<AppResult<Vec<_>>>()?;
    let (Some((_, first)), Some((_, last))) = (old.first(), old.last()) else {
        return Err(AppError::NotFound("可以调整的阶段"));
    };
    let mut known: HashSet<i64> = old.iter().map(|(stage, _)| stage.id).collect();
    if pieces
        .iter()
        .filter_map(|p| p.id)
        .any(|id| !known.remove(&id))
    {
        return Err(AppError::conflict("阶段刚刚变过，请重新调整"));
    }
    let limit = last.1.min(day_start_ms(next_day(ctx.today), tz));
    if starts.first() != Some(&first.0)
        || starts.windows(2).any(|pair| pair[0] >= pair[1])
        || starts.iter().skip(1).any(|start| *start >= limit)
    {
        return Err(AppError::invalid(
            "每一段都要从上一段之后开始，也不能晚于今天",
        ));
    }

    // 两头：没挪过的分界照旧（两个阶段之间原来可以有空档），挪过的接着下一段
    let mut spans = Vec::new();
    for (index, &from) in starts.iter().enumerate() {
        let to = match starts.get(index + 1) {
            None => last.1,
            Some(next) => old
                .windows(2)
                .find(|pair| pair[1].1.0 == *next)
                .map(|pair| pair[0].1.1)
                .filter(|end| *end > from)
                .unwrap_or(*next),
        };
        spans.push((from, to));
    }

    let history = History::load(conn, ctx, plan_id)?;
    let estimates = share_estimates(&history, &old, pieces, &spans);

    // 先删掉并进别人的，再从前往后写：做完的先写上结束，同一时刻才不会有两个进行中的
    for id in known {
        conn.execute("DELETE FROM stages WHERE id = ?1", [id])?;
    }
    for (index, (piece, &(from, to))) in pieces.iter().zip(&spans).enumerate() {
        let before = old.iter().find(|(stage, _)| Some(stage.id) == piece.id);
        let (estimate, first_estimate) = estimates[index];
        let start = start_edge(from, tz);
        let due = match old.iter().find(|(_, span)| span.1 == to) {
            // 到期以后才分出来的这一段，原来的期限已经过了
            Some((stage, _)) => stage.due_date.clone().filter(|due| *due >= start.date),
            None => Some(end_edge(to, tz).date),
        };
        put(
            conn,
            ctx,
            &Stage {
                id: piece.id.unwrap_or(0),
                plan_id,
                name: name_of(&piece.name, index)?,
                goal: before.map_or(String::new(), |(stage, _)| stage.goal.clone()),
                estimate_minutes: estimate,
                first_estimate_minutes: first_estimate,
                due_date: due,
                start: Some(start),
                end: (to != i64::MAX).then(|| end_edge(to, tz)),
            },
        )?;
    }
    Ok(())
}

/// 重新划分以后各段的预估、最初的预估。没动过的分界把整条时间线隔成几块，每块各自分：
/// 块里原来的预估加在一起，前面几段拿自己那几天排过的目标，剩下的归最后一段。
/// 只是挪了分界、预估又是自己填的（和排过的对不上）或者没设，就不动它
fn share_estimates(
    history: &History,
    old: &[(Stage, (i64, i64))],
    pieces: &[StagePiece],
    spans: &[(i64, i64)],
) -> Vec<(Option<i64>, Option<i64>)> {
    let fixed: HashSet<i64> = old
        .iter()
        .map(|(_, span)| span.0)
        .filter(|start| spans.iter().any(|span| span.0 == *start))
        .collect();
    let mut result = Vec::new();
    let mut start = 0;
    while start < pieces.len() {
        let len = 1 + spans[start + 1..]
            .iter()
            .take_while(|span| !fixed.contains(&span.0))
            .count();
        let end = start + len;
        let block_end = spans.get(end).map_or(i64::MAX, |span| span.0);
        let was: Vec<_> = old
            .iter()
            .filter(|(_, span)| (spans[start].0..block_end).contains(&span.0))
            .collect();

        let same = was.len() == len
            && (len == 1
                || was
                    .iter()
                    .zip(&pieces[start..end])
                    .all(|((stage, _), piece)| Some(stage.id) == piece.id));
        let own = was.split_last().is_some_and(|((last, _), rest)| {
            last.estimate_minutes.is_none()
                || rest
                    .iter()
                    .any(|(stage, span)| stage.estimate_minutes != Some(history.allotted_in(*span)))
        });
        if same && (len == 1 || own) {
            result.extend(
                was.iter()
                    .map(|(stage, _)| (stage.estimate_minutes, stage.first_estimate_minutes)),
            );
        } else {
            let known: Vec<i64> = was.iter().filter_map(|(s, _)| s.estimate_minutes).collect();
            let mut left: i64 = known.iter().sum();
            for span in &spans[start..end - 1] {
                let share = left.min(history.allotted_in(*span));
                left -= share;
                result.push(((share > 0).then_some(share), None));
            }
            result.push(((left > 0).then_some(left), None));
        }
        start = end;
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::model::StageEdge;
    use crate::domain::plans::base_allocation;
    use crate::domain::stages::tests::{at, day, estimates, hours, input, setup, study};
    use crate::domain::stages::{current, list, save};
    use crate::domain::testing::{ctx_at, ms_at};

    fn piece(id: Option<i64>, start: StageEdge) -> StagePiece {
        StagePiece {
            id,
            name: String::new(),
            start,
        }
    }

    #[test]
    fn dividing_only_changes_who_owns_the_time() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        for date in ["2026-11-01", "2026-11-02", "2026-11-06"] {
            study(&conn, plan, date, 9, 11);
        }
        let ctx = ctx_at("2026-11-12", 9);
        let before = base_allocation(&conn, plan);
        let whole = get(&mut conn, &ctx, plan, None).unwrap();
        assert_eq!(whole.days.len(), 12);
        assert_eq!(whole.longest_break.as_deref(), Some("2026-11-06"));

        let pieces = [
            piece(Some(id), day("2026-11-01")),
            piece(None, day("2026-11-06")),
        ];
        let look = get(&mut conn, &ctx, plan, Some(&pieces)).unwrap();
        assert_eq!(look.stages[0].studied_seconds, 4 * 3600);
        assert_eq!(look.days[5].parts[0].stage, Some(1));
        assert_eq!(list(&conn, plan).unwrap().len(), 1);

        divide(&mut conn, &ctx, plan, &pieces).unwrap();
        assert_eq!(hours(&conn, plan), [4, 2]);
        // 前 5 天排过 300 分钟，剩下的归后一段；每天的目标不动
        assert_eq!(estimates(&conn, plan), [Some(300), Some(300)]);
        assert_eq!(base_allocation(&conn, plan), before);
        let stages = list(&conn, plan).unwrap();
        assert_eq!(stages[0].end, Some(day("2026-11-05")));
        assert_eq!(stages[0].due_date.as_deref(), Some("2026-11-05"));
        assert_eq!(stages[1].name, "第 2 阶段");
        assert_eq!(stages[1].due_date.as_deref(), Some("2026-11-10"));

        // 挪分界，预估跟着重新分
        let ids: Vec<_> = stages.iter().map(|stage| Some(stage.id)).collect();
        let moved = [
            piece(ids[0], day("2026-11-01")),
            piece(ids[1], day("2026-11-02")),
        ];
        divide(&mut conn, &ctx, plan, &moved).unwrap();
        assert_eq!(hours(&conn, plan), [2, 4]);
        assert_eq!(estimates(&conn, plan), [Some(60), Some(540)]);

        // 自己填过预估的不跟着变
        save(&mut conn, &ctx, plan, ids[0], &input(Some(45), None, None)).unwrap();
        divide(&mut conn, &ctx, plan, &pieces_of(&ids, "2026-11-06")).unwrap();
        assert_eq!(estimates(&conn, plan), [Some(45), Some(540)]);

        // 并回去：时间和预估加在一起
        divide(&mut conn, &ctx, plan, &pieces[..1]).unwrap();
        assert_eq!(hours(&conn, plan), [6]);
        assert_eq!(estimates(&conn, plan), [Some(585)]);
        assert!(current(&conn, plan).unwrap().is_some());
        assert_eq!(base_allocation(&conn, plan), before);
    }

    fn pieces_of(ids: &[Option<i64>], second: &str) -> Vec<StagePiece> {
        vec![piece(ids[0], day("2026-11-01")), piece(ids[1], day(second))]
    }

    #[test]
    fn a_day_can_be_cut_at_a_later_session() {
        let (mut conn, plan) = setup();
        let id = list(&conn, plan).unwrap()[0].id;
        study(&conn, plan, "2026-11-03", 9, 11);
        study(&conn, plan, "2026-11-03", 14, 15);
        let ctx = ctx_at("2026-11-04", 9);
        let whole = get(&mut conn, &ctx, plan, None).unwrap();
        // 当天第一条前面没学过，从它切开等于整天
        assert_eq!(whole.days[2].cuts, [ms_at("2026-11-03", 14)]);
        let pieces = [
            piece(Some(id), day("2026-11-01")),
            piece(None, at("2026-11-03", 14)),
        ];
        let look = get(&mut conn, &ctx, plan, Some(&pieces)).unwrap();
        let seconds = |part: &TimelinePart| (part.stage, part.seconds / 3600);
        let parts: Vec<_> = look.days[2].parts.iter().map(seconds).collect();
        assert_eq!(parts, [(Some(0), 2), (Some(1), 1)]);
    }

    #[test]
    fn dividing_rejects_bad_pieces() {
        let (mut conn, plan) = setup();
        let id = Some(list(&conn, plan).unwrap()[0].id);
        let ctx = ctx_at("2026-11-05", 9);
        let first = || piece(id, day("2026-11-01"));
        let bad = [
            vec![],
            vec![piece(id, day("2026-11-02"))],
            vec![first(), piece(None, day("2026-11-01"))],
            vec![first(), piece(None, day("2026-11-06"))],
            vec![first(), piece(id, day("2026-11-03"))],
            vec![first(), piece(Some(99), day("2026-11-03"))],
        ];
        for pieces in bad {
            assert!(
                divide(&mut conn, &ctx, plan, &pieces).is_err(),
                "{pieces:?}"
            );
        }
        assert_eq!(list(&conn, plan).unwrap().len(), 1);
    }
}
