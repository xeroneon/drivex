import { Link } from '@tanstack/react-router'
import { useMe } from '~/hooks/useAuth'
import { ClockIcon, FolderIcon, StarIcon, TrashIcon, UsersIcon } from './icons'

export type DriveFilter = 'all' | 'recent' | 'starred' | 'shared' | 'trash'

/**
 * My Drive filter tabs. These replace the former sidebar destinations for
 * Recent, Starred, Shared with me and Trash so every view is a filter over the
 * same drive content area.
 */
export function DriveFilterBar({ active }: { active: DriveFilter }) {
  const me = useMe()
  const root =
    me.data?.drives.find((drive) => drive.kind === 'personal') ?? me.data?.drives[0]
  if (!root) return null

  const tabClass = (key: DriveFilter) => `dx-filter-tab${active === key ? ' is-active' : ''}`
  const current = (key: DriveFilter) => (active === key ? 'page' : undefined)

  return (
    <nav className="dx-filter-bar" aria-label="My Drive filters">
      <Link
        to="/f/$nodeId"
        params={{ nodeId: root.rootNodeId }}
        className={tabClass('all')}
        aria-current={current('all')}
      >
        <FolderIcon size={15} />
        <span>All files</span>
      </Link>
      <Link to="/recent" className={tabClass('recent')} aria-current={current('recent')}>
        <ClockIcon size={15} />
        <span>Recent</span>
      </Link>
      <Link to="/starred" className={tabClass('starred')} aria-current={current('starred')}>
        <StarIcon size={15} />
        <span>Starred</span>
      </Link>
      <Link to="/shared" className={tabClass('shared')} aria-current={current('shared')}>
        <UsersIcon size={15} />
        <span>Shared with me</span>
      </Link>
      <Link to="/trash" className={tabClass('trash')} aria-current={current('trash')}>
        <TrashIcon size={15} />
        <span>Trash</span>
      </Link>
    </nav>
  )
}
