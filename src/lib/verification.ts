// The verification tally — a formal-verifier's progress view of the stack.
//
// The metric that matters is TRANSITIVE cleanliness, not local cleanliness: a
// module is only trustworthy if its entire import closure (within the two libs)
// is sorry-free. A module with no local `sorry` that imports a sorry-laden
// foundation is not done. Everything here is built from the import graph +
// per-module sorry status.
//
// Phase-1 caveat: `sorry` status is a textual heuristic, and closures are taken
// within the VCVio/ArkLib stack (Mathlib is assumed sound). Phase 2 (CollectAxioms)
// makes these exact.

import type { GNode, Graph, Library } from './graph'

export interface Tally {
  total: number
  /** transitively sorry-free (clean import closure) */
  clean: number
  /** no local sorry, but the import closure contains one */
  tainted: number
  /** has a local sorry/admit */
  withSorry: number
}

export interface ImpactItem {
  id: string
  library: Library
  sorryCount: number
  /** how many modules transitively depend on this one (its blast radius) */
  dependents: number
  /** modules that become transitively clean if this is the only sorry fixed */
  unlocks: number
  /** no other sorry sits upstream — its own sorry is closeable right now */
  ready: boolean
  /** number of upstream sorry-modules that must be fixed before this can close */
  blockedBy: number
}

/** An upstream VCVio sorry that sits inside ArkLib's import closure. */
export interface FoundationCrack {
  id: string
  library: Library
  sorryCount: number
  /** ArkLib modules that transitively depend on this upstream sorry */
  arkDependents: number
}

/** Verification load of one subsystem (a module group), for the "where the
 *  work is" map. Mirrors {@link Tally} so it can drive the same stacked bar. */
export interface SubsystemLoad {
  /** group id, e.g. `ArkLib.ProofSystem` */
  id: string
  library: Library
  total: number
  clean: number
  tainted: number
  withSorry: number
  /** total sorry/admit occurrences across the group's modules */
  sorryCount: number
  /** heaviest sorry module in the group — the jump-to entry point */
  worst: string | null
}

export interface VerificationReport {
  overall: Tally & { progress: number }
  /**
   * The headline counts every module in both repos; this is the figure for the
   * proof libraries alone, excluding test suites, widgets, FFI shims, Rust
   * interop (TCB-isolated by design), and build/vendor files — the modules that
   * aren't the formal content being verified.
   */
  scope: {
    infraModules: number
    proofTotal: number
    proofClean: number
    proofProgress: number
  }
  /**
   * Trust surface beyond sorry, over proof modules. `native_decide` bypasses
   * the kernel; `@[extern]` / `@[implemented_by]` run native or swapped code in
   * place of the verified Lean. A sorry-free module using these is NOT fully
   * kernel-verified — this is the rest of the TCB the sorry count misses.
   */
  trustSurface: {
    nativeDecide: number
    extern: number
    implementedBy: number
    modules: Array<{
      id: string
      library: Library
      nativeDecide: number
      extern: number
      implementedBy: number
    }>
  }
  byLib: Record<Library, Tally>
  blueprint: { covered: number; total: number }
  docs: { documented: number; total: number }
  layering: {
    /** ArkLib → VCVio import edges — the expected, healthy direction */
    arkToVcvio: number
    /** distinct ArkLib modules that import VCVio directly (the bridge layer) */
    arkDirect: number
    /** VCVio → ArkLib import edges — a layering violation; must be 0 */
    violations: number
    /** ArkLib modules whose closure reaches the VCVio crypto foundation */
    arkOnVcvio: number
    arkTotal: number
  }
  /**
   * Soundness of the VCVio base ArkLib actually rests on. ArkLib's trust in
   * VCVio is only as good as the modules it imports: a clean dependency
   * direction is necessary but not sufficient — the upstream modules must
   * themselves be proven.
   */
  foundation: {
    /** distinct VCVio-layer modules ArkLib transitively imports (its base) */
    baseTotal: number
    /** of those, transitively clean (sound all the way down) */
    baseClean: number
    /** upstream VCVio sorries inside ArkLib's foundation, worst-first */
    cracks: FoundationCrack[]
    /** ArkLib modules inheriting at least one upstream VCVio sorry */
    arkOnSorry: number
    arkTotal: number
    /**
     * Bridge hygiene: how ArkLib reaches VCVio. Importing the whole-library
     * root (`import VCVio`) pulls in every VCVio module — including the
     * unproven crypto — so those edges inherit all of VCVio's taint regardless
     * of what the module actually uses. Fine-grained imports of specific
     * modules don't.
     */
    bridge: {
      /** total ArkLib → VCVio import edges */
      edges: number
      /** ArkLib modules that import the whole VCVio umbrella (`import VCVio`) */
      umbrellaModules: string[]
    }
  }
  /**
   * Topological work order of the sorry frontier. A sorry is "ready" when its
   * entire import closure is otherwise sorry-free, so closing it is real
   * progress now; a "blocked" sorry sits behind other sorries that must be
   * fixed first. Tells a verifier where to actually start.
   */
  readiness: {
    ready: number
    blocked: number
    /** ids of the closeable-now sorry modules — the actionable frontier */
    readyIds: string[]
  }
  /**
   * Where the progress bar moves after one focused round: close exactly the
   * ready (closeable-now) sorries and see how far the stack advances and how
   * big the next front becomes. Makes the headline forward-looking.
   */
  forecast: {
    /** sorries closeable right now (= readiness.ready) */
    ready: number
    /** modules transitively clean after the ready set is closed */
    projectedClean: number
    /** projectedClean as a fraction of the whole stack */
    projectedProgress: number
    /** projectedClean − current clean: modules this round turns green */
    newlyClean: number
    /** still-open sorries that become ready once this round lands */
    nextReady: number
  }
  /** where the remaining work lives: sorry-bearing subsystems, heaviest first */
  subsystems: SubsystemLoad[]
  /** highest-impact unfinished work: ready foundational sorries first */
  impact: ImpactItem[]
}

