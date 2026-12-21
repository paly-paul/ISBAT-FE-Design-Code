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

// A full page load the app starts on purpose (sign-out after "Discard",
// session-expired redirect, a file download through location.href) must not
// trip the browser's own "Leave site?" prompt that an unsaved form arms for
// reload / tab close. Call this just before it; it lasts a moment, so a
// download that leaves the page in place doesn't disarm the prompt for good.
let unloadAllowedUntil = 0

export function allowUnload(): void {
  unloadAllowedUntil = Date.now() + 2000
}

export function isUnloadAllowed(): boolean {
  return Date.now() < unloadAllowedUntil
}

// Runs `run` (a router.push, sign-out, …) now, or after the newest
// registered form's "Discard" when it has unsaved input.
export function guardLeave(run: () => void, action: LeaveAction = 'leave'): void {
  const guard = guards[guards.length - 1]
  if (guard) guard(run, action)
  else run()
}
