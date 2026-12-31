//! SQLite 连接与表结构迁移。

use std::path::Path;
use std::sync::Mutex;

use rusqlite::Connection;

use crate::error::{AppError, AppResult};

/// 正式版的数据库文件，放在应用数据目录
pub const FILE: &str = "learnis.db";

/// 按顺序排列的迁移脚本；第 n 个脚本执行后 `user_version` 为 n。
/// 只能在末尾追加，已发布的脚本不可修改。
const MIGRATIONS: &[&str] = &[
    include_str!("migrations/0001_init.sql"),
    include_str!("migrations/0002_corrections.sql"),
    include_str!("migrations/0003_session_heartbeat.sql"),
    include_str!("migrations/0004_session_held.sql"),
    include_str!("migrations/0005_stages.sql"),
];

/// 应用唯一的数据库连接。命令之间通过互斥锁串行访问。
pub struct Db(Mutex<Connection>);

impl Db {
    pub fn open(path: &Path) -> AppResult<Self> {
        let mut conn = Connection::open(path)?;
        configure(&conn)?;
        back_up(&conn, path)?;
        migrate(&mut conn)?;
        Ok(Self(Mutex::new(conn)))
    }

    #[cfg(test)]
    pub fn open_in_memory() -> AppResult<Self> {
        Ok(Self(Mutex::new(open_test_connection())))
    }

    /// 取得连接执行操作（同一时间只有一个操作持有连接）
    pub fn with<T>(&self, f: impl FnOnce(&mut Connection) -> AppResult<T>) -> AppResult<T> {
        let mut conn = self
            .0
            .lock()
            .map_err(|_| AppError::Internal("数据库连接锁已损坏".into()))?;
        f(&mut conn)
    }
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.pragma_update(None, "journal_mode", "WAL")?;
    conn.pragma_update(None, "synchronous", "NORMAL")?;
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.busy_timeout(std::time::Duration::from_secs(5))?;
    Ok(())
}

/// 测试用：已完成配置和迁移的内存数据库
#[cfg(test)]
pub fn open_test_connection() -> Connection {
    let mut conn = Connection::open_in_memory().expect("打开内存数据库失败");
    configure(&conn).expect("配置数据库失败");
    migrate(&mut conn).expect("迁移失败");
    conn
}

/// 升级表结构之前，把数据库另存一份到旁边（`learnis-backup-4.db`，4 是升级前的表结构版本）。
/// 升级以后旧版程序打不开，要退回去只能靠它，所以存不下来就不升级。
fn back_up(conn: &Connection, path: &Path) -> AppResult<()> {
    let version = version(conn)?;
    if !(1..MIGRATIONS.len() as i64).contains(&version) {
        return Ok(());
    }
    let name = path.file_stem().unwrap_or_default().to_string_lossy();
    let backup = path.with_file_name(format!("{name}-backup-{version}.db"));
    let saved = (|| -> Result<(), Box<dyn std::error::Error>> {
        // 上次升级到一半没成的话会留下同名的，数据以现在的为准
        if backup.exists() {
            std::fs::remove_file(&backup)?;
        }
        conn.execute("VACUUM INTO ?1", [backup.to_string_lossy()])?;
        Ok(())
    })();
    saved.map_err(|err| {
        AppError::Internal(format!(
            "升级前没能备份数据，先不升级，原来的数据没有动。请检查磁盘空间后重新打开（{err}）"
        ))
    })
}

fn version(conn: &Connection) -> AppResult<i64> {
    Ok(conn.pragma_query_value(None, "user_version", |row| row.get(0))?)
}

