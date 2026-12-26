import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/offline')({
  component: OfflinePage,
  head: () => ({ meta: [{ title: 'Offline — DriveX' }] }),
})

function OfflinePage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: '#09090d',
        color: '#ececf3',
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: '100%',
          padding: 28,
          borderRadius: 16,
          border: '1px solid #262634',
          background: '#121218',
          textAlign: 'center',
        }}
      >
        <svg width="56" height="56" viewBox="0 0 64 64" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="offlinePlate" x1="6" y1="4" x2="58" y2="62" gradientUnits="userSpaceOnUse">
              <stop stopColor="#A5ABFB" />
              <stop offset=".55" stopColor="#6366F1" />
              <stop offset="1" stopColor="#4F46E5" />
            </linearGradient>
          </defs>
          <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#offlinePlate)" />
          <path
            d="M20 36.5a5.2 5.2 0 0 1 1.1-10.3 7.4 7.4 0 0 1 14.4-2.1A6 6 0 0 1 44 36.5H20Z"
            fill="#fff"
          />
        </svg>
        <h1 style={{ fontSize: 20, margin: '16px 0 6px' }}>You&apos;re offline</h1>
        <p style={{ color: '#a1a1b5', fontSize: 14, lineHeight: 1.5, margin: '0 0 18px' }}>
          DriveX is installed, but the server can&apos;t be reached right now. Your files are safe on the server —
          reconnect and try again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '9px 16px',
            borderRadius: 9,
            border: '1px solid #3a3a52',
            background: '#6366f1',
            color: '#fff',
            fontSize: 14,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          Try again
        </button>
      </div>
    </div>
  )
}
