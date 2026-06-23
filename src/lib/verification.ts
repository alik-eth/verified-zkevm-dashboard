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

import type { Graph, Library } from './graph'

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
}

export interface VerificationReport {
  overall: Tally & { progress: number }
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
  /** highest-impact unfinished work: sorries ranked by blast radius */
  impact: ImpactItem[]
}

const emptyTally = (): Tally => ({ total: 0, clean: 0, tainted: 0, withSorry: 0 })

/** Reverse adjacency: module id → the modules that import it. */
function importersOf(g: Graph): Map<string, string[]> {
  const importers = new Map<string, string[]>()
  for (const n of g.nodes) importers.set(n.id, [])
  for (const e of g.edges) importers.get(e.target)?.push(e.source)
  return importers
}

/** Reverse-reachable set from `seeds` over import edges = everything that (transitively) imports a seed. */
function reverseReach(importers: Map<string, string[]>, seeds: Iterable<string>): Set<string> {
  const seen = new Set<string>(seeds)
  const queue = [...seen]
  while (queue.length) {
    const cur = queue.pop()
    if (cur === undefined) continue
    for (const imp of importers.get(cur) ?? []) {
      if (!seen.has(imp)) {
        seen.add(imp)
        queue.push(imp)
      }
    }
  }
  return seen
}

export function computeVerification(g: Graph): VerificationReport {
  const importers = importersOf(g)
  const node = new Map(g.nodes.map((n) => [n.id, n]))

  // Taint = everything that transitively imports a module with a local sorry.
  const sorryIds = g.nodes.filter((n) => n.sorryCount > 0).map((n) => n.id)
  const tainted = reverseReach(importers, sorryIds)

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
    const reach = reverseReach(importers, [sid])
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
    }))
    .sort((a, b) => b.unlocks - a.unlocks || b.dependents - a.dependents)
    .slice(0, 8)

  // Layering: ArkLib should rest on VCVio, never the reverse.
  let arkToVcvio = 0
  let violations = 0
  const arkDirectSet = new Set<string>()
  for (const e of g.edges) {
    const s = node.get(e.source)
    const t = node.get(e.target)
    if (!s || !t || s.library === t.library) continue
    if (s.library === 'ArkLib' && t.library === 'VCVio') {
      arkToVcvio++
      arkDirectSet.add(e.source)
    } else if (s.library === 'VCVio' && t.library === 'ArkLib') violations++
  }
  const reachesVcvio = reverseReach(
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

  return {
    overall: { ...overall, progress: overall.total ? overall.clean / overall.total : 0 },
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
    impact,
  }
}
