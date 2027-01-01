import { useMemo } from 'react'
import { usePagePermissions, useRawPagePermissions } from '@/hooks/users/usePagePermissions'
import { MenuPermissions } from '@/lib/api/users/menu'

export type UePrintPageKey =
  | 'uetheoryqpprint'
  | 'uematerialprint'
  | 'uepracticalqpprint'
  | 'ueprojectbooklet'

export interface UePrintPermissions {
  canGet: boolean
  canPrint: boolean
  canDelete: boolean
  canGetAnswerKey: boolean
  canPrintBooklet: boolean
  canGetBooklet: boolean
  canGetAttendanceSheet: boolean
  canGetCoverLetter: boolean
  canGetConsolidatedMarkSheet: boolean
}

function hasGrantedAction(raw: MenuPermissions, pageKey: UePrintPageKey, action: string): boolean {
  const shortKey = action.toLowerCase()
  const fullKey = `assessment.${pageKey}.${action}`.toLowerCase()
  return Object.entries(raw).some(
    ([k, v]) => v === true && (k.toLowerCase() === shortKey || k.toLowerCase() === fullKey),
  )
}

/**
 * Resolves strict raw action permissions for the four UE print pages
 * without `normalizePermissions` fallbacks (e.g. `print` falling back to `get`).
 */
export function resolveUePrintPermissions(
  permissions: MenuPermissions,
  rawPermissions: MenuPermissions | null,
  pageKey: UePrintPageKey,
): UePrintPermissions {
  const raw = rawPermissions ?? {}
  return {
    canGet: permissions.get !== false && hasGrantedAction(raw, pageKey, 'get'),
    canPrint: hasGrantedAction(raw, pageKey, 'print'),
    canDelete: hasGrantedAction(raw, pageKey, 'delete'),
    canGetAnswerKey: hasGrantedAction(raw, pageKey, 'getanswerkey'),
    canPrintBooklet: hasGrantedAction(raw, pageKey, 'printbooklet'),
    canGetBooklet: hasGrantedAction(raw, pageKey, 'getbooklet'),
    canGetAttendanceSheet: hasGrantedAction(raw, pageKey, 'getattendancesheet'),
    canGetCoverLetter: hasGrantedAction(raw, pageKey, 'getcoverletter'),
    canGetConsolidatedMarkSheet: hasGrantedAction(raw, pageKey, 'getconsolidatedmarksheet'),
  }
}

export function useUePrintPermissions(pageKey: UePrintPageKey, overridePath?: string): UePrintPermissions {
  const permissions = usePagePermissions(overridePath, { fallbackToFullAccess: false })
  const rawPermissions = useRawPagePermissions(overridePath, { fallbackToFullAccess: false })
  return useMemo(
    () => resolveUePrintPermissions(permissions, rawPermissions, pageKey),
    [permissions, rawPermissions, pageKey],
  )
}
