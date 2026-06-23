import {
  C,
  blueprintLink,
  blueprintVscodeLink,
  githubLink,
  libColor,
  vscodeLink,
  type GEdge,
  type GMeta,
  type GNode,
  type Graph,
  type GroupNode,
} from '#/lib/graph'
import { upstreamBlockers } from '#/lib/verification'

export type Selection =
  | { kind: 'module'; node: GNode }
  | { kind: 'group'; group: GroupNode }
  | null

export function DetailPanel({
  meta,
  graph,
  selection,
  onClose,
  onDrill,
  onNavigate,
}: {
  meta: GMeta
  graph: Graph
  selection: Selection
  onClose: () => void
  onDrill: (group: string) => void
  onNavigate: (moduleId: string) => void
}) {
  if (!selection) return null

  return (
    <aside className="panel slidein pointer-events-auto flex min-h-0 w-[330px] flex-col overflow-hidden">
      {selection.kind === 'module' ? (
        <ModuleDetail
          meta={meta}
          graph={graph}
          n={selection.node}
          onClose={onClose}
          onNavigate={onNavigate}
        />
      ) : (
        <GroupDetail g={selection.group} onClose={onClose} onDrill={onDrill} />
      )}
    </aside>
  )
}

function PanelHead({
  tint,
  eyebrow,
  title,
  onClose,
}: {
  tint: string
  eyebrow: string
  title: string
  onClose: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[var(--hairline)] px-4 py-3">
      <div className="min-w-0">
        <div className="eyebrow flex items-center gap-1.5" style={{ color: tint }}>
          <span className="dot" style={{ color: tint, background: tint }} />
          {eyebrow}
        </div>
        <div className="mt-1 break-all font-[var(--mono)] text-[13px] leading-tight text-[var(--ink)]">
          {title}
        </div>
      </div>
      <button
        onClick={onClose}
        className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--ink)]"
        aria-label="close"
      >
        ✕
      </button>
    </div>
  )
}

function Row({ k, v, tint }: { k: string; v: React.ReactNode; tint?: string }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className="v tabular" style={tint ? { color: tint } : undefined}>
        {v}
      </span>
    </div>
  )
}

