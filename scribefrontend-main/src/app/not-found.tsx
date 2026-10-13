import Link from 'next/link'

export default function NotFound() {
  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center px-4 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-800 mb-6">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
          <path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/>
        </svg>
      </div>
      <h1 className="text-2xl font-bold text-ink mb-2">Page not found</h1>
      <p className="text-sm text-muted mb-8 max-w-xs">
        The page you&apos;re looking for doesn&apos;t exist or you may not have access to it.
      </p>
      <Link
        href="/dashboard"
        className="btn-primary"
      >
        Back to Dashboard
      </Link>
    </div>
  )
}
