// Lets the app shell (sidebar, header) ask before leaving a page
// whose form has unsaved input. A form registers itself here, through
// useUnsavedChangesGuard, only while it has unsaved input; the shell sends
// its navigation through guardLeave, which hands it to that form's
// "Discard changes?" dialog, or runs it at once when nothing is registered.

export type LeaveAction = 'leave' | 'signout'
type LeaveGuard = (run: () => void, action: LeaveAction) => void

const guards: LeaveGuard[] = []

export function registerLeaveGuard(guard: LeaveGuard): () => void {
  guards.push(guard)
  return () => {
    const i = guards.lastIndexOf(guard)
    if (i >= 0) guards.splice(i, 1)
  }
}

export function hasLeaveGuard(): boolean {
  return guards.length > 0
}

// Runs `run` (a router.push, sign-out, …) now, or after the newest
// registered form's "Discard" when it has unsaved input.
export function guardLeave(run: () => void, action: LeaveAction = 'leave'): void {
  const guard = guards[guards.length - 1]
  if (guard) guard(run, action)
  else run()
}
