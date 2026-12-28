import { AuthError } from '@/lib/api/client'

// The server's own words for a failure, or null when it gave none: with no
// readable body, AuthError's message is just its code ("unknown").
export function readableError(err: unknown): string | null {
  if (!(err instanceof Error) || !err.message) return null
  return err instanceof AuthError && err.message === err.code ? null : err.message
}

// Why a student opened from a link (?studentGuid=) didn't load.
export function studentLoadErrorMessage(err: unknown): string {
  if (err instanceof AuthError && err.code === 'forbidden') return 'You don’t have permission to view this student.'
  if (err instanceof AuthError && err.code === 'not_found') return 'This student’s record couldn’t be found.'
  return readableError(err) ?? 'Go back and open it again, or search for the student above.'
}

// "Couldn't load batches: <reason>" for under a dropdown that would otherwise
// just look empty. Null while there's no failure.
export function optionsLoadError(what: string, failed: boolean, err: unknown): string | null {
  if (!failed) return null
  const reason = readableError(err)
  return reason ? `Couldn’t load ${what}: ${reason}` : `Couldn’t load ${what}.`
}

// A batch or programme transfer can be saved while its finance update fails;
// the API then still answers 2xx, with the problem in `message`. Any other
// message is routine ("… successfully.") and isn't a warning.
export function transferWarning(message: string | null | undefined): string | null {
  const text = message?.trim()
  return text && /fail|error|reconcil|could not|couldn|cannot|unable|problem/i.test(text) ? text : null
}
