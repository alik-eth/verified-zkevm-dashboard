// Graph data contract (mirrors extractor/extract.mjs output) plus the lens
// system: how each of the four views colors and weights the same node set.

export type Library = 'VCVio' | 'ArkLib'
export type NodeStatus = 'clean' | 'sorry'
/** Transitive verification status: clean closure, depends on a sorry, or has one. */
export type TaintStatus = 'clean' | 'tainted' | 'sorry'

/** A sorry/admit and the declaration that contains it. */
export interface SorrySite {
  line: number
  name: string
}

/** A `\lean{name}` reference in ArkLib's blueprint and where it lives. */
export interface BlueprintRef {
  name: string
  /** path relative to the ArkLib repo, e.g. blueprint/src/vcv/defs.tex */
  file: string
  line: number
}

export interface GNode {
  id: string
  label: string
  kind: 'module'
  library: Library
  group: string
  path: string
  loc: number
  /** module docstring (first `/-! … -/` block), or null if undocumented */
  desc: string | null
  declCount: number
  declNames: string[]
  sorryCount: number
  /** each sorry/admit, with its enclosing declaration */
  sorries: SorrySite[]
  /** trust surface beyond sorry: kernel-bypass / native-code mechanisms */
  tcb: { nativeDecide: number; extern: number; implementedBy: number }
  status: NodeStatus
  /** transitive status: clean iff the whole import closure is sorry-free */
  taint: TaintStatus
  blueprintCount: number
  /** concrete `\lean{…}` references to this module's decls in the blueprint */
  blueprintSites: BlueprintRef[]
  blueprint: boolean
  inDegree: number
  outDegree: number
}

export interface GEdge {
  id: string
  source: string
  target: string
  kind: 'imports'
  /** 1-based line of the `import …` statement in the source module's file */
  line: number
  /** first line in the source module that references a name the target declares */
  usageLine?: number
  /** the target declaration first used at `usageLine` */
  usageName?: string
  cross: boolean
}

export interface RepoRef {
  url: string
  prefix: string
  pin: string | null
}

export interface GMeta {
  generatedAt: string
  phase: number
  repoRoot: string
  pins: Record<string, string | null>
  repos: Record<Library, RepoRef>
  counts: { modules: number; imports: number }
  summary: {
    libraries: Record<
      Library,
      {
        modules: number
        decls: number
        sorryModules: number
        sorries: number
        blueprintModules: number
      }
    >
    crossLibEdges: number
  }
  note: string
}

export interface Graph {
  meta: GMeta
  nodes: GNode[]
  edges: GEdge[]
}

// --- palette --------------------------------------------------------------

export const C = {
  vcvio: '#2fd6c3',
  arklib: '#9f8cff',
  ok: '#46e0a1',
  bad: '#ff5d6c',
  blueprint: '#f5c451',
  faint: '#3a455c',
  dim: '#5a6580',
} as const

export const libColor = (lib: Library) => (lib === 'VCVio' ? C.vcvio : C.arklib)

// --- areas (top-level namespaces = the functional regions) ------------------

/** A categorical palette for colouring nodes by their top-level area. */
const AREA_PALETTE = [
  '#2fd6c3', '#9f8cff', '#f5c451', '#46e0a1', '#ff8e72', '#5fb2ff', '#ff6fae',
  '#c0e84f', '#7be0d0', '#b89bff', '#ffd089', '#6ee7a8', '#8fa6ff', '#e88fd0',
] as const

/** Top-level namespace of a module/cluster id, e.g. `Examples.Schnorr` → `Examples`. */
export const areaOf = (id: string): string => id.split('.')[0] ?? id

function hashStr(s: string): number {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}

/** Deterministic, stateless colour for an id's top-level area. */
export const areaColor = (id: string): string =>
  AREA_PALETTE[hashStr(areaOf(id)) % AREA_PALETTE.length]

/** The headline regions, shown in the Navigate legend. */
export const MAIN_AREAS = [
  'VCVio', 'ArkLib', 'ToMathlib', 'Examples', 'LatticeCrypto', 'HashSig',
] as const

// --- lenses ---------------------------------------------------------------

export type LensId = 'progress' | 'navigate' | 'architecture' | 'blueprint'

export interface Lens {
  id: LensId
  name: string
  accent: string
  blurb: string
  /** colour for a node under this lens */
  color: (n: GNode) => string
  /** opacity 0..1 — used to dim irrelevant nodes */
  emphasis: (n: GNode) => number
}

export const LENSES: Lens[] = [
  {
    id: 'progress',
    name: 'Progress*',
    accent: C.ok,
    blurb:
      'Transitive proof health: green only if the whole import closure is ' +
      'sorry-free; amber if it rests on a sorry; red if it has one. Matches ' +
      'the verification tally (Phase 2 adds CollectAxioms truth).',
    color: (n) => (n.taint === 'sorry' ? C.bad : n.taint === 'tainted' ? C.blueprint : C.ok),
    emphasis: (n) => (n.taint === 'clean' ? 0.55 : n.taint === 'tainted' ? 0.92 : 1),
  },
  {
    id: 'navigate',
    name: 'Regions',
    accent: C.vcvio,
    blurb:
      'A map of the codebase — coloured by top-level area (Examples, ' +
      'LatticeCrypto, ArkLib, ToMathlib, …), sized by declaration count.',
    color: (n) => areaColor(n.id),
    emphasis: () => 1,
  },
  {
    id: 'architecture',
    name: 'Architecture',
    accent: C.arklib,
    blurb: 'How ArkLib stacks on VCVio — cross-library imports highlighted.',
    color: (n) => libColor(n.library),
    emphasis: () => 1,
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    accent: C.blueprint,
    blurb: 'Modules referenced by ArkLib’s leanblueprint \\lean{…} macros.',
    color: (n) => (n.blueprint ? C.blueprint : C.faint),
    emphasis: (n) => (n.blueprint ? 1 : 0.28),
  },
]

