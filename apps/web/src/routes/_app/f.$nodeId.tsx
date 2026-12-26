import { createFileRoute } from '@tanstack/react-router'
import { FolderBrowser } from '~/components/files/FolderBrowser'

export const Route = createFileRoute('/_app/f/$nodeId')({
  component: FolderRoute,
  head: () => ({ meta: [{ title: 'My Drive — DriveX' }] }),
})

function FolderRoute() {
  const { nodeId } = Route.useParams()
  return <FolderBrowser key={nodeId} nodeId={nodeId} />
}
