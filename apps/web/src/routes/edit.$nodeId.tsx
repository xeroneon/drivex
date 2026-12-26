import { createFileRoute } from '@tanstack/react-router'
import { OnlyOfficeEditor } from '~/components/OnlyOfficeEditor'

export const Route = createFileRoute('/edit/$nodeId')({
  component: EditRoute,
  validateSearch: (search: Record<string, unknown>) => ({
    ticket: typeof search.ticket === 'string' ? search.ticket : undefined,
  }),
  head: () => ({ meta: [{ title: 'Edit — DriveX' }] }),
})

function EditRoute() {
  const { nodeId } = Route.useParams()
  const { ticket } = Route.useSearch()
  return <OnlyOfficeEditor nodeId={nodeId} ticket={ticket} />
}
