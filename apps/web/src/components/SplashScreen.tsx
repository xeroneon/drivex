import type { ReactNode } from 'react'
import { Logo } from './Logo'

export function SplashScreen({
  label = 'Loading…',
  error,
  onRetry,
}: {
  label?: string
  error?: unknown
  onRetry?: () => void
}) {
  return (
    <div className="dx-splash" role="status" aria-live="polite">
      <div className="dx-splash-inner">
        <Logo size={40} />
        {error ? (
          <>
            <p className="dx-splash-title">Cannot reach DriveX</p>
            <p className="dx-splash-text">
              {error instanceof Error ? error.message : 'The server did not answer.'}
            </p>
            {onRetry ? (
              <button type="button" className="dx-btn dx-btn-secondary" onClick={onRetry}>
                Try again
              </button>
            ) : null}
          </>
        ) : (
          <p className="dx-splash-text">{label}</p>
        )}
      </div>
    </div>
  )
}

export function SplashShell({ children }: { children: ReactNode }) {
  return <div className="dx-splash">{children}</div>
}
