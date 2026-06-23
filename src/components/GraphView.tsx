import { useEffect, useRef, useState } from 'react'
import type { Core } from 'cytoscape'
import type { Aggregated, Graph, Lens } from '#/lib/graph'
import {
  buildElements,
  clearHighlight,
  decorate,
  highlightNeighborhood,
  highlightSearch,
  layoutOptions,
  stylesheet,
  type Granularity,
  type LayoutKind,
} from '#/lib/cy'

interface Props {
  graph: Graph
  agg: Aggregated
  lens: Lens
  granularity: Granularity
  focusGroup: string | null
  layoutKind: LayoutKind
  search: string
  selectedId: string | null
  onPick: (id: string | null, kind: Granularity) => void
  onDrillNode: (id: string) => void
  onSearchCount: (n: number) => void
}

interface Tip {
  id: string
  lib: string
  kind: string
  status: string
  decls: number
  mods: number
  sorry: number
  bp: number
  indeg: number
  outdeg: number
  x: number
  y: number
}

export function GraphView(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const elkRef = useRef(false)
  const fcoseRef = useRef(false)
  const cbRef = useRef(props.onPick)
  cbRef.current = props.onPick
  const drillRef = useRef(props.onDrillNode)
  drillRef.current = props.onDrillNode
  const lastTapRef = useRef<{ id: string; t: number }>({ id: '', t: 0 })
  const [busy, setBusy] = useState(true)
  const [tip, setTip] = useState<Tip | null>(null)

  // one-time init (client only)
  useEffect(() => {
    let alive = true
    let cy: Core | null = null
    ;(async () => {
      const cytoscape = (await import('cytoscape')).default
      try {
        const fcose = (await import('cytoscape-fcose')).default
        cytoscape.use(fcose)
        fcoseRef.current = true
      } catch {
        fcoseRef.current = false
      }
      try {
        const elk = (await import('cytoscape-elk')).default
        cytoscape.use(elk)
        elkRef.current = true
      } catch {
        elkRef.current = false
      }
      if (!alive || !boxRef.current) return
      cy = cytoscape({
        container: boxRef.current,
        elements: [],
        style: stylesheet(),
        minZoom: 0.06,
        maxZoom: 3.2,
        wheelSensitivity: 0.22,
        pixelRatio: 1,
      })
      cyRef.current = cy
      if (import.meta.env.DEV) window.__cy = cy
      cy.on('tap', 'node', (e) => {
        const n = e.target
        const id = n.id()
        cbRef.current(id, n.hasClass('group') ? 'group' : 'module')
        // double-tap = "enter" → drill into the cluster
        const now = performance.now()
        const last = lastTapRef.current
        if (last.id === id && now - last.t < 350) {
          drillRef.current(id)
          lastTapRef.current = { id: '', t: 0 }
        } else {
          lastTapRef.current = { id, t: now }
        }
      })
      cy.on('tap', (e) => {
        if (e.target === cy) cbRef.current(null, 'module')
      })
      // lightweight hover tooltip — node identity without a click
      cy.on('mouseover', 'node', (e) => {
        const n = e.target
        const pos = e.renderedPosition ?? n.renderedPosition()
        const num = (k: string): number => {
          const v = n.data(k)
          return typeof v === 'number' ? v : 0
        }
        const str = (k: string): string => {
          const v = n.data(k)
          return typeof v === 'string' ? v : '—'
        }
        setTip({
          id: n.id(),
          lib: str('lib'),
          kind: str('kind'),
          status: str('status'),
          decls: num('decls'),
          mods: num('mods'),
          sorry: num('sorry'),
          bp: num('bp'),
          indeg: num('indeg'),
          outdeg: num('outdeg'),
          x: pos.x,
          y: pos.y,
        })
      })
      cy.on('mouseout', 'node', () => setTip(null))
      cy.on('pan zoom', () => setTip(null))
      // first render handled by the rebuild effect below
      setReady((v) => v + 1)
    })()
    return () => {
      alive = false
      cy?.destroy()
      cyRef.current = null
    }
  }, [])

  // a bump to let dependent effects know the instance exists
  const [ready, setReady] = useState(0)

  // rebuild elements + layout when structure changes
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    setBusy(true)
    setTip(null) // drop any hover tooltip whose node is about to be removed
    cy.elements().remove()
    cy.add(
      buildElements({
        graph: props.graph,
        agg: props.agg,
        granularity: props.granularity,
        focusGroup: props.focusGroup,
      }),
    )
    decorate(cy, props.lens, props.granularity, props.graph, props.agg)
    const lo = layoutOptions(
      props.layoutKind,
      { elk: elkRef.current, fcose: fcoseRef.current },
      cy.nodes().length,
    )
    const layout = cy.layout(lo)
    layout.on('layoutstop', () => {
      setBusy(false)
      applyHighlight(cy, props.selectedId, props.search)
    })
    // Defer past a paint so the "computing layout" overlay shows instead of the
    // page freezing while a large subgraph lays out synchronously.
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => layout.run())
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      layout.stop()
    }
  }, [ready, props.granularity, props.focusGroup, props.graph, props.agg])

  // recolour on lens change
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    decorate(cy, props.lens, props.granularity, props.graph, props.agg)
  }, [props.lens])

  // re-layout when the layout kind changes
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || cy.elements().length === 0) return
    setBusy(true)
    const layout = cy.layout(
      layoutOptions(
        props.layoutKind,
        { elk: elkRef.current, fcose: fcoseRef.current },
        cy.nodes().length,
      ),
    )
    layout.on('layoutstop', () => setBusy(false))
    let raf2 = 0
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => layout.run())
    })
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      layout.stop()
    }
  }, [props.layoutKind])

  // highlight on selection / search change
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const hits = applyHighlight(cy, props.selectedId, props.search)
    if (props.search.trim()) props.onSearchCount(hits)
  }, [props.selectedId, props.search])

  return (
    <div className="absolute inset-0">
      <div ref={boxRef} className="h-full w-full" />
      {tip && !busy && (
        <div
          className="cy-tip"
          style={{
            left: tip.x,
            top: tip.y,
            transform: 'translate(14px, -50%)',
          }}
        >
          <span className="cy-tip-id">{tip.id}</span>
          <span className="cy-tip-meta">
            {tip.lib} · {tip.kind}
          </span>
          <div className="cy-tip-row">
            {tip.kind === 'cluster' && (
              <span>
                {tip.mods} module{tip.mods === 1 ? '' : 's'}
              </span>
            )}
            <span>
              {tip.decls} decl{tip.decls === 1 ? '' : 's'}
            </span>
            {tip.sorry > 0 ? (
              <span className="cy-tip-sorry">◆ {tip.sorry} sorry</span>
            ) : (
              <span className="cy-tip-ok">no textual sorry</span>
            )}
            {tip.bp > 0 && <span className="cy-tip-bp">{tip.bp} blueprint</span>}
          </div>
          <div className="cy-tip-row cy-tip-faint">
            <span>↓ imported by {tip.indeg}</span>
            <span>↑ imports {tip.outdeg}</span>
          </div>
        </div>
      )}
      {busy && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
          <div className="eyebrow flex items-center gap-2 text-[var(--ink-dim)]">
            <span className="dot live" style={{ color: 'var(--vcvio)' }} />
            computing layout
          </div>
        </div>
      )}
    </div>
  )
}

function applyHighlight(cy: Core, selectedId: string | null, search: string): number {
  if (search.trim()) {
    return highlightSearch(cy, search)
  }
  if (selectedId) {
    highlightNeighborhood(cy, selectedId)
  } else {
    clearHighlight(cy)
  }
  return 0
}
