import { useMemo, useState } from 'react'
import { C, libColor, type Graph, type GNode } from '#/lib/graph'

type Filter = 'sorry' | 'ready' | 'uncovered'
type SortKey = 'sorryCount' | 'declCount'

const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'sorry', label: 'Has sorry' },
  { id: 'ready', label: 'Ready to close' },
  { id: 'uncovered', label: 'Blueprint-uncovered' },
]

const SORTS: Array<{ id: SortKey; label: string }> = [
  { id: 'sorryCount', label: 'sorry' },
  { id: 'declCount', label: 'decls' },
]

/**
 * Slide-in work queue listing modules that still need attention. The graph is
 * for comprehension; this drawer turns the "modules w/ sorry" KPI into an
 * actionable, keyboard-navigable list. Selecting a row calls {@link onSelect}
 * with the module id so the host can focus and select that node.
 */
export function WorklistDrawer({
  graph,
  readyIds,
  open,
  onSelect,
  onClose,
}: {
  graph: Graph
  /** closeable-now sorry modules (from the verification report) */
  readyIds: string[]
  open: boolean
  onSelect: (moduleId: string) => void
  onClose: () => void
}) {
  const [filter, setFilter] = useState<Filter>('sorry')
  const [sortKey, setSortKey] = useState<SortKey>('sorryCount')

  const rows = useMemo<GNode[]>(() => {
    const ready = new Set(readyIds)
    const matches = (n: GNode) =>
      filter === 'sorry'
        ? n.sorryCount > 0
        : filter === 'ready'
          ? ready.has(n.id)
          : n.blueprint === false
    return graph.nodes
      .filter(matches)
      .sort((a, b) => b[sortKey] - a[sortKey] || a.id.localeCompare(b.id))
  }, [graph, readyIds, filter, sortKey])

  if (!open) return null

  return (
    <aside className="panel slidein pointer-events-auto flex min-h-0 w-[340px] flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
        <div className="min-w-0">
          <div className="eyebrow" style={{ color: C.bad }}>
            worklist
          </div>
          <div className="mt-1 text-[13px] leading-tight text-[var(--ink)]">
            {rows.length} module{rows.length === 1 ? '' : 's'}
          </div>
        </div>
        <button
          onClick={onClose}
          className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--ink)]"
          aria-label="close worklist"
        >
          ✕
        </button>
      </div>

      <div className="flex flex-col gap-2 border-b border-[var(--hairline)] px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="eyebrow shrink-0">filter</span>
          <div className="flex flex-wrap items-center gap-1">
            {FILTERS.map((f) => (
              <Pill
                key={f.id}
                active={filter === f.id}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </Pill>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="eyebrow shrink-0">sort</span>
          <div className="flex items-center gap-1">
            {SORTS.map((s) => (
              <Pill
                key={s.id}
                active={sortKey === s.id}
                onClick={() => setSortKey(s.id)}
              >
                {s.label} ↓
              </Pill>
            ))}
          </div>
        </div>
      </div>

      <div className="scroll flex min-h-0 flex-1 flex-col overflow-y-auto py-1">
        {rows.length === 0 ? (
          <div className="px-4 py-6 text-center text-[11px] text-[var(--ink-faint)]">
            nothing matches this filter
          </div>
        ) : (
          rows.map((n) => (
            <WorklistRow
              key={n.id}
              node={n}
              metric={sortKey}
              onSelect={() => onSelect(n.id)}
            />
          ))
        )}
      </div>
    </aside>
  )
}

function WorklistRow({
  node,
  metric,
  onSelect,
}: {
  node: GNode
  metric: SortKey
  onSelect: () => void
}) {
  const tint = libColor(node.library)
  const dot = node.id.lastIndexOf('.')
  const head = dot >= 0 ? node.id.slice(0, dot + 1) : ''
  const leaf = dot >= 0 ? node.id.slice(dot + 1) : node.id
  const count = metric === 'sorryCount' ? node.sorryCount : node.declCount
  const badge = metric === 'sorryCount' ? (node.sorryCount > 0 ? C.bad : C.ok) : tint

  return (
    <button
      onClick={onSelect}
      title={node.id}
      className="group flex w-full items-center gap-2 px-4 py-1.5 text-left transition hover:bg-[var(--hairline)]"
    >
      <span
        className="h-3 w-[3px] shrink-0 rounded-full"
        style={{ background: tint }}
        aria-hidden
      />
      <span className="flex min-w-0 flex-1 items-baseline font-[var(--mono)] text-[11.5px] leading-tight">
        <span className="truncate text-[var(--ink-faint)]">{head}</span>
        <span className="shrink-0 text-[var(--ink)]">{leaf}</span>
      </span>
      <span
        className="tabular shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium leading-none"
        style={{ color: badge, background: `color-mix(in srgb, ${badge} 16%, transparent)` }}
      >
        {count}
      </span>
    </button>
  )
}

function Pill({
  children,
  onClick,
  active,
}: {
  children: React.ReactNode
  onClick: () => void
  active: boolean
}) {
  return (
    <button
      onClick={onClick}
      className="rounded-md px-2 py-1 text-[10px] uppercase tracking-[0.12em] transition"
      style={{
        color: active ? 'var(--bg)' : 'var(--ink-faint)',
        background: active ? 'var(--ink-dim)' : 'transparent',
      }}
    >
      {children}
    </button>
  )
}