export const lensById = (id: LensId) => LENSES.find((l) => l.id === id)!

// --- group aggregation (the drill-down overview level) --------------------

export interface GroupNode {
  id: string
  label: string
  library: Library
  moduleCount: number
  declCount: number
  sorryCount: number
  blueprintCount: number
  status: NodeStatus
  /** worst transitive status across members: sorry > tainted > clean */
  taint: TaintStatus
  blueprint: boolean
  /** member module ids — lets search match a module name to its cluster */
  members: string[]
  /** synthetic fields so groups satisfy the same colouring contract as modules */
  group: string
  loc: number
  inDegree: number
  outDegree: number
}

export interface GroupEdge {
  id: string
  source: string
  target: string
  weight: number
  cross: boolean
}

export interface Aggregated {
  groups: GroupNode[]
  edges: GroupEdge[]
}

/** Collapse modules → groups (first two module segments) for the overview. */
export function aggregateGroups(g: Graph): Aggregated {
  const groups = new Map<string, GroupNode>()
  const memberLib = new Map<string, Library>()
  const hasTainted = new Map<string, boolean>()

  for (const n of g.nodes) {
    memberLib.set(n.id, n.library)
    if (n.taint === 'tainted') hasTainted.set(n.group, true)
    const gn = groups.get(n.group)
    if (gn) {
      gn.moduleCount++
      gn.declCount += n.declCount
      gn.sorryCount += n.sorryCount
      gn.blueprintCount += n.blueprintCount
      gn.loc += n.loc
      gn.members.push(n.id)
    } else {
      groups.set(n.group, {
        id: n.group,
        label: n.group,
        library: n.library,
        moduleCount: 1,
        declCount: n.declCount,
        sorryCount: n.sorryCount,
        blueprintCount: n.blueprintCount,
        status: 'clean',
        taint: 'clean',
        blueprint: false,
        members: [n.id],
        group: n.group,
        loc: n.loc,
        inDegree: 0,
        outDegree: 0,
      })
    }
  }
  for (const gn of groups.values()) {
    gn.status = gn.sorryCount > 0 ? 'sorry' : 'clean'
    // worst transitive status wins: any sorry member → sorry, else any tainted
    // member → tainted, else the whole cluster's closure is clean.
    gn.taint = gn.sorryCount > 0 ? 'sorry' : hasTainted.get(gn.id) ? 'tainted' : 'clean'
    gn.blueprint = gn.blueprintCount > 0
  }

  const nodeGroup = new Map(g.nodes.map((n) => [n.id, n.group]))
  const edgeMap = new Map<string, GroupEdge>()
  for (const e of g.edges) {
    const s = nodeGroup.get(e.source)
    const t = nodeGroup.get(e.target)
    if (!s || !t || s === t) continue
    const key = `${s} ${t}`
    const existing = edgeMap.get(key)
    if (existing) existing.weight++
    else
      edgeMap.set(key, {
        id: `g${edgeMap.size}`,
        source: s,
        target: t,
        weight: 1,
        cross: memberLib.get(e.source) !== memberLib.get(e.target),
      })
  }
  for (const ge of edgeMap.values()) {
    const sg = groups.get(ge.source)
    const tg = groups.get(ge.target)
    if (sg) sg.outDegree++
    if (tg) tg.inDegree++
  }

  return { groups: [...groups.values()], edges: [...edgeMap.values()] }
}

// --- source links -----------------------------------------------------------

/** Open the module locally in VS Code, optionally at a specific line. */
export function vscodeLink(meta: GMeta, path: string, line?: number): string {
  return `vscode://file/${meta.repoRoot}/${path}${line ? `:${line}` : ''}`
}

/** Link to a blueprint reference (always in ArkLib's repo) on GitHub. */
export function blueprintLink(meta: GMeta, ref: BlueprintRef): string | null {
  const repo = meta.repos.ArkLib
  if (!repo?.pin) return null
  return `${repo.url}/blob/${repo.pin}/${ref.file}#L${ref.line}`
}

/** Local VS Code link to a blueprint reference (under vendor/ArkLib). */
export function blueprintVscodeLink(meta: GMeta, ref: BlueprintRef): string {
  return vscodeLink(meta, `${meta.repos.ArkLib.prefix}${ref.file}`, ref.line)
}

/** View the module on GitHub at the pinned commit, optionally at a line. */
export function githubLink(meta: GMeta, node: GNode, line?: number): string | null {
  const repo = meta.repos[node.library]
  if (!repo?.pin) return null
  const rel = node.path.startsWith(repo.prefix)
    ? node.path.slice(repo.prefix.length)
    : node.path
  return `${repo.url}/blob/${repo.pin}/${rel}${line ? `#L${line}` : ''}`
}