function ModuleDetail({
  meta,
  graph,
  n,
  onClose,
  onNavigate,
}: {
  meta: GMeta
  graph: Graph
  n: GNode
  onClose: () => void
  onNavigate: (moduleId: string) => void
}) {
  const tint = libColor(n.library)
  const gh = githubLink(meta, n)
  const blockers = upstreamBlockers(graph, n.id)
  const byId = new Map(graph.nodes.map((x) => [x.id, x]))
  const imports = graph.edges
    .filter((e) => e.source === n.id)
    .map((e) => ({ other: byId.get(e.target), host: n, edge: e }))
    .filter((r): r is DepRow => !!r.other)
    .sort(byUsage)
  const importers = graph.edges
    .filter((e) => e.target === n.id)
    .map((e) => ({ other: byId.get(e.source), host: byId.get(e.source), edge: e }))
    .filter((r): r is DepRow => !!r.other && !!r.host)
    .sort(byUsage)
  return (
    <>
      <PanelHead tint={tint} eyebrow={n.library} title={n.id} onClose={onClose} />
      <div className="scroll min-h-0 flex-1 overflow-y-auto px-4 py-2">
        {n.desc ? (
          <p className="mb-1 border-b border-[var(--hairline)] pb-2 text-[11.5px] leading-snug text-[var(--ink-dim)]">
            {n.desc}
          </p>
        ) : (
          <p
            className="mb-1 border-b border-[var(--hairline)] pb-2 text-[11px]"
            style={{ color: C.bad }}
          >
            ⚠ no module docstring
          </p>
        )}
        <Row k="group" v={n.group} />
        <Row k="declarations" v={n.declCount} />
        <Row
          k="status"
          v={
            n.taint === 'sorry'
              ? `${n.sorryCount} sorry/admit`
              : n.taint === 'tainted'
                ? 'rests on a sorry'
                : 'proven to the root'
          }
          tint={n.taint === 'sorry' ? C.bad : n.taint === 'tainted' ? C.blueprint : C.ok}
        />
        {n.sorries.length > 0 && (
          <div className="flex flex-col py-1">
            {n.sorries.map((s) => (
              <div
                key={s.line}
                className="flex items-center gap-2 border-b border-[var(--hairline)] py-1 text-[11px]"
              >
                <span className="shrink-0" style={{ color: C.bad }}>
                  ◆
                </span>
                <code
                  className="min-w-0 truncate text-[var(--ink-dim)]"
                  title={`${s.name} — line ${s.line}`}
                >
                  {s.name}
                </code>
                <a
                  href={githubLink(meta, n, s.line) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto shrink-0 text-[var(--ink-faint)] hover:text-[var(--vcvio)]"
                  title={`sorry in ${s.name} on GitHub`}
                >
                  gh
                </a>
                <a
                  href={vscodeLink(meta, n.path, s.line)}
                  className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--vcvio)]"
                  title={`sorry in ${s.name} in VS Code`}
                >
                  vs
                </a>
              </div>
            ))}
          </div>
        )}
        {blockers.length > 0 ? (
          <div className="py-1">
            <div className="eyebrow mb-1.5">unproven upstream · {blockers.length}</div>
            <p className="mb-1.5 text-[10px] leading-snug text-[var(--ink-faint)]">
              {n.taint === 'sorry'
                ? 'this module also rests on these unproven dependencies'
                : 'prove these to make this module trustworthy'}{' '}
              — tap to jump.
            </p>
            <div className="flex flex-col">
              {blockers.slice(0, 8).map((b) => (
                <BlockerRow key={b.id} node={b} onNavigate={onNavigate} />
              ))}
              {blockers.length > 8 && (
                <div className="px-1 py-1 text-[10px] text-[var(--ink-faint)]">
                  +{blockers.length - 8} more upstream
                </div>
              )}
            </div>
          </div>
        ) : (
          n.taint === 'sorry' && (
            <p className="py-1 text-[11px]" style={{ color: C.ok }}>
              ✓ no unproven dependencies — closeable now.
            </p>
          )
        )}
        <Row
          k="blueprint"
          v={n.blueprint ? `${n.blueprintCount} ref` : '—'}
          tint={n.blueprint ? C.blueprint : undefined}
        />
        {n.blueprintSites.length > 0 && (
          <div className="flex flex-col py-1">
            {n.blueprintSites.map((b, i) => (
              <div
                key={`${b.file}:${b.line}:${i}`}
                className="flex items-center gap-2 border-b border-[var(--hairline)] py-1 text-[11px]"
              >
                <span className="shrink-0" style={{ color: C.blueprint }}>
                  §
                </span>
                <code
                  className="min-w-0 truncate text-[var(--ink-dim)]"
                  title={`${b.name} — ${b.file}:${b.line}`}
                >
                  {b.name}
                </code>
                <a
                  href={blueprintLink(meta, b) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto shrink-0 text-[var(--ink-faint)] hover:text-[var(--blueprint)]"
                  title={`\\lean{${b.name}} in ${b.file}`}
                >
                  gh
                </a>
                <a
                  href={blueprintVscodeLink(meta, b)}
                  className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--blueprint)]"
                  title={`blueprint ref in VS Code`}
                >
                  vs
                </a>
              </div>
            ))}
          </div>
        )}
        <Row k="lines" v={n.loc} />
        <div className="kv border-0">
          <span className="k">path</span>
        </div>
        <code className="block break-all text-[11px] leading-snug text-[var(--ink-dim)]">
          {n.path}
        </code>

        <DepList
          title={`imports · ${imports.length}`}
          rows={imports}
          meta={meta}
          onNavigate={onNavigate}
        />
        <DepList
          title={`imported by · ${importers.length}`}
          rows={importers}
          meta={meta}
          onNavigate={onNavigate}
        />
      </div>
      <div className="flex gap-2 border-t border-[var(--hairline)] px-4 py-3">
        {gh && (
          <a
            href={gh}
            target="_blank"
            rel="noreferrer"
            className="flex-1 rounded-lg border border-[var(--hairline)] py-2 text-center text-[11px] uppercase tracking-[0.12em] text-[var(--ink-dim)] transition hover:border-[var(--hairline-lit)] hover:text-[var(--ink)]"
          >
            GitHub ↗
          </a>
        )}
        <a
          href={vscodeLink(meta, n.path)}
          className="flex-1 rounded-lg border border-[var(--hairline)] py-2 text-center text-[11px] uppercase tracking-[0.12em] text-[var(--ink-dim)] transition hover:border-[var(--hairline-lit)] hover:text-[var(--ink)]"
        >
          VS Code ↗
        </a>
      </div>
    </>
  )
}