const emptyTally = (): Tally => ({ total: 0, clean: 0, tainted: 0, withSorry: 0 })

/**
 * Non-proof infrastructure: test suites (`*Test`), widgets, FFI shims, Rust
 * interop (explicitly TCB-isolated from the core), and build/vendor files.
 * These live in the repos but aren't the formal content being verified, so the
 * proof-scope figure excludes them.
 */
const INFRA_AREAS = new Set([
  'VCVioWidgets',
  'Interop',
  'FFI',
  'lakefile',
  'LibSodium',
  'third_party',
  'scripts',
])
const isInfraModule = (id: string): boolean => {
  const area = id.split('.')[0] ?? id
  return area.endsWith('Test') || INFRA_AREAS.has(area)
}

/**
 * The sorry-bearing modules in `id`'s forward import closure (excluding itself)
 * — i.e. the upstream blockers that taint it. For a clean module this is empty;
 * for a tainted one it is exactly what must be proven to make it trustworthy.
 * Heaviest (most sorries) first. Cheap enough to run per detail-panel render.
 */
export function upstreamBlockers(graph: Graph, id: string): GNode[] {
  const imports = new Map<string, string[]>()
  for (const n of graph.nodes) imports.set(n.id, [])
  for (const e of graph.edges) imports.get(e.source)?.push(e.target)
  const seen = new Set<string>([id])
  const queue = [id]
  while (queue.length) {
    const cur = queue.pop()
    if (cur === undefined) continue
    for (const t of imports.get(cur) ?? []) {
      if (!seen.has(t)) {
        seen.add(t)
        queue.push(t)
      }
    }
  }
  const node = new Map(graph.nodes.map((n) => [n.id, n]))
  const blockers: GNode[] = []
  for (const x of seen) {
    if (x === id) continue
    const n = node.get(x)
    if (n && n.sorryCount > 0) blockers.push(n)
  }
  return blockers.sort((a, b) => b.sorryCount - a.sorryCount || a.id.localeCompare(b.id))
}

/** Reverse adjacency: module id → the modules that import it. */
function importersOf(g: Graph): Map<string, string[]> {
  const importers = new Map<string, string[]>()
  for (const n of g.nodes) importers.set(n.id, [])
  for (const e of g.edges) importers.get(e.target)?.push(e.source)
  return importers
}

