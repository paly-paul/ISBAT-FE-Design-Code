'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useMenu } from '@/hooks/users/useMenu'
import { flattenMenuPages, isRouteAllowed } from '@/lib/api/users/menu'
import { canonicalPath } from '@/lib/menuRoutes'

export default function AnalyticsRootPage() {
  const router = useRouter()
  const { data } = useMenu()

  useEffect(() => {
    if (!data) return
    const { menu } = data
    const pages = flattenMenuPages(menu)
    const firstAnalytics = pages.find(p => {
      const target = canonicalPath(p.url)
      return target.startsWith('/analytics/') && isRouteAllowed(menu, target)
    })
    router.replace(firstAnalytics ? canonicalPath(firstAnalytics.url) : '/access-denied')
  }, [data, router])

  return null
}
