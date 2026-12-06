# Quiet Workspace: native verification checkpoint

**Not release sign-off.** On Linux, 96 of the 105 atlas screens passed in light standard, light compact, dark standard and dark compact on their latest recorded attempts. Across the 420 screen/mode combinations, 405 last passed, nine last failed and six were skipped after a shared setup failure. Earlier passes do not override later failures. The counts span the integration runs, not a single all-green run on the final binary.

| Screen | Mode(s) not signed off | What remains to prove |
| --- | --- | --- |
| Worktrees | Dark standard | Selecting the current worktree must show Remove disabled. |
| Git LFS tracking | Light standard | Keep the requested appearance through the check. The corrected native backend showed `*.bin` from `.gitattributes` in the other three modes. |
| Archaeology: lost commits | Dark standard | Verify the result without losing the requested appearance. |
| Create branch | Dark standard | Open the action for the selected published branch. |
| Interactive rebase plan | All four | The annotated-todo parser passes its Rust regression. The rebuilt app did not finish test setup, so Autosquash still needs native UI confirmation. |
| Reset preview | All four on the final attempt | Soft, mixed and hard previews previously passed in dark compact. In another run the History row could not be found between previews; the final isolated retry timed out during setup. No reset was confirmed. |
| Repository Hub list | Light standard | Recheck the action on the linked worktree row. |
| Command log | Dark compact | Reopen the log through the command palette. |
| Keyboard shortcuts | Light compact | Open the shortcut reference through the command palette. |

The setup failures for interactive rebase and reset each left three modes not run. The other seven listed screens each had a single failed mode. Keep these cells open until the actual control and final appearance assertions pass together.

The frontend production build passed, as did 104 affected frontend tests (20 files). The debug native binary built; 10 rebase, seven LFS and six worktree tests passed. These runs cover real repository work in disposable fixtures. GitHub data and the conflict proposal response were synthetic; no real review was posted, model called, or toolchain installed. This is not evidence of Windows or macOS window-manager behavior.

See [the atlas](atlas/index.html) for the design and [native verification instructions](README.md#final-verification--native-application) to reproduce the checks. Raw reports are private and intentionally excluded from the repository.
