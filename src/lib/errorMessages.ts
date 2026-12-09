export function authErrorMessage(code: string): string {
  switch (code) {
    case 'bad_credentials':
    case 'unauthorized':
      return 'Incorrect ID or password. Please check and try again.'
    case 'account_locked':
      return 'Your account has been locked after too many failed attempts. Contact IT support at itsupport@isbatuniversity.ac.ug.'
    case 'must_activate':
      return 'You must activate your account before signing in. Check your email for an activation link.'
    case 'invalid_code':
      return 'Incorrect code. Please check and try again.'
    case 'expired_code':
      return 'This code has expired. Please request a new one.'
    case 'password_expired':
      return 'Your password has expired. Please reset your password to continue.'
    default:
      return 'An unexpected error occurred. Please try again or contact IT support.'
  }
}

export function validateStaffId(id: string): string | null {
  if (!id.trim()) return 'Staff ID is required.'
  // if (process.env.NEXT_PUBLIC_AUTH_MOCK === 'true' && !/^[A-Z]{2,4}-\d{4}-\d{4}$/.test(id)) {
  //   return 'Format: ROLE-YYYY-NNNN · e.g. AR-2019-0042. Case-sensitive.'
  // }
  return null
}

// Keystroke filter for phone number inputs — strips anything that isn't a
// digit, space, or hyphen (formatting only), plus a leading '+' when the
// field has no separate country-code selector alongside it (allowPlus).
// Fields that already pair with a country-code SearchSelect (e.g. Filing/
// Payment's "+256" dropdown) should pass allowPlus=false so the number
// itself stays digits-only. Applied on every real phone field in the
// admission module — previously each one accepted free text, letters
// included.
export function sanitizePhoneInput(value: string, allowPlus = true): string {
  return allowPlus ? value.replace(/[^0-9+\s-]/g, '') : value.replace(/[^0-9\s-]/g, '')
}

// Amount fields: drop leading zeros as they're typed ("05" → "5",
// "007.5" → "7.5"), but keep a lone "0" and the zero in "0.5".
export function stripLeadingZeros(value: string): string {
  return value.replace(/^0+(?=\d)/, '')
}

