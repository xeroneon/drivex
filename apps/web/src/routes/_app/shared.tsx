import { createFileRoute } from '@tanstack/react-router'
import { SharedWithMeView } from '~/components/SharedWithMeView'

export const Route = createFileRoute('/_app/shared')({
  component: SharedWithMeView,
  head: () => ({ meta: [{ title: 'Shared with me — DriveX' }] }),
})
