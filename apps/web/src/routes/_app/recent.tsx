import { createFileRoute } from '@tanstack/react-router'
import { NodeCollection } from '~/components/files/NodeCollection'
import { useRecent } from '~/hooks/files'
import { ClockIcon } from '~/components/icons'

export const Route = createFileRoute('/_app/recent')({
  component: RecentPage,
  head: () => ({ meta: [{ title: 'Recent — DriveX' }] }),
})

function RecentPage() {
  const query = useRecent()
  return (
    <NodeCollection
      title="Recent"
      breadcrumbLabel="Recent"
      breadcrumbKey="__recent__"
      items={query.data?.items ?? []}
      isLoading={query.isPending}
      isError={query.isError}
      errorMessage={query.error instanceof Error ? query.error.message : null}
      onRetry={() => void query.refetch()}
      emptyTitle="Nothing recent yet"
      emptyText="Files you open or preview show up here, most recent first."
      emptyIcon={<ClockIcon size={30} />}
      filterActive="recent"
      live
    />
  )
}
