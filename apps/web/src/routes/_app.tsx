import { Outlet, createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { AppShell } from '~/components/AppShell'
import { SplashScreen } from '~/components/SplashScreen'
import { ToastProvider } from '~/components/Toast'
import { UploadProvider } from '~/components/UploadProvider'
import { useMe } from '~/hooks/useAuth'

export const Route = createFileRoute('/_app')({
  component: AppLayout,
})

function AppLayout() {
  const me = useMe()
  const navigate = useNavigate()
  const signedOut = !me.isPending && !me.isError && me.data === null

  useEffect(() => {
    if (signedOut) void navigate({ to: '/login', replace: true })
  }, [signedOut, navigate])

  if (me.isPending) return <SplashScreen label="Loading your drive…" />
  if (me.isError) {
    return <SplashScreen error={me.error} onRetry={() => void me.refetch()} />
  }
  if (!me.data) return <SplashScreen label="Redirecting to sign in…" />

  return (
    <ToastProvider>
      <UploadProvider>
        <AppShell me={me.data}>
          <Outlet />
        </AppShell>
      </UploadProvider>
    </ToastProvider>
  )
}
