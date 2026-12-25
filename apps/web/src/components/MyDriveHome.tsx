import { useMe } from '~/hooks/useAuth'
import { FolderIcon } from './icons'

const COMING_UP = [
  { milestone: 'M1', label: 'Files, folders & previews' },
  { milestone: 'M2', label: 'Android app' },
  { milestone: 'M3', label: 'Search, starred & versions' },
  { milestone: 'M4', label: 'Sharing & permissions' },
]

export function MyDriveHome() {
  const me = useMe()
  const data = me.data
  if (!data) return null

  const drive = data.drives.find((item) => item.kind === 'personal') ?? data.drives[0]

  return (
    <div className="dx-content">
      <header className="dx-page-head">
        <div>
          <h1 className="dx-page-title">{drive?.name ?? 'My Drive'}</h1>
          <p className="dx-page-sub">Nothing here yet</p>
        </div>
      </header>

      <section className="dx-empty" aria-labelledby="dx-empty-title">
        <div className="dx-empty-glow" aria-hidden="true">
          <span className="dx-empty-icon">
            <FolderIcon size={32} />
          </span>
        </div>
        <h2 id="dx-empty-title" className="dx-empty-title">
          Your drive is ready
        </h2>
        <p className="dx-empty-text">
          This is your private space on your own server. Folder creation, uploads and previews
          arrive in the next milestone — then the Android app, search, sharing and document
          editing.
        </p>
        <ul className="dx-coming" aria-label="Coming up">
          {COMING_UP.map((item) => (
            <li key={item.milestone}>
              <strong>{item.milestone}</strong>
              <span>{item.label}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="dx-footnote">
        Signed in as {data.user.displayName} ({data.user.email})
        {data.user.role === 'admin' ? ' · Administrator' : ''}
      </p>
    </div>
  )
}
