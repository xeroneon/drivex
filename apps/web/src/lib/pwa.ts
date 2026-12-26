type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

let deferredPrompt: InstallPromptEvent | null = null
let initialized = false
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

/** Register the PWA service worker and capture the install prompt (client only). */
export function initPwa(): void {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as InstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null
    notify()
  })
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/sw.js?v=2').catch(() => {
      // PWA support is best-effort; the app works without it.
    })
  }
}

export function subscribePwa(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function canInstallPwa(): boolean {
  return deferredPrompt !== null
}

export async function promptInstallPwa(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const prompt = deferredPrompt
  if (!prompt) return 'unavailable'
  deferredPrompt = null
  notify()
  await prompt.prompt()
  const choice = await prompt.userChoice
  notify()
  return choice.outcome
}
