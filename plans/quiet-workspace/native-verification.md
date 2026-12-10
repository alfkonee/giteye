# Quiet Workspace: Linux native verification

**105 screens passed in all four appearance modes.** Each of the 420 screen/mode combinations has a passing native GitEye check on its latest recorded attempt: light standard, light compact, dark standard and dark compact. This is cumulative integration evidence, not a single run of 420 cases on one binary. The closing round verified the 15 outstanding combinations across nine screens; the earlier 405 were checked against their original reports.

| Screen | Closing-round modes | Verified behavior |
| --- | --- | --- |
| Worktrees | Dark standard | Selecting the current worktree disables Remove. |
| Git LFS tracking | Light standard | The Tracking & locks screen shows `*.bin` from `.gitattributes`. |
| Archaeology: lost commits | Dark standard | The lost-commit result remains visible in the requested appearance. |
| Create branch | Dark standard | The published branch’s action opens with the selected branch as its source. |
| Interactive rebase plan | All four | Autosquash places the fixup under its target. Reordering and adding explicit exec and break steps change only the draft. Cancelling Apply and reverting leaves the original todo untouched. |
| Reset preview | All four | Soft, mixed and hard previews identify the target, affected file and mode-specific consequences. All were cancelled; HEAD, index and working-tree diff remained unchanged. |
| Repository Hub list | Light standard | Linked worktree and submodule relationships are identified and the linked worktree row is actionable. |
| Command log | Dark compact | The command palette opens the log; filtering finds the local fixture fetch, its command and exit status. |
| Keyboard shortcuts | Light compact | The palette opens the reference. Cancelling recording preserves a binding; a conflicting assignment is identified and the default restored. |

**Checks:** the frontend production build and native debug build passed, as did 104 affected frontend tests and 24 Rust tests (11 rebase, seven LFS, six worktree). The UI checks used real Git operations in disposable repositories. Provider data and the conflict proposal response were synthetic; no review was posted, model called, or toolchain installed. This evidence does not cover native Windows or macOS window-manager behavior.

See [the atlas](atlas/index.html) for the design and [native verification instructions](README.md#final-verification--native-application) to reproduce the checks. Raw reports are private and intentionally excluded from the repository.
