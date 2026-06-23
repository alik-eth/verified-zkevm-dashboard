import { useEffect, useMemo, useRef, useState } from 'react'
import {
  aggregateGroups,
  lensById,
  type Graph,
  type LensId,
} from '#/lib/graph'
import type { Granularity, LayoutKind } from '#/lib/cy'
import { computeVerification } from '#/lib/verification'
import { GraphView } from './GraphView'
import { HeaderBar, LensSwitcher, Legend, SearchBox } from './Hud'
import { DetailPanel, type Selection } from './DetailPanel'
import { WorklistDrawer } from './WorklistDrawer'
import { VerificationPanel } from './VerificationPanel'
import { HelpOverlay } from './HelpOverlay'

export function Dashboard({ graph }: { graph: Graph }) {
  const agg = useMemo(() => aggregateGroups(graph), [graph])
  const verif = useMemo(() => computeVerification(graph), [graph])

  const [lensId, setLensId] = useState<LensId>('navigate')
  const [granularity, setGranularity] = useState<Granularity>('group')
  const [focusGroup, setFocusGroup] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [searchCount, setSearchCount] = useState<number | null>(null)
  const [worklistOpen, setWorklistOpen] = useState(false)
  const [tallyOpen, setTallyOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const searchRef = useRef<HTMLInputElement>(null)

  const lens = lensById(lensId)

  // Keyboard layer: `?` toggles help; `/` focuses search; Escape closes the
  // help modal first, then progressively clears (search → selection → worklist).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (helpOpen) {
        if (e.key === 'Escape') {
          e.preventDefault()
          setHelpOpen(false)
        }
        return
      }
      const el = e.target
      const typing =
        el instanceof HTMLElement &&
        (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      const plain = !e.metaKey && !e.ctrlKey && !e.altKey
      if (e.key === '?' && !typing && plain) {
        e.preventDefault()
        setHelpOpen(true)
      } else if (e.key === '/' && !typing && plain) {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (e.key === 'Escape') {
        // progressive "back": search → selection → drawers → drill → overview
        if (search) {
          setSearch('')
          setSearchCount(null)
          searchRef.current?.blur()
        } else if (selectedId) {
          setSelectedId(null)
        } else if (worklistOpen || tallyOpen) {
          setWorklistOpen(false)
          setTallyOpen(false)
        } else if (focusGroup || granularity === 'module') {
          resetScope()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [helpOpen, search, selectedId, worklistOpen, tallyOpen, focusGroup, granularity])

  // ELK layered (flow) is reserved for the Architecture *overview* (≤72 group
  // nodes) where the top-down stack is the point. Drilling into a cluster can
  // pull in 100s of modules — there we use fcose, which is far faster and
  // overlap-avoiding (edge arrows still convey direction).
  const layoutKind: LayoutKind =
    lensId === 'architecture' && granularity === 'group' ? 'flow' : 'organic'

  const selection: Selection = useMemo(() => {
    if (!selectedId) return null
    if (granularity === 'group') {
      const g = agg.groups.find((x) => x.id === selectedId)
      return g ? { kind: 'group', group: g } : null
    }
    const n = graph.nodes.find((x) => x.id === selectedId)
    return n ? { kind: 'module', node: n } : null
  }, [selectedId, granularity, agg, graph])

  const focusCount = useMemo(
    () => (focusGroup ? graph.nodes.filter((n) => n.group === focusGroup).length : 0),
    [focusGroup, graph],
  )

  function resetScope() {
    setGranularity('group')
    setFocusGroup(null)
    setSelectedId(null)
    setSearch('')
  }
  function drillInto(group: string) {
    setGranularity('module')
    setFocusGroup(group)
    setSelectedId(null)
    setSearch('')
  }
  function showAllModules() {
    setGranularity('module')
    setFocusGroup(null)
    setSelectedId(null)
    setSearch('')
  }
  function focusModule(moduleId: string) {
    const node = graph.nodes.find((n) => n.id === moduleId)
    if (!node) return
    setGranularity('module')
    setFocusGroup(node.group)
    setSelectedId(moduleId)
    setSearch('')
    setSearchCount(null)
    setWorklistOpen(false)
    setTallyOpen(false)
  }
  function drillNode(id: string) {
    // double-tapping a cluster enters it; modules are leaves (no-op)
    if (granularity === 'group') drillInto(id)
  }
  function toggleWorklist() {
    setWorklistOpen((v) => !v)
    setTallyOpen(false)
  }
  function toggleTally() {
    setTallyOpen((v) => !v)
    setWorklistOpen(false)
  }

  return (
    <div className="fixed inset-0 overflow-hidden">
      <div className="console-bg" />
      <div className="console-grid" />
      <div className="console-grain" />
      <div className="scanline" />

      <GraphView
        graph={graph}
        agg={agg}
        lens={lens}
        granularity={granularity}
        focusGroup={focusGroup}
        layoutKind={layoutKind}
        search={search}
        selectedId={selectedId}
        onPick={(id) => setSelectedId(id)}
        onDrillNode={drillNode}
        onSearchCount={(n) => setSearchCount(n)}
      />

      {/* HUD overlay */}
      <div className="pointer-events-none absolute inset-0 z-20">
        {/* top-left — brand + KPIs */}
        <div className="panel reveal pointer-events-auto absolute left-3 top-3">
          <HeaderBar meta={graph.meta} />
        </div>

        {/* top-right — unified control deck. Row 1 picks how to look (lens) and
            search; row 2 sets the scope and opens the analysis drawers. The
            scope now lives with the mode selector instead of floating left. */}
        <div className="panel reveal pointer-events-auto absolute right-3 top-3 flex flex-col gap-2 px-2.5 py-2">
          <div className="flex items-center gap-3">
            <LensSwitcher lens={lens} onChange={setLensId} />
            <div className="w-[220px]">
              <SearchBox
                inputRef={searchRef}
                value={search}
                onChange={(v) => {
                  setSearch(v)
                  if (!v.trim()) setSearchCount(null)
                }}
                count={searchCount}
              />
            </div>
            <button
              className="help-fab"
              onClick={() => setHelpOpen(true)}
              aria-label="How to navigate"
              title="How to navigate (?)"
            >
              ?
            </button>
          </div>
          <div className="flex items-center gap-3 border-t border-[var(--hairline)] pt-2">
            <ScopeBar
              granularity={granularity}
              focusGroup={focusGroup}
              focusCount={focusCount}
              groupCount={agg.groups.length}
              moduleCount={graph.meta.counts.modules}
              onShowAll={showAllModules}
              onOverview={resetScope}
            />
            <div className="ml-auto flex items-stretch overflow-hidden rounded-lg border border-[var(--hairline)]">
              <PillToggle active={tallyOpen} onClick={toggleTally}>
                ✓ {Math.round(verif.overall.progress * 100)}% verified
              </PillToggle>
              <div className="w-px self-stretch bg-[var(--hairline)]" />
              <PillToggle active={worklistOpen} onClick={toggleWorklist}>
                Worklist
              </PillToggle>
            </div>
          </div>
        </div>

        {/* left drawer — worklist or tally (mutually exclusive). top+bottom
            give a definite height; items-stretch lets the open drawer fill it
            and scroll its body internally instead of growing off-screen. */}
        <div className="absolute left-3 top-[120px] bottom-3 flex items-stretch">
          <WorklistDrawer
            graph={graph}
            readyIds={verif.readiness.readyIds}
            open={worklistOpen}
            onSelect={focusModule}
            onClose={() => setWorklistOpen(false)}
          />
          <VerificationPanel
            report={verif}
            open={tallyOpen}
            onSelect={focusModule}
            onClose={() => setTallyOpen(false)}
          />
        </div>

        {/* right column — detail panel (scrolls) above the legend + commit
            hashes. One flex column, so a tall panel and the legend can never
            overlap; the detail body owns the slack and scrolls within it. */}
        <div className="absolute right-3 top-[120px] bottom-3 flex w-[330px] flex-col items-end gap-2">
          <div className="flex min-h-0 w-full flex-1 justify-end">
            <DetailPanel
              meta={graph.meta}
              graph={graph}
              selection={selection}
              onClose={() => setSelectedId(null)}
              onDrill={drillInto}
              onNavigate={focusModule}
            />
          </div>
          <div className="pointer-events-auto shrink-0">
            <Legend lens={lens} />
          </div>
          <div className="pointer-events-none shrink-0 text-right">
            <div className="eyebrow leading-relaxed">
              phase {graph.meta.phase} · {graph.meta.counts.imports.toLocaleString()} edges
              <br />
              VCVio @{graph.meta.repos.VCVio.pin?.slice(0, 7)} · ArkLib @
              {graph.meta.repos.ArkLib.pin?.slice(0, 7)}
            </div>
          </div>
        </div>
      </div>

      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}

function ScopeBar({
  granularity,
  focusGroup,
  focusCount,
  groupCount,
  moduleCount,
  onShowAll,
  onOverview,
}: {
  granularity: Granularity
  focusGroup: string | null
  focusCount: number
  groupCount: number
  moduleCount: number
  onShowAll: () => void
  onOverview: () => void
}) {
  const label = focusGroup
    ? `${focusGroup} · ${focusCount}`
    : granularity === 'group'
      ? `Overview · ${groupCount} clusters`
      : `All modules · ${moduleCount}`

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="eyebrow shrink-0">scope</span>
      <span className="truncate text-[12px] text-[var(--ink)]" title={label}>
        {label}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        {(focusGroup || granularity === 'module') && (
          <Pill onClick={onOverview} active={false}>
            ← overview
          </Pill>
        )}
        <Pill onClick={onOverview} active={granularity === 'group'}>
          clusters
        </Pill>
        <Pill onClick={onShowAll} active={granularity === 'module' && !focusGroup}>
          all
        </Pill>
      </div>
    </div>
  )
}

function PillToggle({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="flex items-center gap-2 px-3 py-1.5 text-[10px] uppercase tracking-[0.12em] transition"
      style={{
        color: active ? 'var(--bg)' : 'var(--ink-dim)',
        background: active ? 'var(--ink-dim)' : undefined,
      }}
    >
      {children}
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
