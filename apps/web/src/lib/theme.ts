import { useSyncExternalStore } from 'react'

export type ThemePref = 'system' | 'light' | 'dark'
export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'drivex-theme'
const META_LIGHT = '#f0efe8'
const META_DARK = '#11120e'

function readStored(): ThemePref {
  if (typeof window === 'undefined') return 'system'
  try {
    const value = window.localStorage.getItem(STORAGE_KEY)
    if (value === 'light' || value === 'dark' || value === 'system') return value
  } catch {
    // Storage can be unavailable in private contexts; fall back to System.
  }
  return 'system'
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

let pref: ThemePref = readStored()
let systemDark = systemPrefersDark()
const listeners = new Set<() => void>()

function resolve(): ResolvedTheme {
  if (pref === 'dark') return 'dark'
  if (pref === 'light') return 'light'
  return systemDark ? 'dark' : 'light'
}

export function applyTheme(): void {
  if (typeof document === 'undefined') return
  const resolved = resolve()
  const root = document.documentElement
  if (root.dataset.theme !== resolved) root.dataset.theme = resolved
  root.style.colorScheme = resolved
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', resolved === 'dark' ? META_DARK : META_LIGHT)
}

function emit(): void {
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  applyTheme()
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  mq.addEventListener('change', (event) => {
    systemDark = event.matches
    applyTheme()
    emit()
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    pref = readStored()
    applyTheme()
    emit()
  })
}

export function getThemePref(): ThemePref {
  return pref
}

export function getResolvedTheme(): ResolvedTheme {
  return resolve()
}

export function setThemePref(next: ThemePref): void {
  pref = next
  try {
    window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Ignore storage write failures; the in-memory preference still applies.
  }
  applyTheme()
  emit()
}

function subscribeTheme(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getThemeSnapshot(): string {
  return `${pref}:${resolve()}`
}

export function useTheme(): {
  pref: ThemePref
  resolved: ResolvedTheme
  setPref: (next: ThemePref) => void
} {
  // Snapshot is a primitive string so useSyncExternalStore stays stable across renders.
  const snapshot = useSyncExternalStore(subscribeTheme, getThemeSnapshot, () => 'system:light')
  const [currentPref, resolved] = snapshot.split(':') as [ThemePref, ResolvedTheme]
  return { pref: currentPref, resolved, setPref: setThemePref }
}

/** Runs inline in <head> before first paint so there is no light/dark flash. */
export const initThemeScript = `(function(){try{var k='drivex-theme',p=localStorage.getItem(k);if(p!=='light'&&p!=='dark'&&p!=='system')p='system';var d=p==='dark'||(p==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.style.colorScheme=d?'dark':'light';var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content',d?'${META_DARK}':'${META_LIGHT}');}catch(e){}})();`
