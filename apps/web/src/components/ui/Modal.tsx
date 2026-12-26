import { useEffect, type ReactNode } from 'react'
import { CloseIcon } from '../icons'

export function Modal({
  title,
  onClose,
  children,
  footer,
  size = 'sm',
}: {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="dx-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={`dx-modal dx-modal-${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="dx-modal-head">
          <h2 className="dx-modal-title">{title}</h2>
          <button type="button" className="dx-icon-btn" aria-label="Close" onClick={onClose}>
            <CloseIcon size={17} />
          </button>
        </header>
        <div className="dx-modal-body">{children}</div>
        {footer ? <footer className="dx-modal-foot">{footer}</footer> : null}
      </div>
    </div>
  )
}
