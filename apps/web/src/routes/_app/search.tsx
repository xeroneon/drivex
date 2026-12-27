import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { NodeCollection } from '~/components/files/NodeCollection'
import { SearchIcon } from '~/components/icons'
import { useSearch } from '~/hooks/files'
import { ApiClientError } from '~/lib/api'

const SUGGESTIONS = [
  { label: 'Images', value: 'type:image' },
  { label: 'Documents', value: 'type:document' },
  { label: 'Spreadsheets', value: 'type:spreadsheet' },
  { label: 'Starred', value: 'is:starred' },
  { label: 'Owned by me', value: 'owner:me' },
  { label: 'Trash', value: 'is:trashed' },
]

const SEARCH_DEBOUNCE_MS = 300

export const Route = createFileRoute('/_app/search')({
  component: SearchPage,
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === 'string' ? search.q : undefined,
  }),
  head: () => ({ meta: [{ title: 'Search — DriveX' }] }),
})

function SearchPage() {
  const { q = '' } = Route.useSearch()
  const navigate = useNavigate({ from: '/search' })
  const [input, setInput] = useState(q)
  const query = useSearch(q)
  const trimmed = input.trim()

  // Keep the field in sync when the URL changes from outside (chips, back/forward)
  // without clobbering a trailing space the user is still typing.
  useEffect(() => {
    setInput((current) => (current.trim() === q ? current : q))
  }, [q])

  // Search as you type: debounce input → URL q → query.
  useEffect(() => {
    if (trimmed === q) return
    const timer = window.setTimeout(() => {
      void navigate({
        to: '/search',
        search: trimmed ? { q: trimmed } : {},
        replace: true,
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [trimmed, q, navigate])

  function submit(event: FormEvent) {
    event.preventDefault()
    void navigate({ to: '/search', search: trimmed ? { q: trimmed } : {}, replace: true })
  }

  const tokens = trimmed ? trimmed.split(/\s+/) : []
  const isSuggestionActive = (value: string) => tokens.includes(value)

  function applySuggestion(value: string) {
    const nextTokens = isSuggestionActive(value)
      ? tokens.filter((token) => token !== value)
      : [...tokens, value]
    const next = nextTokens.join(' ')
    setInput(next)
    void navigate({ to: '/search', search: next ? { q: next } : {}, replace: true })
  }

  const data = query.data
  const active = q.trim().length > 0
  // `placeholderData` keeps the previous results while the next debounced query
  // loads — but a cleared search must not keep showing them.
  const items = active ? (data?.items ?? []) : []
  const errors = active ? (data?.errors ?? []) : []
  const debouncing = trimmed !== q

  const topContent = (
    <div className="dx-search-panel">
      <form className="dx-search-form" onSubmit={submit}>
        <span className="dx-search-form-icon" aria-hidden="true">
          <SearchIcon size={17} />
        </span>
        <input
          className="dx-input dx-search-input"
          type="search"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Search files and contents…"
          aria-label="Search your drive"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm">
          Search
        </button>
      </form>
      <div className="dx-search-chips" aria-label="Search filters">
        {SUGGESTIONS.map((suggestion) => {
          const active = isSuggestionActive(suggestion.value)
          return (
            <button
              key={suggestion.value}
              type="button"
              className={`dx-chip-btn${active ? ' is-active' : ''}`}
              aria-pressed={active}
              title={active ? `Remove ${suggestion.label} filter` : `Add ${suggestion.label} filter`}
              onClick={() => applySuggestion(suggestion.value)}
            >
              {suggestion.label}
            </button>
          )
        })}
      </div>
      {errors.length > 0 ? (
        <div className="dx-search-errors" role="status">
          {errors.map((message) => (
            <span key={message}>{message}</span>
          ))}
        </div>
      ) : null}
    </div>
  )

  return (
    <NodeCollection
      title="Search"
      breadcrumbLabel="Search"
      breadcrumbKey="__search__"
      items={items}
      isLoading={(query.isPending && q.trim().length > 0 && items.length === 0) || (debouncing && trimmed.length > 0 && items.length === 0)}
      isError={query.isError}
      errorMessage={query.error instanceof ApiClientError ? query.error.message : null}
      onRetry={() => void query.refetch()}
      emptyTitle={q.trim() ? 'No matching files' : 'Search your drive'}
      emptyText={
        q.trim()
          ? 'Try fewer words or a different filter. Search covers file and folder names plus text inside supported files (text, PDF, Word/Excel/PowerPoint).'
          : 'Start typing to search names and file contents, or pick a filter like type:image, is:starred or owner:me.'
      }
      emptyIcon={<SearchIcon size={30} />}
      live={q.trim().length > 0}
      topContent={topContent}
    />
  )
}
