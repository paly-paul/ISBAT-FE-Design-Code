import { useQuery } from '@tanstack/react-query'
import { firstAccessiblePage, getMenu, NO_ACCESS_HOME } from '@/lib/api/users/menu'

// Exported so mutations that change what the current user can see (e.g.
// assigning permission groups) can invalidate this cache directly, rather
// than duplicating the key string and risking it drifting out of sync.
export const MENU_KEY = ['menu']

// Permissions don't change within a session, so cache indefinitely — same
// convention as useFaculties etc.
// `enabled` lets pages outside the signed-in shell (e.g. the 404 page) skip
// the /me/menu call for signed-out visitors; same key, so it shares the
// sidebar's cached result.
export function useMenu(enabled = true) {
  return useQuery({
    queryKey: MENU_KEY,
    queryFn: getMenu,
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
  })
}

// The app's home for the signed-in user: the first page of their own menu
// they can open (profile when they have none, or the menu failed to load).
// null while the menu is still loading.
export function useHomePage(enabled = true): string | null {
  const { data, isError } = useMenu(enabled)
  if (data) return firstAccessiblePage(data.menu)
  return isError ? NO_ACCESS_HOME : null
}

export type { MenuNode, MenuPermissions, MenuResult } from '@/lib/api/users/menu'
