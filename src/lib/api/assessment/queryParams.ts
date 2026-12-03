const EMPTY_GUID = '00000000-0000-0000-0000-000000000000'

/** Returns true when a GUID string is present and not .NET's all-zero default. */
export function isNonEmptyGuid(value?: string | null): value is string {
  const trimmed = value?.trim()
  return Boolean(trimmed && trimmed !== EMPTY_GUID)
}

/** Appends a GUID query parameter only when non-empty and not all-zeros. */
export function appendGuidParam(qs: URLSearchParams, key: string, value?: string | null): void {
  if (isNonEmptyGuid(value)) qs.append(key, value.trim())
}
