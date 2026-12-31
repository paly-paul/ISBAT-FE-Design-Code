'use client'
import { useEffect } from 'react'

// The link emailed to every employee (staff-portal-activate-account-page.md).
// The doc has it as /activate; a longer address was chosen so it isn't opened
// by guessing. The page lives with the other auth screens under /login.
export default function Page() {
  useEffect(() => { window.location.replace(`/login/activate/employee-user${window.location.search}`) }, [])
  return null
}
