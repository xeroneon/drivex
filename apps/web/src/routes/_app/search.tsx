import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type FormEvent } from 'react'
import { NodeCollection } from '~/components/files/NodeCollection'
import { SearchIcon } from '~/components/icons'
import { useSearch } from '~/hooks/files'
import { ApiClientError } from '~/lib/api'

const SUGGESTIONS = [
  'type:image',
  'type:document',
  'type:spreadsheet',
  'is:starred',
  'owner:me',
  'is:trashed',
  'modified:>2026-01-01',
]

export const Route = createFileRoute('/_app/search')({
  component: SearchPage,
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === 'string' ? search.q : undefined,
  }),
  head: () => ({ meta: [{ title: 'Search — DriveX' }] }),
})

function SearchPage() {
  const { q = '' } = Route.useSearch()
  const navigate = useNavigate()
  const [input, setInput] = useState(q)
  const query = useSearch(q)

  useEffect(() => {
    setInput(q)
  }, [q])

  function submit(event: FormEvent) {
    event.preventDefault()
    const next = input.trim()
    void navigate({ to: '/search', search: next ? { q: next } : {} })
  }

  function applySuggestion(suggestion: string) {
    const next = input.trim() ? `${input.trim()} ${suggestion}` : suggestion
    setInput(next)
    void navigate({ to: '/search', search: { q: next } })
  }

  const data = query.data
  const items = data?.items ?? []
  const errors = data?.errors ?? []

  const topContent = (
    <div className="dx-search-panel">
      <form className="dx-search-form" onSubmit={submit}>
        <span className="dx-search-form-icon">
          <SearchIcon size={18} />
        </span>
        <input
          className="dx-input dx-search-input"
          type="search"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Search by name, then refine with filters…"
          aria-label="Search your drive"
          autoFocus
          autoComplete="off"
          spellCheck={false}
        />
        <button type="submit" className="dx-btn dx-btn-primary dx-btn-sm">
          Search
        </button>
      </form>
      <div className="dx-search-chips" aria-label="Search filters">
        {SUGGESTIONS.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            className="dx-chip-btn"
            onClick={() => applySuggestion(suggestion)}
          >
            {suggestion}
          </button>
        ))}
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
      isLoading={query.isPending && q.trim().length > 0}
      isError={query.isError}
      errorMessage={query.error instanceof ApiClientError ? query.error.message : null}
      onRetry={() => void query.refetch()}
      emptyTitle={q.trim() ? 'No matching files' : 'Search your drive'}
      emptyText={
        q.trim()
          ? 'Try fewer words or a different filter. Search covers file and folder names in your drives.'
          : 'Search by file name and combine filters like type:image, is:starred, owner:me or modified:>2026-01-01.'
      }
      emptyIcon={<SearchIcon size={30} />}
      live={q.trim().length > 0}
      topContent={topContent}
    />
  )
}
