// Cytoscape glue: stylesheet, element building, per-lens decoration, layout,
// and highlight. Kept free of a value import of cytoscape so it is SSR-safe;
// the GraphView component injects the live `Core` and registers the ELK layout.

import type cytoscape from 'cytoscape'
import type {
  BaseLayoutOptions,
  BreadthFirstLayoutOptions,
  Core,
  CoseLayoutOptions,
  ElementDefinition,
  LayoutOptions,
  StylesheetJson,
  StylesheetStyle,
} from 'cytoscape'
import type { Aggregated, Graph, Lens } from './graph'
import { C } from './graph'

type NodeStyle = cytoscape.Css.Node
type EdgeStyle = cytoscape.Css.Edge
const nodeStyle = (selector: string, style: NodeStyle): StylesheetStyle => ({
  selector,
  style,
})
const edgeStyle = (selector: string, style: EdgeStyle): StylesheetStyle => ({
  selector,
  style,
})

export type Granularity = 'group' | 'module'
export type LayoutKind = 'organic' | 'flow'

/** ELK layout options aren't in cytoscape's union; this is the shape cytoscape-elk reads. */
interface ElkLayoutOptions extends BaseLayoutOptions {
  name: 'elk'
  nodeDimensionsIncludeLabels?: boolean
  fit?: boolean
  padding?: number
  animate?: boolean
  elk: Record<string, string>
}

/** fcose (force-directed, overlap-avoiding) options — not in cytoscape's union. */
interface FcoseLayoutOptions extends BaseLayoutOptions {
  name: 'fcose'
  quality?: 'draft' | 'default' | 'proof'
  randomize?: boolean
  animate?: boolean
  fit?: boolean
  padding?: number
  nodeDimensionsIncludeLabels?: boolean
  uniformNodeDimensions?: boolean
  packComponents?: boolean
  nodeRepulsion?: number
  idealEdgeLength?: number
  edgeElasticity?: number
  gravity?: number
  gravityRange?: number
  numIter?: number
}

