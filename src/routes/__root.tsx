/// <reference types="vite/client" />
import * as React from 'react'
import {
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from '@tanstack/react-router'
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query'
import appCss from '~/styles/app.css?url'
import { themeInitScript } from '~/hooks/use-theme'
import { ToastProvider } from '~/components/Toast'

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient
}>()({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'Klui Board' },
      {
        name: 'description',
        content: 'Open-source, self-hosted Kanban board.',
      },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/logos/klui-white.svg', media: '(prefers-color-scheme: dark)' },
      { rel: 'icon', type: 'image/svg+xml', href: '/logos/klui-dark.svg', media: '(prefers-color-scheme: light)' },
      { rel: 'icon', type: 'image/png', href: '/logos/klui-white.png' },
    ],
    scripts: [
      {
        // Apply persisted theme before first paint to prevent FOUC.
        children: themeInitScript,
      },
    ],
  }),
  component: RootComponent,
})

function RootComponent() {
  const { queryClient } = Route.useRouteContext()
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RootDocument>
          <Outlet />
        </RootDocument>
      </ToastProvider>
    </QueryClientProvider>
  )
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}
