//! 系统对话框。

use windows::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MB_SETFOREGROUND, MessageBoxW};
use windows::core::{HSTRING, w};

/// 还没有窗口就出了错时用：弹一个系统对话框，用户点了确定才返回
pub fn show_error(text: &str) {
    // SAFETY：不挂在别的窗口上，文字在调用期间有效
    unsafe {
        MessageBoxW(
            None,
            &HSTRING::from(text),
            w!("Learnis"),
            MB_OK | MB_ICONERROR | MB_SETFOREGROUND,
        );
    }
}
