import { createFileRoute } from '@tanstack/react-router'
import { AuthScreen } from '~/components/AuthScreen'

export const Route = createFileRoute('/login')({
  component: AuthScreen,
  head: () => ({ meta: [{ title: 'Sign in — DriveX' }] }),
})
