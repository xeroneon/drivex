import type { AskAnswer } from '@drivex/contract'
import { useQuery } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { useShell } from './ShellContext'
import { SparkleIcon } from './icons'
import { ApiClientError, askDriveX, fetchAiStatus, nodeContentUrl } from '~/lib/api'

const EXAMPLES = [
  'Summarize the latest project notes',
  'What did we decide about the budget?',
  'Find files about the team offsite',
]

export function AskView() {
  const { setBreadcrumb, setFolderActions } = useShell()
  const statusQuery = useQuery({
    queryKey: ['ai-status'] as const,
    queryFn: ({ signal }) => fetchAiStatus(signal),
  })
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AskAnswer | null>(null)

  useEffect(() => {
    setFolderActions(null)
    setBreadcrumb([{ id: '__ask__', name: 'Ask DriveX' }])
  }, [setBreadcrumb, setFolderActions])

  async function runAsk(text: string) {
    const trimmed = text.trim()
    if (!trimmed || pending) return
    setPending(true)
    setError(null)
    setResult(null)
    try {
      setResult(await askDriveX(trimmed))
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Could not get an answer. Try again.')
    } finally {
      setPending(false)
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void runAsk(question)
  }

  const configured = statusQuery.data?.configured === true
  const model = statusQuery.data?.model

  return (
    <div className="dx-content dx-ask">
      <header className="dx-page-head">
        <div className="dx-page-heading">
          <h1 className="dx-page-title">Ask DriveX</h1>
          <p className="dx-page-sub">
            Answers grounded in excerpts from files you can access, using your server’s own inference endpoint.
          </p>
        </div>
      </header>

      {statusQuery.isPending ? (
        <p className="dx-dev-empty">Checking AI configuration…</p>
      ) : statusQuery.isError ? (
        <div className="dx-alert" role="alert">
          {statusQuery.error instanceof Error ? statusQuery.error.message : 'Could not check AI configuration.'}
        </div>
      ) : !configured ? (
        <section className="dx-dev-card">
          <div className="dx-dev-card-head">
            <div>
              <h2 className="dx-dev-card-title">AI is not configured yet</h2>
              <p className="dx-dev-card-sub">
                Set <code>DRIVEX_AI_BASE_URL</code> (an OpenAI-compatible endpoint, e.g. your local Ollama or
                OpenCode Go), <code>DRIVEX_AI_MODEL</code>, and optionally <code>DRIVEX_AI_API_KEY</code> on the API
                container, then restart it.
              </p>
            </div>
          </div>
        </section>
      ) : (
        <>
          <form className="dx-ask-form dx-ask-composer" onSubmit={(event) => void onSubmit(event)}>
            <label className="dx-ask-label" htmlFor="dx-ask-question">
              Ask a question about your files
            </label>
            <textarea
              id="dx-ask-question"
              className="dx-input dx-ask-input"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="What did we decide about the launch budget?"
              maxLength={1000}
              rows={3}
              disabled={pending}
            />
            {!result && !pending ? (
              <div className="dx-ask-suggestions" aria-label="Example questions">
                {EXAMPLES.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    className="dx-chip-btn"
                    onClick={() => {
                      setQuestion(suggestion)
                      void runAsk(suggestion)
                    }}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="dx-ask-actions">
              <button
                type="submit"
                className="dx-btn dx-btn-primary"
                disabled={pending || !question.trim()}
                aria-busy={pending}
              >
                {pending ? <span className="dx-spinner" aria-hidden="true" /> : <SparkleIcon size={15} />}
                {pending ? 'Thinking…' : 'Ask'}
              </button>
              <span className="dx-ask-hint">Searches names and indexed text (text, PDF, Office).</span>
              {model ? <span className="dx-ask-model-note">On {model}</span> : null}
            </div>
          </form>

          {error ? (
            <div className="dx-alert" role="alert">
              {error}
            </div>
          ) : null}

          {result ? (
            <section className="dx-dev-card dx-ask-answer" aria-label="Answer">
              <div className="dx-ask-answer-head">
                <SparkleIcon size={15} />
                <span>Answer</span>
                {result.model ? <span className="dx-ask-answer-model">{result.model}</span> : null}
              </div>
              <div className="dx-ask-answer-body">{result.answer}</div>
              {result.citations.length > 0 ? (
                <div className="dx-ask-citations">
                  <h3 className="dx-share-heading">Sources used</h3>
                  <ol>
                    {result.citations.map((citation, index) => (
                      <li key={citation.nodeId}>
                        <a
                          className="dx-link"
                          href={nodeContentUrl(citation.nodeId, 'inline')}
                          target="_blank"
                          rel="noreferrer"
                        >
                          [{index + 1}] {citation.name}
                        </a>
                        <span className="dx-ask-snippet">{citation.snippet}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : (
                <p className="dx-dev-empty">No file excerpts matched this question.</p>
              )}
            </section>
          ) : null}

        </>
      )}
    </div>
  )
}