function GroupDetail({
  g,
  onClose,
  onDrill,
}: {
  g: GroupNode
  onClose: () => void
  onDrill: (group: string) => void
}) {
  const tint = libColor(g.library)
  return (
    <>
      <PanelHead tint={tint} eyebrow={`${g.library} · cluster`} title={g.id} onClose={onClose} />
      <div className="scroll min-h-0 flex-1 overflow-y-auto px-4 py-2">
        <Row k="modules" v={g.moduleCount} />
        <Row k="declarations" v={g.declCount} />
        <Row
          k="modules w/ sorry"
          v={g.sorryCount}
          tint={g.sorryCount > 0 ? C.bad : C.ok}
        />
        <Row
          k="blueprint refs"
          v={g.blueprintCount || '—'}
          tint={g.blueprint ? C.blueprint : undefined}
        />
        <Row k="imported by" v={g.inDegree} />
        <Row k="imports" v={g.outDegree} />
      </div>
      <div className="border-t border-[var(--hairline)] px-4 py-3">
        <button
          onClick={() => onDrill(g.id)}
          className="w-full rounded-lg py-2 text-center text-[11px] uppercase tracking-[0.14em] text-[var(--bg)] transition"
          style={{ background: tint, boxShadow: `0 0 18px -4px ${tint}` }}
        >
          Drill into modules →
        </button>
      </div>
    </>
  )
}

// --- upstream blockers (the sorries that taint this module) ------------------

function BlockerRow({
  node,
  onNavigate,
}: {
  node: GNode
  onNavigate: (moduleId: string) => void
}) {
  const leaf = node.id.split('.').slice(-2).join('.')
  return (
    <button
      onClick={() => onNavigate(node.id)}
      title={node.id}
      className="flex items-center gap-2 border-b border-[var(--hairline)] py-1 text-left text-[11px]"
    >
      <span
        className="dot shrink-0"
        style={{ color: libColor(node.library), background: libColor(node.library) }}
      />
      <span className="min-w-0 truncate text-[var(--ink-dim)] hover:text-[var(--ink)]">
        {leaf}
      </span>
      <span className="ml-auto shrink-0 tabular text-[10px]" style={{ color: C.bad }}>
        {node.sorryCount}◆
      </span>
    </button>
  )
}

// --- dependency lists (imports / imported-by, with concrete-usage links) -----

interface DepRow {
  /** the module to navigate to */
  other: GNode
  /** the module whose file contains the usage/import line */
  host: GNode
  edge: GEdge
}

/** Resolved-usage rows first, then alphabetical. */
function byUsage(a: DepRow, b: DepRow): number {
  const ua = a.edge.usageLine ? 0 : 1
  const ub = b.edge.usageLine ? 0 : 1
  return ua - ub || a.other.id.localeCompare(b.other.id)
}

function DepList({
  title,
  rows,
  meta,
  onNavigate,
}: {
  title: string
  rows: DepRow[]
  meta: GMeta
  onNavigate: (moduleId: string) => void
}) {
  if (!rows.length) return null
  return (
    <div className="mt-4">
      <div className="eyebrow mb-1.5">{title}</div>
      <div className="flex flex-col">
        {rows.map((r) => (
          <DepRowItem key={r.edge.id} row={r} meta={meta} onNavigate={onNavigate} />
        ))}
      </div>
    </div>
  )
}

function DepRowItem({
  row,
  meta,
  onNavigate,
}: {
  row: DepRow
  meta: GMeta
  onNavigate: (moduleId: string) => void
}) {
  const { other, host, edge } = row
  const line = edge.usageLine ?? edge.line
  const gh = githubLink(meta, host, line)
  const vs = vscodeLink(meta, host.path, line)
  const leaf = other.id.split('.').slice(-2).join('.')
  return (
    <div className="flex items-center gap-2 border-b border-[var(--hairline)] py-1 text-[11.5px]">
      <button
        onClick={() => onNavigate(other.id)}
        className="flex min-w-0 items-center gap-1.5 text-left"
        title={other.id}
      >
        <span
          className="dot shrink-0"
          style={{ color: libColor(other.library), background: libColor(other.library) }}
        />
        <span className="truncate text-[var(--ink-dim)] hover:text-[var(--ink)]">
          {leaf}
        </span>
      </button>
      <span className="ml-auto shrink-0 text-[10px] text-[var(--ink-faint)]">
        {edge.usageName ? `${edge.usageName} · L${line}` : `import · L${line}`}
      </span>
      {gh && (
        <a
          href={gh}
          target="_blank"
          rel="noreferrer"
          className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--vcvio)]"
          title="open the usage on GitHub"
        >
          gh
        </a>
      )}
      <a
        href={vs}
        className="shrink-0 text-[var(--ink-faint)] hover:text-[var(--vcvio)]"
        title="open the usage in VS Code"
      >
        vs
      </a>
    </div>
  )
}
