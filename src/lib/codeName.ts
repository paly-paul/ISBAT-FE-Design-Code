// A programme or course unit is shown as its code and name together, e.g.
// "BBAIBS22 — Bachelor of Business Administration in International Business - S22"
// (COURSE_PROGRAMME_CODE_NAME_REQUIREMENTS.md). Either half may be missing
// (null or empty when the backend can't resolve it): the other is shown
// alone, and '' when both are missing so the caller can pick its own blank.
// A name that only repeats the code (a fallback upstream) is shown once.
export function codeName(code: string | null | undefined, name: string | null | undefined): string {
  const c = code?.trim() ?? ''
  const n = name?.trim() ?? ''
  if (c && n) return c === n ? c : `${c} — ${n}`
  return c || n
}
