import type { MeData } from '@drivex/contract'
import { Link } from '@tanstack/react-router'
import { useState, type ReactNode } from 'react'
import { useLogout } from '~/hooks/useAuth'
import { formatBytes, initialsOf } from '~/lib/format'
import { Logo } from './Logo'
import {
  ClockIcon,
  FolderIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
} from './icons'

type IconComponent = (props: { size?: number }) => ReactNode

const SOON_ITEMS: Array<{ label: string; hint: string; icon: IconComponent }> = [
  { label: 'Shared with me', hint: 'Sharing arrives in M4', icon: UsersIcon },
  { label: 'Recent', hint: 'Recent files arrive in M3', icon: ClockIcon },
  { label: 'Starred', hint: 'Starred files arrive in M3', icon: StarIcon },
  { label: 'Trash', hint: 'Trash arrives in M3', icon: TrashIcon },
]

export function AppShell({ me, children }: { me: MeData; children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false)
  const logout = useLogout()
  const user = me.user
  const closeNav = () => setNavOpen(false)

  return (
    <div className={`dx-shell${navOpen ? ' dx-nav-open' : ''}`}>
      {navOpen ? (
        <button type="button" className="dx-overlay" aria-label="Close navigation" onClick={closeNav} />
      ) : null}

      <aside className="dx-sidebar" id="dx-sidebar" aria-label="Primary">
        <div className="dx-sidebar-head">
          <Link to="/" className="dx-brand" onClick={closeNav}>
            <Logo size={30} />
            <span className="dx-brand-text">
              <span className="dx-brand-name">DriveX</span>
              <span className="dx-brand-tag">your files, your server</span>
            </span>
          </Link>
        </div>

        <div className="dx-sidebar-new">
          <button
            type="button"
            className="dx-btn dx-btn-primary dx-new-btn"
            disabled
            title="Uploads and folders arrive in M1"
          >
            <PlusIcon size={16} />
            New
          </button>
        </div>

        <nav className="dx-nav" aria-label="Drive">
          <Link
            to="/"
            activeOptions={{ exact: true }}
            className="dx-nav-item"
            activeProps={{ className: 'is-active' }}
            onClick={closeNav}
          >
            <FolderIcon size={18} />
            <span>My Drive</span>
          </Link>
          {SOON_ITEMS.map((item) => (
            <span
              key={item.label}
              className="dx-nav-item is-soon"
              aria-disabled="true"
              title={item.hint}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
              <span className="dx-soon-chip">soon</span>
            </span>
          ))}
        </nav>

        <div className="dx-sidebar-spacer" />

        <div className="dx-storage" aria-label="Storage">
          <div className="dx-storage-row">
            <span>Storage</span>
            <span className="dx-storage-value">
              {formatBytes(0)} / {formatBytes(user.quotaBytes)}
            </span>
          </div>
          <div className="dx-meter" role="presentation">
            <div className="dx-meter-fill" style={{ width: '0%' }} />
          </div>
        </div>

        <div className="dx-user">
          <span className="dx-avatar" aria-hidden="true">
            {initialsOf(user.displayName, user.email)}
          </span>
          <span className="dx-user-text">
            <span className="dx-user-name">{user.displayName}</span>
            <span className="dx-user-email">{user.email}</span>
          </span>
          <button
            type="button"
            className="dx-icon-btn"
            aria-label="Sign out"
            title="Sign out"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
          >
            <LogOutIcon size={17} />
          </button>
        </div>
      </aside>

      <div className="dx-main">
        <header className="dx-topbar">
          <button
            type="button"
            className="dx-icon-btn dx-menu-btn"
            aria-label="Open navigation"
            aria-controls="dx-sidebar"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <MenuIcon size={19} />
          </button>
          <div className="dx-crumbs">
            <FolderIcon size={16} />
            <span className="dx-crumb-current">My Drive</span>
          </div>
          <div className="dx-topbar-right">
            <span
              className="dx-search-pill"
              role="search"
              aria-disabled="true"
              aria-label="Search DriveX (arrives in M3)"
              title="Search arrives in M3"
            >
              <SearchIcon size={15} />
              <span className="dx-search-label">Search DriveX</span>
              <kbd className="dx-kbd">⌘K</kbd>
            </span>
          </div>
        </header>
        <main className="dx-main-body">{children}</main>
      </div>
    </div>
  )
}