/** Forward adjacency: module id → the modules it imports. */
function importsOf(g: Graph): Map<string, string[]> {
  const imports = new Map<string, string[]>()
  for (const n of g.nodes) imports.set(n.id, [])
  for (const e of g.edges) imports.get(e.source)?.push(e.target)
  return imports
}

/**
 * Transitive closure of `seeds` over an adjacency map. Over the reverse
 * (importers) map this is everything that imports a seed; over the forward
 * (imports) map it is everything a seed depends on. The seeds are included.
 */
function reachable(adj: Map<string, string[]>, seeds: Iterable<string>): Set<string> {
  const seen = new Set<string>(seeds)
  const queue = [...seen]
  while (queue.length) {
    const cur = queue.pop()
    if (cur === undefined) continue
    for (const next of adj.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.add(next)
        queue.push(next)
      }
    }
  }
  return seen
}

export function computeVerification(g: Graph): VerificationReport {
  const importers = importersOf(g)
  const imports = importsOf(g)
  const node = new Map(g.nodes.map((n) => [n.id, n]))

  // Taint = everything that transitively imports a module with a local sorry.
  const sorryIds = g.nodes.filter((n) => n.sorryCount > 0).map((n) => n.id)
  const sorrySet = new Set(sorryIds)
  const tainted = reachable(importers, sorryIds)

  // Proof-scope figure: the same cleanliness, but over the formal content only
  // (infrastructure modules excluded). What "verifying ArkLib and VCVio" means.
  let proofTotal = 0
  let proofClean = 0
  for (const n of g.nodes) {
    if (isInfraModule(n.id)) continue
    proofTotal++
    if (n.sorryCount === 0 && !tainted.has(n.id)) proofClean++
  }

  // Trust surface beyond sorry, over proof modules only: where verification
  // relies on more than a kernel-checked proof (native_decide / extern /
  // implemented_by). Heaviest first.
  const trustModules = g.nodes
    .filter((n) => {
      if (isInfraModule(n.id)) return false
      const t = n.tcb
      return t.nativeDecide + t.extern + t.implementedBy > 0
    })
    .map((n) => ({
      id: n.id,
      library: n.library,
      nativeDecide: n.tcb.nativeDecide,
      extern: n.tcb.extern,
      implementedBy: n.tcb.implementedBy,
    }))
    .sort(
      (a, b) =>
        b.nativeDecide + b.extern + b.implementedBy -
        (a.nativeDecide + a.extern + a.implementedBy),
    )
  const trustSurface = {
    nativeDecide: trustModules.reduce((s, m) => s + m.nativeDecide, 0),
    extern: trustModules.reduce((s, m) => s + m.extern, 0),
    implementedBy: trustModules.reduce((s, m) => s + m.implementedBy, 0),
    modules: trustModules,
  }

  // Readiness: which sorry-modules sit upstream of each sorry. None means its
  // import closure is otherwise clean, so its own sorry is closeable now.
  const upstreamSorriesOf = new Map<string, string[]>()
  const blockedByOf = new Map<string, number>()
  for (const sid of sorryIds) {
    const ups: string[] = []
    for (const x of reachable(imports, [sid])) if (x !== sid && sorrySet.has(x)) ups.push(x)
    upstreamSorriesOf.set(sid, ups)
    blockedByOf.set(sid, ups.length)
  }

  const overall = emptyTally()
  const byLib: Record<Library, Tally> = { VCVio: emptyTally(), ArkLib: emptyTally() }
  for (const n of g.nodes) {
    const t = byLib[n.library]
    overall.total++
    t.total++
    if (n.sorryCount > 0) {
      overall.withSorry++
      t.withSorry++
    } else if (tainted.has(n.id)) {
      overall.tainted++
      t.tainted++
    } else {
      overall.clean++
      t.clean++
    }
  }

  // Per sorry module: blast radius (all dependents) AND marginal unlock — how
  // many modules would become transitively clean if this were the only fix.
  // A module is unlocked by S iff S is the ONLY sorry it transitively reaches.
  const dependentsBySorry = new Map<string, number>()
  const reachedCount = new Map<string, number>() // module → #sorries it reaches
  const onlySorry = new Map<string, string>() // module → its sole reached sorry
  for (const sid of sorryIds) {
    const reach = reachable(importers, [sid])
    dependentsBySorry.set(sid, reach.size - 1)
    for (const m of reach) {
      reachedCount.set(m, (reachedCount.get(m) ?? 0) + 1)
      onlySorry.set(m, sid)
    }
  }
  const unlockBySorry = new Map<string, number>()
  for (const [m, c] of reachedCount) {
    if (c !== 1) continue
    const sid = onlySorry.get(m)
    if (sid) unlockBySorry.set(sid, (unlockBySorry.get(sid) ?? 0) + 1)
  }
  const impact: ImpactItem[] = g.nodes
    .filter((n) => n.sorryCount > 0)
    .map((n) => ({
      id: n.id,
      library: n.library,
      sorryCount: n.sorryCount,
      dependents: dependentsBySorry.get(n.id) ?? 0,
      unlocks: unlockBySorry.get(n.id) ?? 0,
      ready: (blockedByOf.get(n.id) ?? 0) === 0,
      blockedBy: blockedByOf.get(n.id) ?? 0,
    }))
    // ready (closeable now) first, then by marginal unlock, then blast radius —
    // so the top of the list is always something you can actually close today.
    .sort(
      (a, b) =>
        Number(b.ready) - Number(a.ready) ||
        b.unlocks - a.unlocks ||
        b.dependents - a.dependents,
    )
    .slice(0, 8)
  let readyCount = 0
  for (const id of sorryIds) if ((blockedByOf.get(id) ?? 0) === 0) readyCount++

  // Forecast: project the bar after closing exactly the ready set. A module is
  // clean-after iff it isn't a still-open sorry and isn't tainted by one.
  const readySet = new Set(sorryIds.filter((id) => (blockedByOf.get(id) ?? 0) === 0))
  const remainingSorry = new Set(sorryIds.filter((id) => !readySet.has(id)))
  const taintAfter = reachable(importers, [...remainingSorry])
  let projectedClean = 0
  for (const n of g.nodes) if (!remainingSorry.has(n.id) && !taintAfter.has(n.id)) projectedClean++
  let nextReady = 0
  for (const id of remainingSorry) {
    if ((upstreamSorriesOf.get(id) ?? []).every((u) => readySet.has(u))) nextReady++
  }

  // Where the work lives: per-subsystem (module group) verification load. Only
  // groups that actually carry a sorry; heaviest by sorry count first. Each
  // tracks its worst module as a jump-to entry point.
  const groupAcc = new Map<
    string,
    {
      library: Library
      total: number
      clean: number
      tainted: number
      withSorry: number
      sorryCount: number
      worst: string | null
      worstCount: number
    }
  >()
  for (const n of g.nodes) {
    const a =
      groupAcc.get(n.group) ??
      {
        library: n.library,
        total: 0,
        clean: 0,
        tainted: 0,
        withSorry: 0,
        sorryCount: 0,
        worst: null,
        worstCount: 0,
      }
    a.total++
    if (n.sorryCount > 0) {
      a.withSorry++
      a.sorryCount += n.sorryCount
      if (n.sorryCount > a.worstCount) {
        a.worst = n.id
        a.worstCount = n.sorryCount
      }
    } else if (tainted.has(n.id)) {
      a.tainted++
    } else {
      a.clean++
    }
    groupAcc.set(n.group, a)
  }
  const subsystems: SubsystemLoad[] = [...groupAcc.entries()]
    .filter(([, a]) => a.sorryCount > 0)
    .map(([id, a]) => ({
      id,
      library: a.library,
      total: a.total,
      clean: a.clean,
      tainted: a.tainted,
      withSorry: a.withSorry,
      sorryCount: a.sorryCount,
      worst: a.worst,
    }))
    .sort((x, y) => y.sorryCount - x.sorryCount || x.clean / x.total - y.clean / y.total)
    .slice(0, 7)

  // Layering: ArkLib should rest on VCVio, never the reverse. Also track which
  // ArkLib modules reach VCVio via the whole-library umbrella (`import VCVio`,
  // i.e. an edge to the VCVio root module whose id equals its library name) —
  // those inherit all of VCVio's taint, not just what they use.
  let arkToVcvio = 0
  let violations = 0
  const arkDirectSet = new Set<string>()
  const umbrellaSet = new Set<string>()
  for (const e of g.edges) {
    const s = node.get(e.source)
    const t = node.get(e.target)
    if (!s || !t || s.library === t.library) continue
    if (s.library === 'ArkLib' && t.library === 'VCVio') {
      arkToVcvio++
      arkDirectSet.add(e.source)
      if (t.id === t.library) umbrellaSet.add(e.source)
    } else if (s.library === 'VCVio' && t.library === 'ArkLib') violations++
  }
  const reachesVcvio = reachable(
    importers,
    g.nodes.filter((n) => n.library === 'VCVio').map((n) => n.id),
  )
  let arkOnVcvio = 0
  let arkTotal = 0
  for (const n of g.nodes) {
    if (n.library !== 'ArkLib') continue
    arkTotal++
    if (reachesVcvio.has(n.id)) arkOnVcvio++
  }

  // Foundation soundness: the VCVio base ArkLib actually rests on, and the
  // upstream sorries that crack it. ArkLib's forward closure ∩ VCVio is its
  // trusted base; the VCVio sorries inside that closure are the cracks, each
  // weighted by how many ArkLib modules inherit it.
  const arkIds = g.nodes.filter((n) => n.library === 'ArkLib').map((n) => n.id)
  const arkSet = new Set(arkIds)
  const arkClosure = reachable(imports, arkIds)
  const base = [...arkClosure].filter((id) => node.get(id)?.library === 'VCVio')
  const baseClean = base.filter((id) => {
    const n = node.get(id)
    return n ? n.sorryCount === 0 && !tainted.has(id) : false
  }).length
  const vcvioSorryIds = sorryIds.filter((id) => node.get(id)?.library === 'VCVio')
  const cracks: FoundationCrack[] = vcvioSorryIds
    .filter((id) => arkClosure.has(id))
    .map((id) => {
      const n = node.get(id)
      const dependents = reachable(importers, [id])
      let arkDependents = 0
      for (const d of dependents) if (arkSet.has(d)) arkDependents++
      return { id, library: 'VCVio' as Library, sorryCount: n?.sorryCount ?? 0, arkDependents }
    })
    .sort((a, b) => b.arkDependents - a.arkDependents || b.sorryCount - a.sorryCount)
  const taintedByVcvio = reachable(importers, vcvioSorryIds)
  let arkOnSorry = 0
  for (const id of arkIds) if (taintedByVcvio.has(id)) arkOnSorry++

  return {
    overall: { ...overall, progress: overall.total ? overall.clean / overall.total : 0 },
    scope: {
      infraModules: overall.total - proofTotal,
      proofTotal,
      proofClean,
      proofProgress: proofTotal ? proofClean / proofTotal : 0,
    },
    trustSurface,
    byLib,
    blueprint: {
      covered: g.nodes.filter((n) => n.blueprint).length,
      total: g.nodes.length,
    },
    docs: {
      documented: g.nodes.filter((n) => n.desc).length,
      total: g.nodes.length,
    },
    layering: { arkToVcvio, arkDirect: arkDirectSet.size, violations, arkOnVcvio, arkTotal },
    foundation: {
      baseTotal: base.length,
      baseClean,
      cracks,
      arkOnSorry,
      arkTotal,
      bridge: {
        edges: arkToVcvio,
        umbrellaModules: [...umbrellaSet].sort((a, b) => a.localeCompare(b)),
      },
    },
    readiness: {
      ready: readyCount,
      blocked: sorryIds.length - readyCount,
      readyIds: [...readySet].sort((a, b) => a.localeCompare(b)),
    },
    forecast: {
      ready: readyCount,
      projectedClean,
      projectedProgress: overall.total ? projectedClean / overall.total : 0,
      newlyClean: projectedClean - overall.clean,
      nextReady,
    },
    subsystems,
    impact,
  }
}
