import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Modal } from '../ui/Modal'

export function NameDialog({
  title,
  initialName,
  confirmLabel,
  pending,
  error,
  onCancel,
  onSubmit,
}: {
  title: string
  initialName: string
  confirmLabel: string
  pending: boolean
  error: string | null
  onCancel: () => void
  onSubmit: (name: string) => void
}) {
  const [name, setName] = useState(initialName)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const input = inputRef.current
    if (!input) return
    input.focus()
    const dot = initialName.lastIndexOf('.')
    if (dot > 0 && dot < initialName.length - 1) input.setSelectionRange(0, dot)
    else input.select()
  }, [initialName])

  const trimmed = name.trim()

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!trimmed || pending) return
    onSubmit(trimmed)
  }

  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button
            type="button"
            className="dx-btn dx-btn-secondary"
            onClick={onCancel}
            disabled={pending}
          >
            Cancel
          </button>
          <button
            type="submit"
            form="dx-name-form"
            className="dx-btn dx-btn-primary"
            disabled={!trimmed || pending}
          >
            {pending ? 'Saving…' : confirmLabel}
          </button>
        </>
      }
    >
      <form id="dx-name-form" className="dx-form" onSubmit={handleSubmit}>
        <div className="dx-field">
          <label htmlFor="dx-name-input">Name</label>
          <input
            id="dx-name-input"
            ref={inputRef}
            className="dx-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={255}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        {error ? (
          <p className="dx-alert" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  )
}
