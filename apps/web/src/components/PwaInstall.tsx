import { useEffect, useSyncExternalStore } from 'react'
import { canInstallPwa, initPwa, promptInstallPwa, subscribePwa } from '~/lib/pwa'
import { DownloadIcon } from './icons'

export function PwaEffects() {
  useEffect(() => {
    initPwa()
  }, [])
  return null
}

/** Sidebar button shown only when the browser has offered an install prompt. */
export function InstallAppButton() {
  const installable = useSyncExternalStore(subscribePwa, canInstallPwa, () => false)
  if (!installable) return null
  return (
    <button
      type="button"
      className="dx-btn dx-btn-secondary dx-install-btn"
      onClick={() => void promptInstallPwa()}
    >
      <DownloadIcon size={15} />
      Install app
    </button>
  )
}