/// 依次执行尚未执行的迁移脚本，每个脚本一个事务
pub fn migrate(conn: &mut Connection) -> AppResult<()> {
    let current = version(conn)?;
    let latest = MIGRATIONS.len() as i64;
    if current > latest {
        return Err(AppError::Internal(format!(
            "数据库版本（{current}）比当前程序支持的版本（{latest}）新，请升级 Learnis"
        )));
    }
    for (index, sql) in MIGRATIONS.iter().enumerate().skip(current as usize) {
        let tx = conn.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", (index + 1) as i64)?;
        tx.commit()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    /// 迁移后版本号等于脚本数量，且可以重复执行
    fn migrations_are_idempotent() {
        let mut conn = Connection::open_in_memory().unwrap();
        migrate(&mut conn).unwrap();
        migrate(&mut conn).unwrap();
        assert_eq!(version(&conn).unwrap(), MIGRATIONS.len() as i64);
    }

    #[test]
    /// 加「按住了多久」之前的记录，升级后按没按住过算
    fn old_sessions_have_no_held_time() {
        let mut conn = Connection::open_in_memory().unwrap();
        for sql in &MIGRATIONS[..3] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 3).unwrap();
        conn.execute_batch(
            "INSERT INTO plans (name, total_minutes, start_date, end_date, study_weekdays, created_at, updated_at)
             VALUES ('AE', 600, '2026-01-01', '2026-01-31', 127, 0, 0);
             INSERT INTO sessions (plan_id, start_at, end_at, source, created_at, updated_at)
             VALUES (1, 10, 20, 'timer', 0, 0);",
        )
        .unwrap();
        migrate(&mut conn).unwrap();
        let row: (i64, i64, i64) = conn
            .query_row(
                "SELECT start_at, end_at, held_ms FROM sessions",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(row, (10, 20, 0));
    }

    /// 分阶段之前的计划整个变成第一个阶段，学习记录和每日目标一条不少
    #[test]
    fn old_plans_become_their_first_stage() {
        let mut conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        for sql in &MIGRATIONS[..4] {
            conn.execute_batch(sql).unwrap();
        }
        conn.pragma_update(None, "user_version", 4).unwrap();
        conn.execute_batch(
            "INSERT INTO plans (name, goal, total_minutes, start_date, end_date, study_weekdays, created_at, updated_at)
             VALUES ('AE', '做完短片', 600, '2026-01-01', '2026-01-31', 127, 0, 0);
             INSERT INTO plan_days (plan_id, date, base_minutes) VALUES (1, '2026-01-01', 20);
             INSERT INTO sessions (plan_id, start_at, end_at, source, created_at, updated_at)
             VALUES (1, 10, 20, 'timer', 0, 0);",
        )
        .unwrap();
        migrate(&mut conn).unwrap();
        let count = |sql: &str| conn.query_row(sql, [], |row| row.get::<_, i64>(0)).unwrap();
        assert_eq!(count("SELECT COUNT(*) FROM sessions"), 1);
        assert_eq!(count("SELECT COUNT(*) FROM plan_days"), 1);
        assert_eq!(
            count(
                "SELECT COUNT(*) FROM stages WHERE plan_id = 1 AND goal = '做完短片'
                 AND estimate_minutes = 600 AND start_date = '2026-01-01' AND due_date = '2026-01-31'
                 AND start_at IS NULL AND end_date IS NULL"
            ),
            1
        );
        assert_eq!(
            count(
                "SELECT COUNT(*) FROM plans WHERE goal = '' AND total_minutes IS NULL AND end_date IS NULL"
            ),
            1
        );
    }

    /// 升级前另存一份旧的，打开它还是旧的表结构；新建的库和已经升级过的不用存
    #[test]
    fn upgrading_leaves_a_backup() {
        let dir = std::env::temp_dir().join(format!("learnis-backup-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let (path, backup) = (dir.join("test.db"), dir.join("test-backup-4.db"));
        {
            let conn = Connection::open(&path).unwrap();
            for sql in &MIGRATIONS[..4] {
                conn.execute_batch(sql).unwrap();
            }
            conn.pragma_update(None, "user_version", 4).unwrap();
        }
        std::fs::write(&backup, "上次留下的").unwrap();
        Db::open(&path).unwrap();
        assert_eq!(version(&Connection::open(&backup).unwrap()).unwrap(), 4);

        std::fs::remove_file(&backup).unwrap();
        Db::open(&path).unwrap();
        assert!(!backup.exists());
        for file in [&path, &dir.join("test.db-wal"), &dir.join("test.db-shm")] {
            let _ = std::fs::remove_file(file);
        }
        let _ = std::fs::remove_dir(&dir);
    }

    #[test]
    /// 同一时间只能有一个正在进行的计时
    fn only_one_running_session_allowed() {
        let db = Db::open_in_memory().unwrap();
        db.with(|conn| {
            conn.execute(
                "INSERT INTO plans (name, total_minutes, start_date, end_date, study_weekdays, created_at, updated_at)
                 VALUES ('AE', 600, '2026-01-01', '2026-01-31', 127, 0, 0)",
                [],
            )?;
            conn.execute(
                "INSERT INTO sessions (plan_id, start_at, source, created_at, updated_at) VALUES (1, 1000, 'timer', 0, 0)",
                [],
            )?;
            let second = conn.execute(
                "INSERT INTO sessions (plan_id, start_at, source, created_at, updated_at) VALUES (1, 2000, 'timer', 0, 0)",
                [],
            );
            assert!(second.is_err());
            // 已结束的记录不受限制
            conn.execute(
                "INSERT INTO sessions (plan_id, start_at, end_at, source, created_at, updated_at) VALUES (1, 10, 20, 'manual', 0, 0)",
                [],
            )?;
            Ok(())
        })
        .unwrap();
    }
}
