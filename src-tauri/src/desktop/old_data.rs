//! 换了应用标识以后，让新版接上旧标识的数据（#141）。
//!
//! 系统按应用标识给程序分文件夹：学习数据在一处，网页存储（主题）和日志在另一处。标识里的用户名换过，
//! 新版第一次启动时把旧文件夹整个改成新名字，不复制、不改内容，数据库旁边的 `-wal` 也跟着过去。
//! 旧名字不写在代码里，按标识的样子找：只有用户名那一段不同、里面又有数据库的就是。

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};
use std::{fs, io, thread};

use tauri::{AppHandle, Manager, Runtime};

use super::startup;
use crate::{db, platform};

/// 文件夹被占用时最多等多久：刚更新完，旧版的网页进程可能还没退干净
const PATIENCE: Duration = Duration::from_secs(3);

/// 找到旧标识的数据就接过来，返回要记进日志的话；没有旧数据时为空。
/// 要在写日志、打开数据库、建窗口之前调用，它们会先把新文件夹建出来。
/// 接不过来时提示并退出：往下走会新建一个空数据库，看起来像记录全没了
pub fn take_over<R: Runtime>(app: &AppHandle<R>) -> Option<&'static str> {
    if !startup::is_official(&app.config().identifier, cfg!(debug_assertions)) {
        return None;
    }
    let data = app.path().app_data_dir().ok()?;
    let local = app.path().app_local_data_dir().ok()?;
    move_in(&data, &local, PATIENCE).unwrap_or_else(|reason| {
        platform::show_error(&reason);
        std::process::exit(1)
    })
}

/// `data`、`local` 是新标识的两个文件夹
fn move_in(data: &Path, local: &Path, patience: Duration) -> Result<Option<&'static str>, String> {
    if data.join(db::FILE).exists() {
        return Ok(None);
    }
    let found = old_folders(data).map_err(|err| format!("读取数据文件夹失败：{err}"))?;
    let old = match found.as_slice() {
        [] => return Ok(None),
        [old] => old,
        many => {
            let list: Vec<_> = many.iter().map(|dir| dir.display().to_string()).collect();
            return Err(format!(
                "找到不止一份旧的学习数据，不知道该用哪一份。\n\n\
                 请把不用的文件夹移到别处，再打开 Learnis：\n{}",
                list.join("\n")
            ));
        }
    };
    rename(old, data, patience).map_err(|err| {
        format!(
            "旧版的学习数据还没接过来，它们都还在，没有改动。\n\n\
             请先退出正在运行的旧版 Learnis，再重新打开。\n\n\
             位置：{}\n原因：{err}",
            old.display()
        )
    })?;

    let old_local = local.with_file_name(old.file_name().unwrap_or_default());
    if old_local.is_dir() && rename(&old_local, local, patience).is_err() {
        return Ok(Some(
            "已接上旧标识的学习数据，网页存储和日志被占用，没接过来",
        ));
    }
    Ok(Some("已接上旧标识的数据"))
}

/// 和 `new` 放在一起、只有用户名不同、里面有数据库的文件夹
fn old_folders(new: &Path) -> io::Result<Vec<PathBuf>> {
    let (Some(parent), Some(name)) = (new.parent(), new.file_name()) else {
        return Ok(Vec::new());
    };
    let mut found = Vec::new();
    for entry in fs::read_dir(parent)? {
        let path = entry?.path();
        if path
            .file_name()
            .is_some_and(|old| only_user_differs(old, name))
            && path.join(db::FILE).is_file()
        {
            found.push(path);
        }
    }
    Ok(found)
}

/// 两个标识是不是只有用户名（`io.github.用户名.learnis` 的第三段）不同
fn only_user_differs(a: &OsStr, b: &OsStr) -> bool {
    let (Some(a), Some(b)) = (a.to_str(), b.to_str()) else {
        return false;
    };
    let (a, b): (Vec<_>, Vec<_>) = (a.split('.').collect(), b.split('.').collect());
    a.len() == b.len()
        && a != b
        && a.iter()
            .zip(&b)
            .enumerate()
            .all(|(index, (a, b))| index == 2 || a == b)
}

