import { createFileRoute } from '@tanstack/react-router'
import { SharedDrivesPanel } from '~/components/SharedDrivesPanel'
import { SharedWithMeView } from '~/components/SharedWithMeView'

export const Route = createFileRoute('/_app/shared')({
  component: SharedPage,
  head: () => ({ meta: [{ title: 'Shared — DriveX' }] }),
})

function SharedPage() {
  return (
    <>
      <SharedDrivesPanel />
      <SharedWithMeView />
    </>
  )
}
