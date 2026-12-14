'use client'

import Link from 'next/link'

export default function AssessmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="page active">
      <div className="card p-8 max-w-lg mx-auto mt-10 text-center">
        <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3 text-xl">
          <i className="lni lni-warning" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Something went wrong</h2>
        <p className="text-sm text-slate-500 mt-1">
          {error?.message || 'An unexpected error occurred while loading this Assessment page.'}
        </p>
        <div className="flex items-center justify-center gap-3 mt-5">
          <button type="button" className="btn btn-primary" onClick={() => reset()}>
            <i className="lni lni-reload" aria-hidden="true" /> Try again
          </button>
          <Link href="/assessment" className="btn btn-neu">
            Back to Assessment
          </Link>
        </div>
      </div>
    </div>
  )
}