/** Which optional layout extensions GraphView managed to register. */
export interface LayoutExts {
  elk: boolean
  fcose: boolean
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

// --- stylesheet ------------------------------------------------------------

export function stylesheet(): StylesheetJson {
  return [
    nodeStyle('node', {
      'background-color': 'data(color)',
      'background-opacity': 0.95,
      width: (ele) => ele.data('size'),
      height: (ele) => ele.data('size'),
      opacity: (ele) => ele.data('emph'),
      'border-width': 1.2,
      'border-color': 'data(color)',
      'border-opacity': 0.5,
      // phosphor halo
      'underlay-color': 'data(color)',
      'underlay-opacity': 0.18,
      'underlay-padding': 6,
      label: 'data(label)',
      color: '#cdd7e8',
      'font-family': 'IBM Plex Mono, monospace',
      'font-size': (ele) => ele.data('font'),
      'font-weight': 500,
      'text-valign': 'bottom',
      'text-halign': 'center',
      'text-margin-y': 4,
      'min-zoomed-font-size': 5,
      'text-background-color': '#06080d',
      'text-background-opacity': 0.55,
      'text-background-padding': '2px',
      'text-background-shape': 'roundrectangle',
      'transition-property': 'opacity, background-color, border-color, width, height',
      'transition-duration': 280,
    }),
    // neighbour "halo" in a drilled view: faint context, no label, no glow
    nodeStyle('node.halo', {
      'text-opacity': 0,
      'underlay-opacity': 0,
      'border-opacity': 0.25,
    }),
    nodeStyle('node.group', {
      shape: 'round-hexagon',
      'border-width': 1.6,
      'underlay-opacity': 0.22,
    }),
    edgeStyle('edge', {
      width: (ele) => ele.data('w'),
      'line-color': C.dim,
      'line-opacity': 0.16,
      'curve-style': 'straight',
      'target-arrow-shape': 'none',
      'transition-property': 'line-color, line-opacity, width',
      'transition-duration': 280,
    }),
    // Cross-library imports: dashed + arrowed so they read as boundary-crossing
    // (distinct from solid blueprint nodes) and show the depends-on direction.
    edgeStyle('edge.cross', {
      'line-color': C.blueprint,
      'line-opacity': 0.55,
      width: 1.6,
      'line-style': 'dashed',
      'line-dash-pattern': [5, 4],
      'target-arrow-shape': 'triangle',
      'target-arrow-color': C.blueprint,
      'arrow-scale': 0.6,
    }),
    nodeStyle('node.dim', { opacity: 0.07, 'underlay-opacity': 0, 'text-opacity': 0 }),
    // softer dim for a zero-match search, so the canvas never looks blank
    nodeStyle('node.dim-soft', { opacity: 0.3, 'underlay-opacity': 0 }),
    edgeStyle('edge.dim', { 'line-opacity': 0.02 }),
    // colourblind-safe cue: sorry nodes also get a distinct shape + thicker border
    nodeStyle('node.flag-sorry', { shape: 'diamond', 'border-width': 2.2 }),
    nodeStyle('node.hi', {
      'border-width': 2.4,
      'border-color': '#ffffff',
      'border-opacity': 0.9,
      'underlay-opacity': 0.4,
      'underlay-padding': 10,
      'z-index': 99,
      'text-opacity': 1,
      color: '#ffffff',
      'font-size': 13,
    }),
    edgeStyle('edge.hi', {
      'line-color': '#e8eef9',
      'line-opacity': 0.7,
      width: 2,
      'z-index': 90,
    }),
    nodeStyle('node.sel', {
      'border-width': 3,
      'border-color': '#ffffff',
      'underlay-opacity': 0.55,
      'underlay-padding': 14,
    }),
  ]
}

// --- elements --------------------------------------------------------------

function moduleSize(declCount: number, degree: number) {
  return clamp(12 + Math.sqrt(declCount) * 2.4 + Math.sqrt(degree) * 1.6, 12, 56)
}
function groupSize(moduleCount: number) {
  return clamp(18 + Math.sqrt(moduleCount) * 6, 20, 64)
}

export interface ElementBuild {
  graph: Graph
  agg: Aggregated
  granularity: Granularity
  /** when set in module granularity, restrict to this group + its 1-hop neighbours */
  focusGroup: string | null
}

export function buildElements(b: ElementBuild): ElementDefinition[] {
  const els: ElementDefinition[] = []

  if (b.granularity === 'group') {
    for (const g of b.agg.groups) {
      els.push({
        data: {
          id: g.id,
          label: g.label,
          size: groupSize(g.moduleCount),
          font: 13,
          color: C.dim,
          emph: 1,
          kind: 'cluster',
          lib: g.library,
          status: g.status,
          decls: g.declCount,
          mods: g.moduleCount,
          sorry: g.sorryCount,
          bp: g.blueprintCount,
          indeg: g.inDegree,
          outdeg: g.outDegree,
          // searching a module name highlights the cluster that contains it
          search: `${g.id} ${g.members.join(' ')}`.toLowerCase(),
        },
        classes: 'group',
      })
    }
    for (const e of b.agg.edges) {
      els.push({
        data: { id: e.id, source: e.source, target: e.target, w: clamp(e.weight * 0.4, 0.4, 5) },
        classes: e.cross ? 'cross' : '',
      })
    }
    return els
  }

  // module granularity — optionally focused on one group + its (true 1-hop)
  // neighbours. Members are the focus; neighbours are a faint context "halo".
  let keep: Set<string> | null = null
  let members: Set<string> | null = null
  if (b.focusGroup) {
    members = new Set(
      b.graph.nodes.filter((n) => n.group === b.focusGroup).map((n) => n.id),
    )
    keep = new Set(members)
    for (const e of b.graph.edges) {
      if (members.has(e.source)) keep.add(e.target)
      if (members.has(e.target)) keep.add(e.source)
    }
  }

  for (const n of b.graph.nodes) {
    if (keep && !keep.has(n.id)) continue
    const halo = members ? !members.has(n.id) : false
    els.push({
      data: {
        id: n.id,
        label: n.label,
        size: halo ? 10 : moduleSize(n.declCount, n.inDegree + n.outDegree),
        font: 10,
        color: C.dim,
        emph: 1,
        kind: 'module',
        lib: n.library,
        status: n.status,
        decls: n.declCount,
        mods: 0,
        sorry: n.sorryCount,
        bp: n.blueprintCount,
        indeg: n.inDegree,
        outdeg: n.outDegree,
        // searching a theorem/def name finds the module that declares it
        search: [n.id, ...n.declNames].join(' ').toLowerCase(),
      },
      classes: halo ? 'halo' : '',
    })
  }
  const present = new Set(els.map((e) => (e.data as { id: string }).id))
  for (const e of b.graph.edges) {
    if (!present.has(e.source) || !present.has(e.target)) continue
    els.push({
      data: { id: e.id, source: e.source, target: e.target, w: e.cross ? 1.6 : 0.6 },
      classes: e.cross ? 'cross' : '',
    })
  }
  return els
}

// --- per-lens decoration (recolour without rebuilding) ---------------------

export function decorate(
  cy: Core,
  lens: Lens,
  granularity: Granularity,
  graph: Graph,
  agg: Aggregated,
) {
  const byId = new Map<string, unknown>(
    granularity === 'group'
      ? agg.groups.map((g) => [g.id, g])
      : graph.nodes.map((n) => [n.id, n]),
  )
  const isProgress = lens.id === 'progress'
  cy.batch(() => {
    cy.nodes().forEach((node) => {
      const d = byId.get(node.id()) as Parameters<Lens['color']>[0] | undefined
      if (!d) return
      node.data('color', lens.color(d))
      // neighbour-halo nodes stay faint so the drilled cluster is the focus
      const e = lens.emphasis(d)
      node.data('emph', node.hasClass('halo') ? e * 0.4 : e)
      // colourblind-safe shape cue, only meaningful under the Progress lens
      node.toggleClass('flag-sorry', isProgress && node.data('status') === 'sorry')
    })
  })
}

// --- highlight (selection + search) ---------------------------------------

export function clearHighlight(cy: Core) {
  cy.elements().removeClass('dim dim-soft hi sel')
}

export function highlightNeighborhood(cy: Core, id: string) {
  const node = cy.getElementById(id)
  if (node.empty()) return
  const hood = node.closedNeighborhood()
  cy.batch(() => {
    cy.nodes().removeClass('dim-soft')
    cy.elements().addClass('dim')
    hood.removeClass('dim').addClass('hi')
    node.removeClass('hi').addClass('sel')
  })
}

export function highlightSearch(cy: Core, term: string): number {
  const t = term.trim().toLowerCase()
  if (!t) {
    clearHighlight(cy)
    return 0
  }
  const matches = cy.nodes().filter((n) => {
    const hay = (n.data('search') as string | undefined) ?? n.id().toLowerCase()
    return hay.includes(t)
  })
  if (matches.length === 0) {
    // a no-match search softly dims rather than blanking the canvas
    cy.batch(() => {
      cy.elements().removeClass('dim hi sel')
      cy.nodes().addClass('dim-soft')
    })
    return 0
  }
  cy.batch(() => {
    cy.nodes().removeClass('dim-soft')
    cy.elements().addClass('dim')
    matches.removeClass('dim').addClass('hi')
    matches.connectedEdges().removeClass('dim')
  })
  return matches.length
}

// --- layout ---------------------------------------------------------------

export function layoutOptions(
  kind: LayoutKind,
  ext: LayoutExts,
  nodeCount: number,
): LayoutOptions {
  // Flow view = a top-down dependency DAG → ELK layered. Only ever runs on the
  // Architecture overview (≤72 group nodes); label-dimension measurement is
  // expensive, so it stays off.
  if (kind === 'flow') {
    if (ext.elk) {
      const opts: ElkLayoutOptions = {
        name: 'elk',
        nodeDimensionsIncludeLabels: false,
        fit: true,
        padding: 60,
        animate: false,
        elk: {
          algorithm: 'layered',
          'elk.direction': 'DOWN',
          'elk.layered.spacing.nodeNodeBetweenLayers': '70',
          'elk.spacing.nodeNode': '46',
          'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
        },
      }
      return opts
    }
    const bfs: BreadthFirstLayoutOptions = {
      name: 'breadthfirst',
      directed: true,
      spacingFactor: 1.2,
      fit: true,
      padding: 60,
    }
    return bfs
  }

  // Organic view = the cluster/module map. fcose spreads nodes AND reserves
  // space for labels, so neither overlaps. Quality/iterations scale down for
  // large drilled subgraphs so they lay out in well under a second.
  if (ext.fcose) {
    const big = nodeCount > 90
    const opts: FcoseLayoutOptions = {
      name: 'fcose',
      quality: big ? 'default' : 'proof',
      randomize: true,
      animate: false,
      fit: true,
      padding: 70,
      nodeDimensionsIncludeLabels: !big,
      uniformNodeDimensions: false,
      packComponents: true,
      nodeRepulsion: 14000,
      idealEdgeLength: 120,
      edgeElasticity: 0.4,
      gravity: 0.15,
      gravityRange: 3.8,
      numIter: big ? 1000 : 2500,
    }
    return opts
  }
  const cose: CoseLayoutOptions = {
    name: 'cose',
    idealEdgeLength: () => 120,
    nodeRepulsion: () => 14000,
    nodeOverlap: 20,
    fit: true,
    padding: 70,
    animate: false,
  }
  return cose
}
