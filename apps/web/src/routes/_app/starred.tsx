import { createFileRoute } from '@tanstack/react-router'
import { NodeCollection } from '~/components/files/NodeCollection'
import { useStarred } from '~/hooks/files'
import { StarIcon } from '~/components/icons'

export const Route = createFileRoute('/_app/starred')({
  component: StarredPage,
  head: () => ({ meta: [{ title: 'Starred — DriveX' }] }),
})

function StarredPage() {
  const query = useStarred()
  return (
    <NodeCollection
      title="Starred"
      breadcrumbLabel="Starred"
      breadcrumbKey="__starred__"
      items={query.data?.items ?? []}
      isLoading={query.isPending}
      isError={query.isError}
      errorMessage={query.error instanceof Error ? query.error.message : null}
      onRetry={() => void query.refetch()}
      emptyTitle="No starred items yet"
      emptyText="Star files and folders to keep them handy here. Use the star on any item or the right-click menu."
      emptyIcon={<StarIcon size={30} />}
      filterActive="starred"
      live
    />
  )
}
