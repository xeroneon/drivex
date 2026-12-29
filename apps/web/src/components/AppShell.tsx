import type { BreadcrumbItem, MeData } from '@drivex/contract'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLogout } from '~/hooks/useAuth'
import { formatBytes, initialsOf, usagePercent } from '~/lib/format'
import { Logo } from './Logo'
import { NotificationsBell } from './NotificationsBell'
import { InstallAppButton } from './PwaInstall'
import { ShellContext, type FolderActions } from './ShellContext'
import { StorageModal } from './StorageModal'
import { ThemeToggle } from './ThemeToggle'
import { useToast } from './Toast'
import type { ThemePref } from '~/lib/theme'
import { UploadTray } from './UploadTray'
import {
  ChevronRightIcon,
  ClockIcon,
  FolderIcon,
  KeyIcon,
  LogOutIcon,
  MenuIcon,
  SearchIcon,
  ShieldIcon,
  SparkleIcon,
  StarIcon,
  TrashIcon,
  UsersIcon,
} from './icons'

export function AppShell({ me, children }: { me: MeData; children: ReactNode }) {
  const navigate = useNavigate()
  const [navOpen, setNavOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [hotkeyLabel, setHotkeyLabel] = useState('⌘K')
  const [folderActions, setFolderActions] = useState<FolderActions | null>(null)
  const rootDrive = me.drives[0]
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>(() =>
    rootDrive ? [{ id: rootDrive.rootNodeId, name: rootDrive.name }] : [],
  )
  const logout = useLogout()
  const toast = useToast()
  const user = me.user
  const closeNav = () => setNavOpen(false)
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const onDrive = pathname.startsWith('/f/')
  const activeDriveId = breadcrumb[0]?.id
  const onRecent = pathname === '/recent'
  const onStarred = pathname === '/starred'
  const onShared = pathname === '/shared'
  const onTrash = pathname === '/trash'
  const onMine = onDrive && activeDriveId === rootDrive?.rootNodeId
  const onSearch = pathname === '/search'
  const onAsk = pathname === '/ask'
  const onAdmin = pathname === '/admin'
  const onDevelopers = pathname === '/developers'

  useEffect(() => {
    if (!/Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent)) {
      setHotkeyLabel('Ctrl K')
    }
  }, [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'k'
      ) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      if (window.location.pathname === '/search') {
        document.querySelector<HTMLInputElement>('.dx-search-input')?.focus()
      } else {
        void navigate({ to: '/search' })
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [navigate])

  const usedPercent = usagePercent(me.storage.usedBytes, me.storage.quotaBytes)

  const shellValue = useMemo(
    () => ({ breadcrumb, setBreadcrumb, folderActions, setFolderActions }),
    [breadcrumb, folderActions],
  )

  return (
    <ShellContext.Provider value={shellValue}>
      <a href="#dx-main" className="dx-skip-link">
        Skip to files
      </a>
      <div className={`dx-shell${navOpen ? ' dx-nav-open' : ''}`}>
        {navOpen ? (
          <button
            type="button"
            className="dx-overlay"
            aria-label="Close navigation"
            onClick={closeNav}
          />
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

          <nav className="dx-nav" aria-label="Drive">
            <Link
              to="/"
              className={`dx-nav-item${onMine ? ' is-active' : ''}`}
              aria-current={onMine ? 'page' : undefined}
              onClick={closeNav}
            >
              <FolderIcon size={18} />
              <span>My Drive</span>
            </Link>
            {me.drives.length > 1
              ? me.drives.slice(1).map((drive) => (
                  <Link
                    key={drive.id}
                    to="/f/$nodeId"
                    params={{ nodeId: drive.rootNodeId }}
                    className={`dx-nav-item dx-nav-subitem${activeDriveId === drive.rootNodeId ? ' is-active' : ''}`}
                    title={
                      drive.kind === 'mount'
                        ? `${drive.name} (read-only)`
                        : drive.kind === 'shared'
                          ? `${drive.name} (shared drive · ${drive.role})`
                          : drive.name
                    }
                    onClick={closeNav}
                  >
                    {drive.kind === 'shared' ? <UsersIcon size={18} /> : <FolderIcon size={18} />}
                    <span className="dx-nav-subitem-label">{drive.name}</span>
                    {drive.kind === 'mount' ? <span className="dx-nav-tag">read-only</span> : null}
                  </Link>
                ))
              : null}
            <Link
              to="/recent"
              className={`dx-nav-item${onRecent ? ' is-active' : ''}`}
              aria-current={onRecent ? 'page' : undefined}
              onClick={closeNav}
            >
              <ClockIcon size={18} />
              <span>Recent</span>
            </Link>
            <Link
              to="/starred"
              className={`dx-nav-item${onStarred ? ' is-active' : ''}`}
              aria-current={onStarred ? 'page' : undefined}
              onClick={closeNav}
            >
              <StarIcon size={18} />
              <span>Starred</span>
            </Link>
            <Link
              to="/shared"
              className={`dx-nav-item${onShared ? ' is-active' : ''}`}
              aria-current={onShared ? 'page' : undefined}
              onClick={closeNav}
            >
              <UsersIcon size={18} />
              <span>Shared with me</span>
            </Link>
            <Link
              to="/trash"
              className={`dx-nav-item${onTrash ? ' is-active' : ''}`}
              aria-current={onTrash ? 'page' : undefined}
              onClick={closeNav}
            >
              <TrashIcon size={18} />
              <span>Trash</span>
            </Link>
            <div className="dx-nav-sep" aria-hidden="true" />
            <Link
              to="/ask"
              className={`dx-nav-item${onAsk ? ' is-active' : ''}`}
              aria-current={onAsk ? 'page' : undefined}
              onClick={closeNav}
            >
              <SparkleIcon size={18} />
              <span>Ask DriveX</span>
            </Link>
            <div className="dx-nav-sep" aria-hidden="true" />
            <Link
              to="/developers"
              className={`dx-nav-item${onDevelopers ? ' is-active' : ''}`}
              aria-current={onDevelopers ? 'page' : undefined}
              onClick={closeNav}
            >
              <KeyIcon size={18} />
              <span>Developers</span>
            </Link>
            {user.role === 'admin' ? (
              <Link
                to="/admin"
                className={`dx-nav-item${onAdmin ? ' is-active' : ''}`}
                aria-current={onAdmin ? 'page' : undefined}
                onClick={closeNav}
              >
                <ShieldIcon size={18} />
                <span>Admin</span>
              </Link>
            ) : null}
          </nav>

          <div className="dx-sidebar-spacer" />

          <InstallAppButton />

          <button
            type="button"
            className="dx-storage dx-storage-btn"
            aria-label="Storage overview"
            title="Storage overview"
            onClick={() => setStorageOpen(true)}
          >
            <div className="dx-storage-row">
              <span>Storage</span>
              <span className="dx-storage-value">
                {formatBytes(me.storage.usedBytes)} of {formatBytes(me.storage.quotaBytes)}
              </span>
            </div>
            <div className="dx-meter" role="presentation">
              <div className="dx-meter-fill" style={{ width: `${usedPercent}%` }} />
            </div>
          </button>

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
            <nav className="dx-crumbs" aria-label="Breadcrumb">
              {breadcrumb.map((item, index) => {
                const last = index === breadcrumb.length - 1
                const placeholder = item.id.startsWith('__')
                return (
                  <span key={`${item.id}-${index}`} className="dx-crumb-wrap">
                    {index > 0 ? <ChevronRightIcon size={13} /> : <FolderIcon size={16} />}
                    {last || placeholder ? (
                      <span className={last ? 'dx-crumb-current' : 'dx-crumb'}>
                        {item.name}
                      </span>
                    ) : (
                      <Link to="/f/$nodeId" params={{ nodeId: item.id }} className="dx-crumb">
                        {item.name}
                      </Link>
                    )}
                  </span>
                )
              })}
            </nav>
            <div className="dx-topbar-right">
              <NotificationsBell />
              <ThemeToggle
                onChange={(pref: ThemePref) =>
                  toast(
                    pref === 'system'
                      ? 'Appearance · System'
                      : pref === 'dark'
                        ? 'Appearance · Carbon'
                        : 'Appearance · Paper',
                  )
                }
              />
              {!onSearch ? (
                <Link
                  to="/search"
                  className="dx-search-pill"
                  role="search"
                  aria-label="Search DriveX"
                  title="Search DriveX"
                >
                  <SearchIcon size={15} />
                  <span className="dx-search-label">Search DriveX</span>
                  <kbd className="dx-kbd">{hotkeyLabel}</kbd>
                </Link>
              ) : null}
            </div>
          </header>
          <main className="dx-main-body" id="dx-main" tabIndex={-1}>
            {children}
          </main>
        </div>

        <UploadTray />
        {storageOpen ? (
          <StorageModal
            usedBytes={me.storage.usedBytes}
            quotaBytes={me.storage.quotaBytes}
            onClose={() => setStorageOpen(false)}
          />
        ) : null}
      </div>
    </ShellContext.Provider>
  )
}
