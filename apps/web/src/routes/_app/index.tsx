import { createFileRoute } from '@tanstack/react-router'
import { MyDriveHome } from '~/components/MyDriveHome'

export const Route = createFileRoute('/_app/')({
  component: MyDriveHome,
  head: () => ({ meta: [{ title: 'My Drive — DriveX' }] }),
})