// Person-name fields: letters (any script, so accented names work), spaces,
// apostrophes, hyphens and dots — "O'Brien", "Mary-Jane", "Nakato Jr.".
// Digits and other symbols are dropped as they're typed or pasted.
export function sanitizeNameInput(value: string): string {
  return value.replace(/[^\p{L}\p{M}\s'’.-]/gu, '')
}

// Enquiry student names (POST /admissions/enquiries, 2026-10-15) are
// stricter: letters (accented included) and spaces only — apostrophes,
// hyphens, dots and digits are rejected, so "O'Brien"/"Mary-Anne" fail.
// Typing still goes through sanitizeNameInput (which lets ' - . through),
// so this check is what tells the user why on save, using the backend's
// own message. Callers send the NFC form, so a decomposed accent
// (e + U+0301) reaches the backend as one letter, not a combining mark.
export const ENQUIRY_NAME_MESSAGE = 'Student name must contain only letters and spaces.'

export function isValidEnquiryName(value: string): boolean {
  return /^[\p{L} ]+$/u.test(value.normalize('NFC'))
}

export function validatePassword(pw: string): string | null {
  if (!pw) return 'Password is required.'
  // if (pw.length < 8) return 'Password must be at least 8 characters.'
  // // if (!/[A-Z]/.test(pw)) return 'Password must contain at least one uppercase letter.'
  // if (!/\d/.test(pw)) return 'Password must contain at least one number.'
  // if (!/[^a-zA-Z0-9]/.test(pw)) return 'Password must contain at least one special character.'
  return null
}

const HTML_ERROR_DOC_RE =
  /^\s*(?:<!doctype\s+html\b|<html[\s>])|<(?:html|head|body|title)[\s>][\s\S]*<\/(?:html|head|body|title)>/i

function isHtmlErrorResponse(text: string, contentType?: string | null): boolean {
  if (contentType && /\btext\/html\b/i.test(contentType)) return true
  return HTML_ERROR_DOC_RE.test(text)
}

function inferHtmlErrorStatus(text: string, status?: number): number | undefined {
  if (status && status >= 400) return status
  const match =
    text.match(/<(?:h1|h2|title)[^>]*>[^<]*\b([45]\d{2})\b/i) ??
    text.match(/\b([45]\d{2})\s+(?:error|forbidden|bad gateway|gateway time-?out|service unavailable|too many requests|payload too large)\b/i)
  return match ? Number(match[1]) : status
}

/**
 * Replaces raw HTML gateway/CDN error pages (e.g. CloudFront 403 or 502/504 HTML)
 * with a concise user-facing message, while keeping plain text and inline validation
 * tags untouched.
 */
export function sanitizeGatewayErrorText(raw: string, status?: number, contentType?: string | null): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  if (!isHtmlErrorResponse(trimmed, contentType)) return trimmed

  const httpStatus = inferHtmlErrorStatus(trimmed, status)
  const isCloudFront = /\bcloudfront\b/i.test(trimmed)

  if (isCloudFront && (httpStatus === 403 || /\brequest blocked\b/i.test(trimmed))) {
    return 'Request was blocked by the server security gateway (CloudFront 403). Please try again or contact IT support.'
  }
  if (httpStatus === 403) {
    return 'Access was blocked by the server security gateway (HTTP 403). Please contact IT support.'
  }
  if (httpStatus === 413) {
    return 'The uploaded file is too large for the server to accept (HTTP 413). Please try a smaller file.'
  }
  if (httpStatus === 429) {
    return 'Too many requests right now. Please wait a minute and try again.'
  }
  if (httpStatus && [502, 503, 504].includes(httpStatus)) {
    return `The server is temporarily unreachable through the gateway (HTTP ${httpStatus}). Please try again shortly.`
  }
  return httpStatus
    ? `The server returned an unexpected gateway error (HTTP ${httpStatus}). Please try again or contact support.`
    : 'The server returned an unexpected gateway error. Please try again or contact support.'
}

/**
 * Extracts the actual error message from API responses (handles ApiEnvelope errors[],
 * AuthError, field errors map, nested response payloads).
 */
export function extractApiErrorMessage(err: unknown, fallback = 'An unexpected error occurred.'): string {
  if (!err) return fallback
  const e = err as any
  const status =
    typeof e?.status === 'number'
      ? e.status
      : typeof e?.response?.status === 'number'
        ? e.response.status
        : undefined
  const clean = (raw: string) => sanitizeGatewayErrorText(raw, status)

  if (typeof err === 'string') {
    const cleaned = clean(err)
    return cleaned || fallback
  }

  // 1. Array of error strings in err.errors (AuthError.errors or ApiEnvelope.errors)
  if (Array.isArray(e.errors) && e.errors.length > 0) {
    const cleaned = clean(e.errors.filter(Boolean).join(' '))
    if (cleaned) return cleaned
  }

  // 2. Nested response payload (e.response.data.errors / e.data.errors / e.response.data.message)
  const resData = e.response?.data || e.data
  if (typeof resData === 'string') {
    const cleaned = clean(resData)
    if (cleaned) return cleaned
  } else if (resData) {
    if (Array.isArray(resData.errors) && resData.errors.length > 0) {
      const cleaned = clean(resData.errors.filter(Boolean).join(' '))
      if (cleaned) return cleaned
    }
    if (resData.errors && typeof resData.errors === 'object' && !Array.isArray(resData.errors)) {
      const msgs = Object.values(resData.errors).flat().filter(Boolean)
      const cleaned = clean((msgs as string[]).join(' '))
      if (cleaned) return cleaned
    }
    if (typeof resData.message === 'string') {
      const cleaned = clean(resData.message)
      if (cleaned) return cleaned
    }
  }

  // 3. Object of field errors: { [field]: string[] }
  if (e.errors && typeof e.errors === 'object' && !Array.isArray(e.errors)) {
    const msgs = Object.values(e.errors).flat().filter(Boolean)
    const cleaned = clean((msgs as string[]).join(' '))
    if (cleaned) return cleaned
  }

  // 4. e.message from Error or AuthError
  if (
    typeof e.message === 'string' &&
    e.message.trim() &&
    e.message !== 'bad_request' &&
    e.message !== 'validation_error' &&
    e.message !== 'unknown'
  ) {
    const cleaned = clean(e.message)
    if (cleaned) return cleaned
  }

  return fallback
}

