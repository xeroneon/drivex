import type { BreadcrumbItem, MeData } from '@drivex/contract'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLogout } from '~/hooks/useAuth'
import { formatBytes, initialsOf, usagePercent } from '~/lib/format'
import { Logo } from './Logo'
import { NotificationsBell } from './NotificationsBell'
import { InstallAppButton } from './PwaInstall'
import { ShellContext, type FolderActions } from './ShellContext'
import { StorageModal } from './StorageModal'
import { UploadTray } from './UploadTray'
import {
  ChevronRightIcon,
  DocumentIcon,
  DownloadIcon,
  FolderIcon,
  FolderPlusIcon,
  KeyIcon,
  LogOutIcon,
  MenuIcon,
  PlusIcon,
  PresentationIcon,
  SearchIcon,
  SpreadsheetIcon,
  ShieldIcon,
  SparkleIcon,
  UploadIcon,
  UsersIcon,
} from './icons'

export function AppShell({ me, children }: { me: MeData; children: ReactNode }) {
  const navigate = useNavigate()
  const [navOpen, setNavOpen] = useState(false)
  const [newMenuOpen, setNewMenuOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)
  const [hotkeyLabel, setHotkeyLabel] = useState('⌘K')
  const [folderActions, setFolderActions] = useState<FolderActions | null>(null)
  const rootDrive = me.drives[0]
  const [breadcrumb, setBreadcrumb] = useState<BreadcrumbItem[]>(() =>
    rootDrive ? [{ id: rootDrive.rootNodeId, name: rootDrive.name }] : [],
  )
  const newMenuRef = useRef<HTMLDivElement>(null)
  const logout = useLogout()
  const user = me.user
  const closeNav = () => setNavOpen(false)
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const onDrive = pathname.startsWith('/f/')
  const activeDriveId = breadcrumb[0]?.id
  const onMyDriveFilter = ['/recent', '/starred', '/shared', '/trash'].includes(pathname)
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

  useEffect(() => {
    if (!newMenuOpen) return
    function onPointerDown(event: MouseEvent) {
      if (newMenuRef.current && !newMenuRef.current.contains(event.target as Node)) {
        setNewMenuOpen(false)
      }
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setNewMenuOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [newMenuOpen])

  return (
    <ShellContext.Provider value={shellValue}>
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

          <div className="dx-sidebar-new" ref={newMenuRef}>
            <button
              type="button"
              className="dx-btn dx-btn-primary dx-new-btn"
              disabled={!folderActions}
              title={folderActions ? 'Create a folder or upload files' : 'Open a folder to add items'}
              aria-expanded={newMenuOpen}
              onClick={() => setNewMenuOpen((open) => !open)}
            >
              <PlusIcon size={16} />
              New
            </button>
            {newMenuOpen && folderActions ? (
              <div className="dx-new-menu" role="menu" aria-label="Create new">
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.newFolder()
                  }}
                >
                  <FolderPlusIcon size={15} />
                  New folder
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.uploadFiles()
                  }}
                >
                  <UploadIcon size={15} />
                  Upload files
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.uploadFolder()
                  }}
                >
                  <FolderIcon size={15} />
                  Upload folder
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.importTakeout()
                  }}
                >
                  <DownloadIcon size={15} />
                  Import Google Takeout
                </button>
                <div className="dx-new-menu-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.newDocument()
                  }}
                >
                  <DocumentIcon size={15} />
                  Document
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.newSpreadsheet()
                  }}
                >
                  <SpreadsheetIcon size={15} />
                  Spreadsheet
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dx-menu-item"
                  onClick={() => {
                    setNewMenuOpen(false)
                    folderActions.newPresentation()
                  }}
                >
                  <PresentationIcon size={15} />
                  Presentation
                </button>
              </div>
            ) : null}
          </div>

          <nav className="dx-nav" aria-label="Drive">
            <Link
              to="/"
              className={`dx-nav-item${onMyDriveFilter || (onDrive && activeDriveId === rootDrive?.rootNodeId) ? ' is-active' : ''}`}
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
              to="/ask"
              className={`dx-nav-item${onAsk ? ' is-active' : ''}`}
              onClick={closeNav}
            >
              <SparkleIcon size={18} />
              <span>Ask DriveX</span>
            </Link>
            <Link
              to="/developers"
              className={`dx-nav-item${onDevelopers ? ' is-active' : ''}`}
              onClick={closeNav}
            >
              <KeyIcon size={18} />
              <span>Developers</span>
            </Link>
            {user.role === 'admin' ? (
              <Link
                to="/admin"
                className={`dx-nav-item${onAdmin ? ' is-active' : ''}`}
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
              <Link
                to="/search"
                className={`dx-search-pill${onSearch ? ' is-active' : ''}`}
                role="search"
                aria-label="Search DriveX"
                title="Search DriveX"
              >
                <SearchIcon size={15} />
                <span className="dx-search-label">Search DriveX</span>
                <kbd className="dx-kbd">{hotkeyLabel}</kbd>
              </Link>
            </div>
          </header>
          <main className="dx-main-body">{children}</main>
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
