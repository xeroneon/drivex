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
        backgroundColor: '#f0efe8',
        color: '#0a0b09',
        fontFamily: "'Archivo', 'Helvetica Neue', Arial, system-ui, sans-serif",
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: '100%',
          padding: '30px 28px 26px',
          borderRadius: 22,
          border: '1px solid rgba(255,255,255,.82)',
          background: 'linear-gradient(145deg, rgba(251,250,244,.9), rgba(251,250,244,.6))',
          textAlign: 'center',
          boxShadow: '0 34px 70px rgba(10,11,9,.28)',
        }}
      >
        <svg width="56" height="56" viewBox="0 0 32 32" fill="none" aria-hidden="true" style={{ display: 'inline-block' }}>
          <defs>
            <clipPath id="offlineTile">
              <rect width="32" height="32" rx="6" />
            </clipPath>
          </defs>
          <g clipPath="url(#offlineTile)">
            <rect width="32" height="32" fill="#f0efe8" />
            <g stroke="#ffffff" strokeOpacity=".08" strokeWidth=".6">
              <path d="M4.5 0V32M9 0V32M13.5 0V32M18 0V32M22.5 0V32M27 0V32" />
              <path d="M0 4.5H32M0 9H32M0 13.5H32M0 18H32M0 22.5H32M0 27H32" />
            </g>
            <rect x="7.25" y="5.5" width="14.5" height="16.5" rx=".7" fill="none" stroke="#fbfaf4" strokeOpacity=".55" strokeWidth="1.3" />
            <rect x="12.75" y="6.25" width="6" height="4.5" rx=".6" fill="#c8ff14" />
            <rect x="10.5" y="9.5" width="15" height="17" rx=".8" fill="#fbfaf4" />
          </g>
          <rect x=".6" y=".6" width="30.8" height="30.8" rx="5.5" fill="none" stroke="#fbfaf4" strokeOpacity=".22" strokeWidth="1" />
        </svg>
        <h1
          style={{
            fontFamily: "'Archivo', 'Helvetica Neue', Arial, sans-serif",
            fontSize: 28,
            fontWeight: 900,
            letterSpacing: '-.04em',
            textTransform: 'uppercase',
            margin: '18px 0 8px',
          }}
        >
          You&apos;re offline
        </h1>
        <p style={{ color: 'rgba(10,11,9,.7)', fontSize: 14, lineHeight: 1.55, margin: '0 0 20px' }}>
          DriveX is installed, but the server can&apos;t be reached right now. Your files are safe on the server —
          reconnect and try again.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          style={{
            padding: '10px 18px',
            borderRadius: 0,
            border: '1px solid #0a0b09',
            background: '#0a0b09',
            color: '#c8ff14',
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
