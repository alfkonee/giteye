use std::ffi::OsStr;
use std::process::Command;

/// Background tools must not create a console when launched by the Windows GUI.
pub(crate) fn background_command(program: impl AsRef<OsStr>) -> Command {
    let command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let mut command = command;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
        command
    }
    #[cfg(not(windows))]
    command
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn background_command_has_no_console_and_preserves_output() {
        const CHILD: &str = "GITEYE_BACKGROUND_COMMAND_TEST_CHILD";
        if std::env::var_os(CHILD).is_some() {
            let console = unsafe { windows_sys::Win32::System::Console::GetConsoleWindow() };
            assert!(
                console.is_null(),
                "Background child unexpectedly has a console"
            );
            println!("background stdout");
            eprintln!("background stderr");
            return;
        }

        let output = background_command(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "process::tests::background_command_has_no_console_and_preserves_output",
                "--nocapture",
            ])
            .env(CHILD, "1")
            .output()
            .unwrap();
        let stdout = String::from_utf8_lossy(&output.stdout);
        let stderr = String::from_utf8_lossy(&output.stderr);
        assert!(output.status.success(), "{stdout}\n{stderr}");
        assert!(stdout.contains("background stdout"), "{stdout}");
        assert!(stderr.contains("background stderr"), "{stderr}");
    }
}
