'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function LegacyUeMaterialPrintRedirect() {
  const router = useRouter()
  useEffect(() => {
    router.replace('/assessment/university-exam-material-print')
  }, [router])
  return null
}
