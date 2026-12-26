import { createFileRoute } from '@tanstack/react-router'
import { DevelopersView } from '~/components/DevelopersView'

export const Route = createFileRoute('/_app/developers')({
  component: DevelopersView,
  head: () => ({ meta: [{ title: 'Developers — DriveX' }] }),
})
