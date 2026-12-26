import { createFileRoute } from '@tanstack/react-router'
import { PublicLinkView } from '~/components/PublicLinkView'

export const Route = createFileRoute('/s/$token')({
  component: PublicLinkRoute,
  head: () => ({ meta: [{ title: 'Shared link — DriveX' }] }),
})

function PublicLinkRoute() {
  const { token } = Route.useParams()
  return <PublicLinkView token={token} />
}
