import { createFileRoute } from '@tanstack/react-router'
import { AdminView } from '~/components/AdminView'

export const Route = createFileRoute('/_app/admin')({
  component: AdminView,
  head: () => ({ meta: [{ title: 'Users & quotas — DriveX' }] }),
})
