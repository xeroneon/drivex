import { createFileRoute } from '@tanstack/react-router'
import { TrashView } from '~/components/files/TrashView'

export const Route = createFileRoute('/_app/trash')({
  component: TrashView,
  head: () => ({ meta: [{ title: 'Trash — DriveX' }] }),
})
