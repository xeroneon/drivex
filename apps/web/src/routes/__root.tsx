/// <reference types="vite/client" />
import type { QueryClient } from '@tanstack/react-query'
import { HeadContent, Outlet, Scripts, createRootRouteWithContext } from '@tanstack/react-router'
import tokensCss from '@drivex/ui/tokens.css?url'
import type * as React from 'react'
import appCss from '~/styles/app.css?url'
import paperSignalCss from '~/styles/paper-signal.css?url'
import paperSignalDarkCss from '~/styles/paper-signal-dark.css?url'
import { PwaEffects } from '~/components/PwaInstall'
import { initThemeScript } from '~/lib/theme'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
      { name: 'theme-color', content: '#f0efe8' },
      { title: 'DriveX' },
      { name: 'description', content: 'Your own private file drive.' },
      { name: 'apple-mobile-web-app-capable', content: 'yes' },
      { name: 'apple-mobile-web-app-title', content: 'DriveX' },
      { name: 'apple-mobile-web-app-status-bar-style', content: 'black-translucent' },
    ],
    links: [
      { rel: 'preload', href: '/fonts/archivo-var.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'preload', href: '/fonts/anton.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'preload', href: '/fonts/plex-mono-500.woff2', as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: tokensCss },
      { rel: 'stylesheet', href: appCss },
      { rel: 'stylesheet', href: paperSignalCss },
      { rel: 'stylesheet', href: paperSignalDarkCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
      { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
      { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
      { rel: 'manifest', href: '/manifest.webmanifest' },
      { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  return (
    <RootDocument>
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: initThemeScript }} />
      </head>
      <body>
        <PwaEffects />
        {children}
        <Scripts />
      </body>
    </html>
  )
}
