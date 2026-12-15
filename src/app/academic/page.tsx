'use client'
import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useHomePage } from '@/hooks/users/useMenu'

// /academic has no page of its own (the Academic dashboard was removed,
// 2026-12-14): send the user to the first page of their menu they can open.
export default function AcademicRoot() {
  const router = useRouter()
  const homeHref = useHomePage()
  useEffect(() => {
    if (homeHref) router.replace(homeHref)
  }, [homeHref, router])
  return null
}