/// 给文件夹改名，被占用就等一等再试
fn rename(from: &Path, to: &Path, patience: Duration) -> io::Result<()> {
    // 新名字已经有个空文件夹时先去掉；里面有东西的删不掉，改名会失败
    let _ = fs::remove_dir(to);
    let start = Instant::now();
    loop {
        match fs::rename(from, to) {
            Err(_) if start.elapsed() < patience => thread::sleep(Duration::from_millis(100)),
            result => return result,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const OLD: &str = "io.github.before.learnis";
    const NEW: &str = "io.github.after.learnis";

    /// 临时的一对「数据」「本地」目录，用完删掉
    struct Roots(PathBuf);

    impl Roots {
        fn new(test: &str) -> Self {
            let name = format!("learnis-old-data-{}-{test}", std::process::id());
            let roots = Self(std::env::temp_dir().join(name));
            for side in ["data", "local"] {
                fs::create_dir_all(roots.0.join(side)).unwrap();
            }
            roots
        }

        fn data(&self, id: &str) -> PathBuf {
            self.0.join("data").join(id)
        }

        fn local(&self, id: &str) -> PathBuf {
            self.0.join("local").join(id)
        }

        fn put(&self, file: PathBuf) {
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(&file, file.file_name().unwrap().to_str().unwrap()).unwrap();
        }

        fn move_in(&self) -> Result<Option<&'static str>, String> {
            move_in(&self.data(NEW), &self.local(NEW), Duration::ZERO)
        }
    }

    impl Drop for Roots {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn first_start_takes_both_folders_over() {
        let roots = Roots::new("both");
        roots.put(roots.data(OLD).join("learnis.db"));
        roots.put(roots.data(OLD).join("learnis.db-wal"));
        roots.put(roots.local(OLD).join("logs").join("learnis.log"));

        assert_eq!(roots.move_in(), Ok(Some("已接上旧标识的数据")));
        let wal = fs::read_to_string(roots.data(NEW).join("learnis.db-wal"));
        assert_eq!(wal.unwrap(), "learnis.db-wal");
        assert!(roots.data(NEW).join("learnis.db").is_file());
        assert!(roots.local(NEW).join("logs").join("learnis.log").is_file());
        assert!(!roots.data(OLD).exists());
        assert!(!roots.local(OLD).exists());
        // 以后每次启动都不再动
        assert_eq!(roots.move_in(), Ok(None));
    }

    #[test]
    fn a_fresh_install_has_nothing_to_take_over() {
        let roots = Roots::new("fresh");
        assert_eq!(roots.move_in(), Ok(None));
        assert!(!roots.data(NEW).exists());
    }

    #[test]
    fn data_already_in_use_is_never_replaced() {
        let roots = Roots::new("in-use");
        roots.put(roots.data(OLD).join("learnis.db"));
        fs::create_dir_all(roots.data(NEW)).unwrap();
        fs::write(roots.data(NEW).join("learnis.db"), "current").unwrap();

        assert_eq!(roots.move_in(), Ok(None));
        let current = fs::read_to_string(roots.data(NEW).join("learnis.db"));
        assert_eq!(current.unwrap(), "current");
        assert!(roots.data(OLD).join("learnis.db").is_file());
    }

    #[test]
    fn other_folders_are_left_alone() {
        let roots = Roots::new("others");
        for id in [
            "io.github.before.learnis.devtest",
            "io.github.before.another",
            "com.github.before.learnis",
        ] {
            roots.put(roots.data(id).join("learnis.db"));
        }
        // 名字对得上，但里面没有数据库
        roots.put(roots.data(OLD).join("learnis-dev.db"));

        assert_eq!(roots.move_in(), Ok(None));
        assert!(roots.data(OLD).join("learnis-dev.db").is_file());
    }

    #[test]
    fn an_empty_new_folder_does_not_get_in_the_way() {
        let roots = Roots::new("empty");
        roots.put(roots.data(OLD).join("learnis.db"));
        fs::create_dir_all(roots.data(NEW)).unwrap();

        assert!(roots.move_in().unwrap().is_some());
        assert!(roots.data(NEW).join("learnis.db").is_file());
    }

    #[test]
    fn failing_to_move_keeps_the_old_data_and_reports() {
        let roots = Roots::new("blocked");
        roots.put(roots.data(OLD).join("learnis.db"));
        roots.put(roots.data(NEW).join("something-else"));

        assert!(roots.move_in().unwrap_err().contains(OLD));
        assert!(roots.data(OLD).join("learnis.db").is_file());
        assert!(!roots.data(NEW).join("learnis.db").exists());
    }

    #[test]
    fn two_old_copies_are_not_guessed_between() {
        let roots = Roots::new("two");
        let other = "io.github.earlier.learnis";
        roots.put(roots.data(OLD).join("learnis.db"));
        roots.put(roots.data(other).join("learnis.db"));

        let reason = roots.move_in().unwrap_err();
        assert!(reason.contains(OLD) && reason.contains(other));
        assert!(roots.data(OLD).join("learnis.db").is_file());
        assert!(!roots.data(NEW).exists());
    }
}
