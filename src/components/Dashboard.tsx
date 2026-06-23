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
import { IntroOverlay } from './IntroOverlay'

// First-visit explainer: shown once, tracked in localStorage so returning
// visitors aren't interrupted. Guarded — storage can be unavailable/blocked.
const INTRO_KEY = 'vz-intro-seen'
function introSeen(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(INTRO_KEY) === '1'
  } catch {
    return true
  }
}
function markIntroSeen(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(INTRO_KEY, '1')
  } catch {
    // storage unavailable (private mode / blocked) — non-fatal
  }
}

// --- URL <-> view state ----------------------------------------------------
// The whole view (lens, scope, selection, search, open drawer) lives in the
// query string so any state is deep-linkable and shareable. Read once on mount,
// written back with replaceState as the view changes.

type Panel = 'tally' | 'worklist' | null

interface UrlState {
  lensId: LensId | null
  granularity: Granularity | null
  focusGroup: string | null
  selectedId: string | null
  search: string
  panel: Panel
}

const LENS_IDS: LensId[] = ['progress', 'navigate', 'architecture', 'blueprint']

function readUrlState(): UrlState {
  if (typeof window === 'undefined') {
    return {
      lensId: null,
      granularity: null,
      focusGroup: null,
      selectedId: null,
      search: '',
      panel: null,
    }
  }
  const p = new URLSearchParams(window.location.search)
  const lens = p.get('lens')
  const g = p.get('g')
  const panel = p.get('panel')
  return {
    lensId: LENS_IDS.find((x) => x === lens) ?? null,
    granularity: (['group', 'module'] as const).find((x) => x === g) ?? null,
    focusGroup: p.get('focus'),
    selectedId: p.get('sel'),
    search: p.get('q') ?? '',
    panel: (['tally', 'worklist'] as const).find((x) => x === panel) ?? null,
  }
}

