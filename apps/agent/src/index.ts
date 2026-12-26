import { isAbsolute, resolve } from 'node:path'
import { agentRootExists, createAgentServer } from './server.ts'

const root = (process.env.DRIVEX_AGENT_ROOT ?? '').trim()
const token = (process.env.DRIVEX_AGENT_TOKEN ?? '').trim()
const port = Number(process.env.DRIVEX_AGENT_PORT ?? 3210)
const host = (process.env.DRIVEX_AGENT_HOST ?? '0.0.0.0').trim() || '0.0.0.0'

if (!root || !isAbsolute(root)) {
  console.error('drivex-agent: set DRIVEX_AGENT_ROOT to the absolute directory to serve')
  process.exit(1)
}
if (!agentRootExists(root)) {
  console.error(`drivex-agent: root does not exist or is not a directory: ${root}`)
  process.exit(1)
}
if (!token) {
  console.error('drivex-agent: set DRIVEX_AGENT_TOKEN to a shared secret')
  process.exit(1)
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('drivex-agent: DRIVEX_AGENT_PORT must be a valid TCP port')
  process.exit(1)
}

const resolvedRoot = resolve(root)
const server = createAgentServer({ root: resolvedRoot, token })
server.listen(port, host, () => {
  console.log(`drivex-agent listening on http://${host}:${port} (root ${resolvedRoot})`)
})

function shutdown(signal: string): void {
  console.log(`drivex-agent: ${signal}, shutting down`)
  server.close(() => process.exit(0))
  setTimeout(() => process.exit(0), 2000).unref()
}
process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
