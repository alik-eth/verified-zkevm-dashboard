import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import type { Graph } from '#/lib/graph'
import { Dashboard } from '#/components/Dashboard'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  const [graph, setGraph] = useState<Graph | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    // `no-cache` forces revalidation so a fresh `pnpm regen` always shows up,
    // instead of the browser serving a stale graph.json from disk cache.
    fetch('/graph.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw new Error(`graph.json → HTTP ${r.status}`)
        return r.json()
      })
      .then((g: Graph) => alive && setGraph(g))
      .catch(
        (e: unknown) => alive && setError(e instanceof Error ? e.message : String(e)),
      )
    return () => {
      alive = false
    }
  }, [])

  if (error) return <Splash error={error} />
  if (!graph) return <Splash />
  return <Dashboard graph={graph} />
}

function Splash({ error }: { error?: string }) {
  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-hidden">
      <div className="console-bg" />
      <div className="console-grid" />
      <div className="relative flex flex-col items-center gap-4 text-center">
        <div className="tk text-[15px] text-[var(--ink)]">Proof Console</div>
        {error ? (
          <div className="panel max-w-[420px] px-5 py-4">
            <div className="eyebrow mb-2" style={{ color: 'var(--bad)' }}>
              graph data unavailable
            </div>
            <p className="text-[12px] leading-relaxed text-[var(--ink-dim)]">{error}</p>
            <p className="mt-3 text-[12px] text-[var(--ink-faint)]">
              Run <code className="text-[var(--vcvio)]">pnpm regen</code> to build{' '}
              <code>public/graph.json</code> from the vendored submodules.
            </p>
          </div>
        ) : (
          <div className="eyebrow flex items-center gap-2 text-[var(--ink-dim)]">
            <span
              className="dot live"
              style={{ color: 'var(--vcvio)', background: 'var(--vcvio)' }}
            />
            loading proof graph
          </div>
        )}
      </div>
    </div>
  )
}