export function Dashboard({ graph }: { graph: Graph }) {
  const agg = useMemo(() => aggregateGroups(graph), [graph])
  const verif = useMemo(() => computeVerification(graph), [graph])

  const [urlInit] = useState(readUrlState)
  const [lensId, setLensId] = useState<LensId>(urlInit.lensId ?? 'navigate')
  const [granularity, setGranularity] = useState<Granularity>(
    urlInit.granularity ?? (urlInit.focusGroup ? 'module' : 'group'),
  )
  const [focusGroup, setFocusGroup] = useState<string | null>(() =>
    urlInit.focusGroup && graph.nodes.some((n) => n.group === urlInit.focusGroup)
      ? urlInit.focusGroup
      : null,
  )
  const [selectedId, setSelectedId] = useState<string | null>(urlInit.selectedId)
  const [search, setSearch] = useState(urlInit.search)
  const [searchCount, setSearchCount] = useState<number | null>(null)
  const [worklistOpen, setWorklistOpen] = useState(urlInit.panel === 'worklist')
  const [tallyOpen, setTallyOpen] = useState(urlInit.panel === 'tally')
  const [helpOpen, setHelpOpen] = useState(false)
  // Auto-show the explainer on a first, un-parameterised visit. A shared
  // deep-link lands straight on its view (the sharer meant that, not the intro).
  const [introOpen, setIntroOpen] = useState(() => {
    const cameViaLink = !!(
      urlInit.lensId ||
      urlInit.granularity ||
      urlInit.focusGroup ||
      urlInit.selectedId ||
      urlInit.search ||
      urlInit.panel
    )
    return !introSeen() && !cameViaLink
  })
  const searchRef = useRef<HTMLInputElement>(null)

  const lens = lensById(lensId)

  function closeIntro() {
    setIntroOpen(false)
    markIntroSeen()
  }

  // Keyboard layer: `?` toggles help; `/` focuses search; Escape closes the
  // help modal first, then progressively clears (search → selection → worklist).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (introOpen) {
        if (e.key === 'Escape') {
          e.preventDefault()
          closeIntro()
        }
        return
      }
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
  }, [introOpen, helpOpen, search, selectedId, worklistOpen, tallyOpen, focusGroup, granularity])

  // Mirror the view into the URL (replaceState — no history spam) so any state
  // is deep-linkable and the Share button has something to copy. The default
  // view (navigate / group / nothing) collapses back to a clean `/`.
  useEffect(() => {
    if (typeof window === 'undefined') return
    const p = new URLSearchParams()
    if (lensId !== 'navigate') p.set('lens', lensId)
    if (granularity === 'module') p.set('g', 'module')
    if (focusGroup) p.set('focus', focusGroup)
    if (selectedId) p.set('sel', selectedId)
    if (search.trim()) p.set('q', search.trim())
    if (tallyOpen) p.set('panel', 'tally')
    else if (worklistOpen) p.set('panel', 'worklist')
    const qs = p.toString()
    window.history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname)
  }, [lensId, granularity, focusGroup, selectedId, search, tallyOpen, worklistOpen])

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

        {/* top-right — control deck as a vertical list: search, then the scope
            granularity + analysis drawers, then the mode (lens) selector. */}
        <div className="panel reveal pointer-events-auto absolute right-3 top-3 flex w-[336px] flex-col gap-2 px-2.5 py-2">
          {/* row 1 — search + actions */}
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1">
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
            <ShareButton />
            <button
              className="help-fab"
              onClick={() => setIntroOpen(true)}
              aria-label="What is this dashboard?"
              title="What is this?"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
                <path d="M12 11v5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                <circle cx="12" cy="7.4" r="1.1" fill="currentColor" />
              </svg>
            </button>
            <button
              className="help-fab"
              onClick={() => setHelpOpen(true)}
              aria-label="How to navigate"
              title="How to navigate (?)"
            >
              ?
            </button>
          </div>
          {/* row 2 — scope granularity + analysis drawers */}
          <div className="flex items-center gap-2">
            <ScopeBar
              granularity={granularity}
              focusGroup={focusGroup}
              onShowAll={showAllModules}
              onOverview={resetScope}
            />
            <div className="ml-auto flex items-stretch overflow-hidden rounded-lg border border-[var(--hairline)]">
              <PillToggle active={tallyOpen} onClick={toggleTally}>
                ✓ {Math.round(verif.overall.progress * 100)}%
              </PillToggle>
              <div className="w-px self-stretch bg-[var(--hairline)]" />
              <PillToggle active={worklistOpen} onClick={toggleWorklist}>
                Worklist
              </PillToggle>
            </div>
          </div>
          {/* row 3 — mode (lens) selector */}
          <LensSwitcher lens={lens} onChange={setLensId} />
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
        <div className="absolute right-3 top-[160px] bottom-3 flex w-[330px] flex-col items-end gap-2">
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

      <IntroOverlay
        open={introOpen}
        onClose={closeIntro}
        proofPercent={Math.round(verif.scope.proofProgress * 100)}
      />
      <HelpOverlay open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  )
}

function ScopeBar({
  granularity,
  focusGroup,
  onShowAll,
  onOverview,
}: {
  granularity: Granularity
  focusGroup: string | null
  onShowAll: () => void
  onOverview: () => void
}) {
  return (
    <div className="flex items-center gap-1">
      {focusGroup && (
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

/** Copies the current URL — which encodes the whole view — to the clipboard. */
function ShareButton() {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="help-fab"
      aria-label="Copy a shareable link to this view"
      title="Copy a link to this exact view"
      onClick={() => {
        if (typeof navigator === 'undefined' || !navigator.clipboard) return
        navigator.clipboard.writeText(window.location.href).then(
          () => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1400)
          },
          () => undefined,
        )
      }}
    >
      {copied ? (
        <span style={{ color: 'var(--ok)' }}>✓</span>
      ) : (
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="18" cy="5.5" r="2.6" stroke="currentColor" strokeWidth="2" />
          <circle cx="6" cy="12" r="2.6" stroke="currentColor" strokeWidth="2" />
          <circle cx="18" cy="18.5" r="2.6" stroke="currentColor" strokeWidth="2" />
          <path
            d="M8.3 10.8 15.7 7.2M8.3 13.2 15.7 16.8"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      )}
    </button>
  )
}
