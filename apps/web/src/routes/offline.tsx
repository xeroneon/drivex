import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/offline')({
  component: OfflinePage,
  head: () => ({ meta: [{ title: 'Offline — DriveX' }] }),
})

const offlineCss = `
:root {
  --offline-paper: #f0efe8;
  --offline-ink: #0a0b09;
  --offline-muted: rgba(10, 11, 9, 0.7);
  --offline-card-border: rgba(255, 255, 255, 0.82);
  --offline-card-bg: linear-gradient(145deg, rgba(251, 250, 244, 0.9), rgba(251, 250, 244, 0.6));
  --offline-card-shadow: 0 34px 70px rgba(10, 11, 9, 0.28);
  --offline-btn-bg: #0a0b09;
  --offline-btn-fg: #c8ff14;
}
:root[data-theme='dark'] {
  --offline-paper: #11120e;
  --offline-ink: #f2f0e7;
  --offline-muted: rgba(242, 240, 231, 0.78);
  --offline-card-border: rgba(242, 240, 231, 0.18);
  --offline-card-bg: linear-gradient(145deg, rgba(27, 30, 23, 0.94), rgba(19, 21, 16, 0.88));
  --offline-card-shadow: 0 34px 70px rgba(0, 0, 0, 0.55);
  --offline-btn-bg: #c8ff14;
  --offline-btn-fg: #0a0b09;
}
.dx-offline-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--offline-paper);
  color: var(--offline-ink);
  font-family: 'Archivo', 'Helvetica Neue', Arial, system-ui, sans-serif;
}
.dx-offline-card {
  max-width: 420px;
  width: 100%;
  padding: 30px 28px 26px;
  border-radius: 22px;
  border: 1px solid var(--offline-card-border);
  background: var(--offline-card-bg);
  text-align: center;
  box-shadow: var(--offline-card-shadow);
}
.dx-offline-card h1 {
  font-family: 'Archivo', 'Helvetica Neue', Arial, sans-serif;
  font-size: 28px;
  font-weight: 900;
  letter-spacing: -0.04em;
  text-transform: uppercase;
  margin: 18px 0 8px;
}
.dx-offline-card p {
  color: var(--offline-muted);
  font-size: 14px;
  line-height: 1.55;
  margin: 0 0 20px;
}
.dx-offline-card button {
  padding: 10px 18px;
  border-radius: 0;
  border: 1px solid var(--offline-btn-bg);
  background: var(--offline-btn-bg);
  color: var(--offline-btn-fg);
  font-family: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
`

function OfflinePage() {
  return (
    <>
      <style>{offlineCss}</style>
      <div className="dx-offline-page">
        <div className="dx-offline-card">
          <svg width="56" height="56" viewBox="0 0 32 32" fill="none" aria-hidden="true" style={{ display: 'inline-block' }}>
            <defs>
              <clipPath id="offlineTile">
                <path d="M6,0 h20 a6,6 0 0 1 6,6 v20 a6,6 0 0 1 -6,6 h-20 a6,6 0 0 1 -6,-6 v-20 a6,6 0 0 1 6,-6 z" />
              </clipPath>
            </defs>
            <g clipPath="url(#offlineTile)">
              <g transform="scale(0.2963)">
                <path d="M0,0 H108 V108 H0 Z" fill="#F0EFE8" />
                <path d="M108,0 V108 H0 Z" fill="#C8FF14" />
                <g transform="translate(54 54) scale(0.93) translate(-54 -54)">
                  <path d="M40,26 H68 L82,40 V68 L68,82 H40 L26,68 V40 Z" fill="#0A0B09" />
                  <path d="M46.4,35 h22.2 a1.4,1.4 0 0 1 1.4,1.4 v25.2 a1.4,1.4 0 0 1 -1.4,1.4 h-22.2 a1.4,1.4 0 0 1 -1.4,-1.4 v-25.2 a1.4,1.4 0 0 1 1.4,-1.4 z" fill="none" stroke="#FBFAF4" strokeOpacity="0.85" strokeWidth="2.4" />
                  <path d="M58,32 h8 a1,1 0 0 1 1,1 v6 a1,1 0 0 1 -1,1 h-8 a1,1 0 0 1 -1,-1 v-6 a1,1 0 0 1 1,-1 z" fill="#C8FF14" stroke="#0A0B09" strokeWidth="1.2" />
                  <path d="M40.4,41 h22.2 a1.4,1.4 0 0 1 1.4,1.4 v26.2 a1.4,1.4 0 0 1 -1.4,1.4 h-22.2 a1.4,1.4 0 0 1 -1.4,-1.4 v-26.2 a1.4,1.4 0 0 1 1.4,-1.4 z" fill="#FBFAF4" />
                </g>
              </g>
            </g>
          </svg>
          <h1>You&apos;re offline</h1>
          <p>
            DriveX is installed, but the server can&apos;t be reached right now. Your files are safe on the server —
            reconnect and try again.
          </p>
          <button type="button" onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </div>
    </>
  )
}
