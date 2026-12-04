const SEASON_RANK_RULES: [RegExp, number][] = [
  [/\b(?:spring|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|sem(?:ester)?\s*1)\b/i, 1],
  [/\b(?:summer|may|jun(?:e)?|jul(?:y)?)\b/i, 2],
  [/\b(?:fall|autumn|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|sem(?:ester)?\s*2)\b/i, 3],
  [/\b(?:winter|sem(?:ester)?\s*3)\b/i, 4],
]

function parseIntakeSortKey(label: string): { year: number; termRank: number } {
  const clean = label.trim()
  const yearMatch = clean.match(/\b((?:19|20)\d{2})\b/)
  const year = yearMatch ? Number(yearMatch[1]) : Number.POSITIVE_INFINITY

  for (const [pattern, rank] of SEASON_RANK_RULES) {
    if (pattern.test(clean)) return { year, termRank: rank }
  }

  // Fallback when label contains an intake code like "20251" or "20252".
  const codeMatch = clean.match(/\b(?:19|20)\d{2}(\d+)\b/)
  return {
    year,
    termRank: codeMatch ? Number(codeMatch[1]) : 99,
  }
}

/**
 * Sorts intake labels chronologically (e.g. Spring 2025 → Fall 2025 → Spring 2026 → Fall 2026),
 * preferring numeric `intakeCode` when available for both items and falling back to year/season parsing.
 */
export function compareIntakeLabels(
  aLabel: string,
  bLabel: string,
  aCode?: number | null,
  bCode?: number | null,
): number {
  const hasACode = typeof aCode === 'number' && Number.isFinite(aCode) && aCode > 0
  const hasBCode = typeof bCode === 'number' && Number.isFinite(bCode) && bCode > 0
  if (hasACode && hasBCode && aCode !== bCode) return aCode - bCode

  const aKey = parseIntakeSortKey(aLabel)
  const bKey = parseIntakeSortKey(bLabel)
  if (aKey.year !== bKey.year) return aKey.year - bKey.year
  if (aKey.termRank !== bKey.termRank) return aKey.termRank - bKey.termRank

  return aLabel.localeCompare(bLabel, undefined, { sensitivity: 'base', numeric: true })
}
