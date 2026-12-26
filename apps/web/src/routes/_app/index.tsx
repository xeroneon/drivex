import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect } from 'react'
import { SplashScreen } from '~/components/SplashScreen'
import { useMe } from '~/hooks/useAuth'

export const Route = createFileRoute('/_app/')({
  component: DriveHome,
  head: () => ({ meta: [{ title: 'My Drive — DriveX' }] }),
})

function DriveHome() {
  const me = useMe()
  const navigate = useNavigate()
  const rootId = me.data?.drives[0]?.rootNodeId

  useEffect(() => {
    if (rootId) void navigate({ to: '/f/$nodeId', params: { nodeId: rootId }, replace: true })
  }, [rootId, navigate])

  return <SplashScreen label="Loading your drive…" />
}
