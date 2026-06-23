import {
  C,
  githubLink,
  libColor,
  vscodeLink,
  type GMeta,
  type GNode,
  type GroupNode,
} from '#/lib/graph'

export type Selection =
  | { kind: 'module'; node: GNode }
  | { kind: 'group'; group: GroupNode }
  | null

export function DetailPanel({
  meta,
  selection,
  onClose,
  onDrill,
}: {
  meta: GMeta
  selection: Selection
  onClose: () => void
  onDrill: (group: string) => void
}) {
  if (!selection) return null

  return (
    <aside className="panel slidein pointer-events-auto flex max-h-full w-[330px] flex-col overflow-hidden">
      {selection.kind === 'module' ? (
        <ModuleDetail meta={meta} n={selection.node} onClose={onClose} />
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
  n,
  onClose,
}: {
  meta: GMeta
  n: GNode
  onClose: () => void
}) {
  const tint = libColor(n.library)
  const gh = githubLink(meta, n)
  return (
    <>
      <PanelHead tint={tint} eyebrow={n.library} title={n.id} onClose={onClose} />
      <div className="scroll flex-1 overflow-y-auto px-4 py-2">
        <Row k="group" v={n.group} />
        <Row k="declarations" v={n.declCount} />
        <Row
          k="status"
          v={
            n.status === 'sorry'
              ? `${n.sorryCount} sorry/admit`
              : 'no textual sorry (heuristic)'
          }
          tint={n.status === 'sorry' ? C.bad : C.ok}
        />
        <Row
          k="blueprint"
          v={n.blueprint ? `${n.blueprintCount} ref` : '—'}
          tint={n.blueprint ? C.blueprint : undefined}
        />
        <Row k="imported by" v={n.inDegree} />
        <Row k="imports" v={n.outDegree} />
        <Row k="lines" v={n.loc} />
        <div className="kv border-0">
          <span className="k">path</span>
        </div>
        <code className="block break-all text-[11px] leading-snug text-[var(--ink-dim)]">
          {n.path}
        </code>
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
      <div className="scroll flex-1 overflow-y-auto px-4 py-2">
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
