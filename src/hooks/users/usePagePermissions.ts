import { usePathname } from 'next/navigation'
import { useMemo } from 'react'
import { useMenu } from './useMenu'
import { MenuNode, MenuPermissions } from '@/lib/api/users/menu'
import { canonicalPath } from '@/lib/menuRoutes'

// Used while the menu is loading, or when the current route isn't present in
// the tree at all (non-menu routes such as detail pages). Hiding an action
// only ever changes the UI — real authorization is still enforced
// server-side per request — so this avoids a flash of missing buttons on
// every page load.
const FULL_ACCESS: MenuPermissions = {
  add: true,
  create: true,
  edit: true,
  update: true,
  delete: true,
  get: true,
  view: true,
  approve: true,
  reject: true,
  hold: true,
  assign: true,
  submit: true,
  import: true,
  register: true,
  issue: true,
  print: true,
  printall: true,
  printbooklet: true,
  getbooklet: true,
  getanswerkey: true,
  getattendancesheet: true,
  getcoverletter: true,
  getconsolidatedmarksheet: true,
  export: true,
  cancel: true,
  download: true,
  verify: true,
  generate: true,
  publish: true,
  withdraw: true,
  moderate: true,
  push: true,
  save: true,
  preview: true,
  record: true,
  search: true,
  execute: true,
  overviewall: true,
  overviewfaculty: true,
  hallticket: true,
  resit: true,
}

// When the menu call failed, nothing is granted (RouteGuard also blocks the
// page in that case).
const NO_ACCESS: MenuPermissions = {}

// A module's railId is always its lowercased name ("Config" -> "config"),
// confirmed against RAIL_DEFS in Sidebar.tsx.
function normalizeHref(url: string, railId: string): string {
  const clean = url.trim().replace(/^\/+|\/+$/g, '')
  if (clean.toLowerCase().startsWith(railId.toLowerCase() + '/')) {
    return '/' + clean.toLowerCase()
  }
  return '/' + railId.toLowerCase() + '/' + clean.toLowerCase()
}

function matchesPath(url: string, railId: string, pathname: string): boolean {
  // An old folder address of a page moved to its menu module's address
  // (src/lib/menuRoutes.ts) is looked up as the new one, which the menu holds.
  const normPath = canonicalPath(pathname.trim())
  // A full path is matched as-is: centralized modules (Analytics,
  // Configuration) and Academic's Events list pages from other route
  // folders (/finance/exchange-rates under Configuration), so prefixing the
  // module name would never match and the page would fall back to
  // FULL_ACCESS.
  if (url.trim().startsWith('/')) {
    return url.trim().replace(/\/+$/, '').toLowerCase() === normPath
  }
  const normHref = normalizeHref(url, railId)
  if (normHref === normPath) return true
  // Also compare slug if url is just the page slug and pathname ends with that slug
  const pageSlug = url.split('/').filter(Boolean).pop()?.toLowerCase()
  const pathSlug = normPath.split('/').filter(Boolean).pop()?.toLowerCase()
  const pathModule = normPath.split('/')[1]?.toLowerCase()
  if (pageSlug && pathSlug && pageSlug === pathSlug && pathModule === railId.toLowerCase()) {
    return true
  }
  return false
}

function normalizePermissions(raw: MenuPermissions | null | undefined): MenuPermissions {
  if (!raw) return FULL_ACCESS
  const canAdd = Boolean(raw.add || raw.create)
  const canEdit = Boolean(raw.edit || raw.update)
  const canDelete = raw.delete !== undefined ? Boolean(raw.delete) : canEdit
  const canGet = Boolean(raw.get || raw.view)
  const canApprove = raw.approve !== undefined ? Boolean(raw.approve) : canEdit
  const canPrint = raw.print !== undefined ? Boolean(raw.print) : canGet
  const canImport = raw.import !== undefined ? Boolean(raw.import) : canAdd
  const canExport = raw.export !== undefined ? Boolean(raw.export) : canGet
  const canCancel = raw.cancel !== undefined ? Boolean(raw.cancel) : canEdit

  return {
    ...raw,
    add: canAdd,
    create: canAdd,
    edit: canEdit,
    update: canEdit,
    delete: canDelete,
    get: canGet,
    // Keep `view` tied to its own key (`- View Details` on Student Master);
    // pages that mean general read access already check `get || view`.
    view: Boolean(raw.view),
    approve: canApprove,
    print: canPrint,
    import: canImport,
    export: canExport,
    cancel: canCancel,
  }
}

