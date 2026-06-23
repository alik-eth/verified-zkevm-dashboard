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
  onSearchCount: (n: number) => void
}

export function GraphView(props: Props) {
  const boxRef = useRef<HTMLDivElement>(null)
  const cyRef = useRef<Core | null>(null)
  const elkRef = useRef(false)
  const cbRef = useRef(props.onPick)
  cbRef.current = props.onPick
  const [busy, setBusy] = useState(true)

  // one-time init (client only)
  useEffect(() => {
    let alive = true
    let cy: Core | null = null
    ;(async () => {
      const cytoscape = (await import('cytoscape')).default
      try {
        const elk = (await import('cytoscape-elk')).default
        cytoscape.use(elk as never)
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
        cbRef.current(n.id(), n.hasClass('group') ? 'group' : 'module')
      })
      cy.on('tap', (e) => {
        if (e.target === cy) cbRef.current(null, 'module')
      })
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
    const lo = layoutOptions(props.layoutKind, elkRef.current)
    const layout = cy.layout(lo)
    layout.on('layoutstop', () => {
      setBusy(false)
      applyHighlight(cy, props.selectedId, props.search)
    })
    layout.run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, props.granularity, props.focusGroup, props.graph, props.agg])

  // recolour on lens change
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    decorate(cy, props.lens, props.granularity, props.graph, props.agg)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.lens])

  // re-layout when the layout kind changes
  useEffect(() => {
    const cy = cyRef.current
    if (!cy || cy.elements().length === 0) return
    setBusy(true)
    const layout = cy.layout(layoutOptions(props.layoutKind, elkRef.current))
    layout.on('layoutstop', () => setBusy(false))
    layout.run()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.layoutKind])

  // highlight on selection / search change
  useEffect(() => {
    const cy = cyRef.current
    if (!cy) return
    const hits = applyHighlight(cy, props.selectedId, props.search)
    if (props.search.trim()) props.onSearchCount(hits)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.selectedId, props.search])

  return (
    <div className="absolute inset-0">
      <div ref={boxRef} className="h-full w-full" />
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
