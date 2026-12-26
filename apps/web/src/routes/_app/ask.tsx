import { createFileRoute } from '@tanstack/react-router'
import { AskView } from '~/components/AskView'

export const Route = createFileRoute('/_app/ask')({
  component: AskView,
  head: () => ({ meta: [{ title: 'Ask DriveX' }] }),
})