function findNode(nodes: MenuNode[], railId: string, pathname: string): MenuNode | null {
  for (const n of nodes) {
    if (n.url && matchesPath(n.url, railId, pathname)) return n
    if (n.children && n.children.length > 0) {
      const found = findNode(n.children, railId, pathname)
      if (found) return found
    }
  }
  return null
}

// Permissions of ANOTHER page, for actions that hand off to it (e.g. Enquiry
// List's Convert → Application Payment). Unlike usePagePermissions this is
// strict: null when that page isn't in the user's menu, and also while the
// menu loads or if it failed — so a hand-off is only offered once the target
// page is known to be reachable.
export function useMenuPagePermissions(path: string): MenuPermissions | null {
  const { data, isLoading, isError } = useMenu()

  return useMemo(() => {
    if (isError || isLoading || !data) return null
    for (const moduleNode of data.menu) {
      const found = findNode(moduleNode.children, moduleNode.name.toLowerCase(), path)
      if (found) return normalizePermissions(found.permissions)
    }
    return null
  }, [data, isLoading, isError, path])
}

// One permission key of a menu page exactly as the menu grants it, with none
// of normalizePermissions' fallbacks (there, `cancel` falls back to `edit`).
// For actions the backend gates on their own permission, such as cancelling a
// payment: false while the menu loads, if it failed, or if the page or key is
// missing.
export function useStrictMenuPermission(path: string, key: string): boolean {
  const { data, isLoading, isError } = useMenu()

  return useMemo(() => {
    if (isError || isLoading || !data) return false
    for (const moduleNode of data.menu) {
      const found = findNode(moduleNode.children, moduleNode.name.toLowerCase(), path)
      if (found) return found.permissions?.[key] === true
    }
    return false
  }, [data, isLoading, isError, path, key])
}

/**
 * Returns true if the logged-in user holds ANY true permission key on the
 * target menu route (e.g. any `assessment.cwqbank.*` permission).
 */
export function useHasAnyMenuPermission(path: string): boolean {
  const { data, isLoading, isError } = useMenu()

  return useMemo(() => {
    if (isError || isLoading || !data) return false
    for (const moduleNode of data.menu) {
      const found = findNode(moduleNode.children, moduleNode.name.toLowerCase(), path)
      if (found) {
        return Object.values(found.permissions ?? {}).some(allowed => allowed === true)
      }
    }
    return false
  }, [data, isLoading, isError, path])
}

// Looks up the current route's permissions from the real /me/menu tree, so a
// page can gate its own Add/Edit/Delete actions on what the logged-in user
// is actually allowed to do rather than always rendering every action.
// Returns FULL_ACCESS (see above) while permission data is loading or the
// route isn't found in the tree, and NO_ACCESS if the menu call failed.
export function usePagePermissions(
  overridePath?: string,
  options?: { fallbackToFullAccess?: boolean }
): MenuPermissions {
  const routerPathname = usePathname()
  const pathname = overridePath || routerPathname
  const { data, isLoading, isError } = useMenu()
  const fallback = options?.fallbackToFullAccess === false ? NO_ACCESS : FULL_ACCESS

  return useMemo(() => {
    if (isError) return NO_ACCESS
    if (isLoading || !data) return fallback
    for (const moduleNode of data.menu) {
      const found = findNode(moduleNode.children, moduleNode.name.toLowerCase(), pathname)
      if (found) return normalizePermissions(found.permissions)
    }
    return fallback
  }, [data, isLoading, isError, pathname, fallback])
}

// Raw un-normalized permissions bag for pages that need to distinguish
// omitted keys from explicit grants without normalizePermissions' fallbacks
// (e.g. `print` falling back to `get` on Hall Ticket).
export function useRawPagePermissions(
  overridePath?: string,
  options?: { fallbackToFullAccess?: boolean }
): MenuPermissions | null {
  const routerPathname = usePathname()
  const pathname = overridePath || routerPathname
  const { data, isLoading, isError } = useMenu()
  const fallback = options?.fallbackToFullAccess === false ? NO_ACCESS : FULL_ACCESS

  return useMemo(() => {
    if (isError) return NO_ACCESS
    if (isLoading || !data) return fallback
    for (const moduleNode of data.menu) {
      const found = findNode(moduleNode.children, moduleNode.name.toLowerCase(), pathname)
      if (found) return found.permissions ?? FULL_ACCESS
    }
    return fallback
  }, [data, isLoading, isError, pathname, fallback])
}
