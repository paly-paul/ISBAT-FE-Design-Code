'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useMenu } from '@/hooks/users/useMenu'
import { flattenMenuPages, isRouteAllowed } from '@/lib/api/users/menu'

export default function AssessmentRoot() {
  const router = useRouter()
  const { data } = useMenu()

  useEffect(() => {
    if (!data) return
    const { menu } = data
    if (isRouteAllowed(menu, '/assessment/dashboard')) {
      router.replace('/assessment/dashboard')
      return
    }
    if (isRouteAllowed(menu, '/assessment/lecturer-dashboard')) {
      router.replace('/assessment/lecturer-dashboard')
      return
    }
    const firstAssessment = flattenMenuPages(menu).find(
      p => p.url.startsWith('/assessment/') && isRouteAllowed(menu, p.url),
    )
    router.replace(firstAssessment?.url ?? '/assessment/dashboard')
  }, [data, router])

  return null
}
