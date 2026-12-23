import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/')({
  component: Home,
})

function Home() {
  return (
    <main className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] text-[var(--color-fg)]">
      <div className="text-center space-y-4 px-6">
        <h1 className="text-4xl font-semibold tracking-tight">Klui Board</h1>
        <p className="text-[var(--color-muted)] max-w-md">
          Open-source, self-hosted Kanban. Wave 1 scaffold is running.
        </p>
        <div className="flex items-center justify-center gap-3 text-sm text-[var(--color-muted)]">
          <a href="/api/health" className="underline underline-offset-4 hover:text-[var(--color-fg)]">
            /api/health
          </a>
          <span aria-hidden="true">·</span>
          <a href="/api/config" className="underline underline-offset-4 hover:text-[var(--color-fg)]">
            /api/config
          </a>
        </div>
      </div>
    </main>
  )
}
