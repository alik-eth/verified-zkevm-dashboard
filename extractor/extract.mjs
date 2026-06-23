#!/usr/bin/env node
// Phase-1 extractor for the Verified-zkEVM dashboard.
//
// Reads the two vendored Lean libraries (no build required), parses module
// structure, `import` edges, declaration/sorry counts, and blueprint coverage,
// then emits `public/graph.json` — the single data contract consumed by the
// TanStack frontend.
//
// Node kinds: "module". Edge kinds: "imports".
// Phase 2 (a Lean `CollectAxioms` walker) will add "decl" nodes, "uses" edges,
// and ground-truth axiom hygiene; this script intentionally stays build-free.

import {
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
  existsSync,
} from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execSync } from 'node:child_process'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const OUT = join(ROOT, 'public', 'graph.json')

/** The two vendored libraries. `name` is the dashboard-facing library tag. */
const LIBS = [
  {
    name: 'VCVio',
    dir: join(ROOT, 'vendor', 'VCV-io'),
    repo: 'https://github.com/Verified-zkEVM/VCV-io',
    prefix: 'vendor/VCV-io/',
  },
  {
    name: 'ArkLib',
    dir: join(ROOT, 'vendor', 'ArkLib'),
    repo: 'https://github.com/Verified-zkEVM/ArkLib',
    prefix: 'vendor/ArkLib/',
  },
]

const SKIP_DIRS = new Set(['.lake', '.git', 'node_modules', '.github', 'blueprint'])

// Import prefixes that are external to the two libs (Mathlib & friends). Edges
// to these are dropped so the graph is about VCVio/ArkLib, not all of Mathlib.
const EXTERNAL_PREFIXES = [
  'Mathlib', 'Std', 'Init', 'Batteries', 'Aesop', 'Qq', 'Plausible',
  'LeanSearchClient', 'ImportGraph', 'ProofWidgets', 'Lean', 'Cli', 'Loom',
]

// ---------------------------------------------------------------------------
// File walking
// ---------------------------------------------------------------------------

/** Recursively collect every `.lean` file under `dir`, skipping build/junk dirs. */
function walkLean(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) walkLean(full, acc)
    else if (entry.endsWith('.lean')) acc.push(full)
  }
  return acc
}

/** `<libdir>/A/B/C.lean` -> Lean module name `A.B.C`. */
function moduleNameOf(libDir, file) {
  return relative(libDir, file).replace(/\.lean$/, '').split(/[\\/]/).join('.')
}

// ---------------------------------------------------------------------------
// Source analysis (heuristic — Phase 2 replaces status with CollectAxioms truth)
// ---------------------------------------------------------------------------

/** Strip Lean comments so we don't count `sorry` mentioned in prose/docstrings. */
function stripComments(src) {
  // Block comments /- ... -/ (also /-! ... -/). Lean nests these; we approximate
  // with a non-greedy global strip, which is good enough for status heuristics.
  let s = src.replace(/\/-[\s\S]*?-\//g, ' ')
  // Line comments -- ... to end of line.
  s = s.replace(/--[^\n]*/g, ' ')
  return s
}

const DECL_RE =
  /^\s*(?:@\[[^\]]*\]\s*)*(?:(?:private|protected|noncomputable|partial|unsafe|scoped|local)\s+)*(theorem|lemma|def|instance|structure|inductive|abbrev|class|opaque|axiom|example)\s+([A-Za-z0-9_'.«»]+)/

/** Parse a stripped source for declaration short-names. */
function analyzeSource(stripped) {
  const declLeaves = new Set()
  let declCount = 0
  for (const line of stripped.split('\n')) {
    const m = DECL_RE.exec(line)
    if (m) {
      declCount++
      const leaf = m[2].split('.').pop().replace(/[«»]/g, '')
      if (leaf) declLeaves.add(leaf)
    }
  }
  return { declCount, declLeaves }
}

/** A declaration opener with an OPTIONAL name (so `example`/anonymous reset too). */
const DECL_KW_RE =
  /^\s*(?:@\[[^\]]*\]\s*)*(?:(?:private|protected|noncomputable|partial|unsafe|scoped|local|nonrec)\s+)*(theorem|lemma|def|instance|structure|inductive|abbrev|class|opaque|axiom|example)\b\s*([A-Za-z0-9_'.«»]+)?/

/**
 * Line-accurate `sorry`/`admit` detection: scans the original source tracking
 * nested `/- … -/` and `--` comments (so prose never counts), and attributes
 * each to its enclosing declaration. Returns `[{ line, name }]`.
 */
function sorriesOf(src) {
  const lines = src.split('\n')
  const out = []
  let depth = 0 // /- … -/ nesting
  let decl = '—'
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    let code = ''
    let j = 0
    while (j < line.length) {
      if (depth > 0) {
        if (line[j] === '-' && line[j + 1] === '/') {
          depth--
          j += 2
        } else if (line[j] === '/' && line[j + 1] === '-') {
          depth++
          j += 2
        } else j++
      } else if (line[j] === '/' && line[j + 1] === '-') {
        depth++
        j += 2
      } else if (line[j] === '-' && line[j + 1] === '-') {
        break // line comment
      } else {
        code += line[j]
        j++
      }
    }
    const dm = DECL_KW_RE.exec(code)
    if (dm) decl = dm[2] ? dm[2].split('.').pop().replace(/[«»]/g, '') : dm[1]
    if (/\b(sorry|admit)\b/.test(code)) out.push({ line: i + 1, name: decl })
  }
  return out
}

/**
 * The module docstring — the first `/-! … -/` block (Lean's module-doc form,
 * distinct from the `/- Copyright … -/` header). Returns trimmed text or null.
 */
function moduleDoc(src) {
  const m = src.match(/\/-!\s*([\s\S]*?)-\//)
  if (!m) return null
  const text = m[1]
    .replace(/^[#\s]+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  return text ? text.slice(0, 400) : null
}

// ---------------------------------------------------------------------------
// Blueprint coverage (ArkLib ships a leanblueprint that references both libs)
// ---------------------------------------------------------------------------

/**
 * Map each declaration leaf-name referenced by a `\lean{…}` macro to the
 * concrete blueprint locations (file relative to the ArkLib repo + line).
 */
function blueprintRefs() {
  const refs = new Map() // leaf -> [{ file, line }]
  const arkDir = LIBS.find((l) => l.name === 'ArkLib').dir
  const bpDir = join(arkDir, 'blueprint')
  if (!existsSync(bpDir)) return refs
  for (const file of walkAny(bpDir, ['.tex'])) {
    const rel = relative(arkDir, file)
    const lines = readFileSync(file, 'utf8').split('\n')
    for (let i = 0; i < lines.length; i++) {
      for (const m of lines[i].matchAll(/\\lean\{([^}]+)\}/g)) {
        for (const name of m[1].split(',')) {
          const leaf = name.trim().split('.').pop()
          if (!leaf) continue
          if (!refs.has(leaf)) refs.set(leaf, [])
          refs.get(leaf).push({ file: rel, line: i + 1 })
        }
      }
    }
  }
  return refs
}

function walkAny(dir, exts, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git') continue
    const full = join(dir, entry)
    const st = statSync(full)
    if (st.isDirectory()) walkAny(full, exts, acc)
    else if (exts.some((e) => entry.endsWith(e))) acc.push(full)
  }
  return acc
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

/** Coarse cluster for coloring/layout: first two module segments. */
function groupOf(moduleName) {
  const segs = moduleName.split('.')
  return segs.length >= 2 ? `${segs[0]}.${segs[1]}` : segs[0]
}

function gitPin(libDir) {
  try {
    return execSync('git rev-parse HEAD', { cwd: libDir }).toString().trim()
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Build the graph
// ---------------------------------------------------------------------------

function build() {
  const bpRefs = blueprintRefs()
  /** module name -> node */
  const nodes = new Map()
  /** module name -> source lines (kept to resolve concrete-usage lines later) */
  const srcLinesByMod = new Map()
  /** raw import pairs, filtered to internal targets after all nodes are known */
  const rawImports = []

  for (const lib of LIBS) {
    if (!existsSync(lib.dir)) {
      console.error(`! vendor dir missing: ${lib.dir} (did submodules init?)`)
      continue
    }
    for (const file of walkLean(lib.dir)) {
      const mod = moduleNameOf(lib.dir, file)
      const src = readFileSync(file, 'utf8')
      const stripped = stripComments(src)
      const { declCount, declLeaves } = analyzeSource(stripped)
      const sorries = sorriesOf(src)

      // Trust surface beyond sorry: mechanisms that rely on more than a
      // kernel-checked proof. `native_decide` bypasses the kernel (trusts the
      // compiler); `@[extern]` runs native code instead of the Lean def;
      // `@[implemented_by]` swaps in an unverified-equivalent implementation.
      const tcb = {
        nativeDecide: (stripped.match(/\bnative_decide\b/g) ?? []).length,
        extern: (stripped.match(/@\[\s*extern\b/g) ?? []).length,
        implementedBy: (stripped.match(/@\[\s*implemented_by\b/g) ?? []).length,
      }

      let bpCovered = 0
      const blueprintSites = []
      for (const leaf of declLeaves) {
        const sites = bpRefs.get(leaf)
        if (!sites) continue
        bpCovered++
        for (const s of sites) blueprintSites.push({ name: leaf, file: s.file, line: s.line })
      }

      nodes.set(mod, {
        id: mod,
        label: mod.split('.').pop(),
        kind: 'module',
        library: lib.name,
        group: groupOf(mod),
        path: relative(ROOT, file),
        loc: src.split('\n').length,
        desc: moduleDoc(src),
        declCount,
        declNames: [...declLeaves].sort((a, b) => a.localeCompare(b)),
        sorryCount: sorries.length,
        sorries,
        tcb,
        status: sorries.length > 0 ? 'sorry' : 'clean',
        blueprintCount: bpCovered,
        blueprintSites: blueprintSites.slice(0, 30),
        blueprint: bpCovered > 0,
      })

      // Parse imports from the ORIGINAL source (line numbers preserved). Keep the
      // source lines so we can later resolve the first concrete-usage line.
      const srcLines = src.split('\n')
      srcLinesByMod.set(mod, srcLines)
      for (let i = 0; i < srcLines.length; i++) {
        const m = /^\s*import\s+([A-Za-z0-9_.]+)/.exec(srcLines[i])
        if (m) rawImports.push([mod, m[1], i + 1])
      }
    }
  }

  const isExternal = (mod) =>
    EXTERNAL_PREFIXES.some((p) => mod === p || mod.startsWith(p + '.'))

  const edges = []
  const seen = new Set()
  for (const [source, target, line] of rawImports) {
    if (isExternal(target) || !nodes.has(target)) continue
    const key = `${source} ${target}`
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({
      id: `e${edges.length}`,
      source,
      target,
      kind: 'imports',
      line,
      cross: nodes.get(source).library !== nodes.get(target).library,
    })
  }

  // Concrete-usage resolution (heuristic): for each edge M → X, find the first
  // line in M's body that references a name X declares. Approximates "where M
  // actually uses X" (exact attribution is Phase-2 / CollectAxioms work).
  const declSetByMod = new Map()
  for (const n of nodes.values()) declSetByMod.set(n.id, new Set(n.declNames))
  const edgesBySource = new Map()
  for (const e of edges) {
    if (!edgesBySource.has(e.source)) edgesBySource.set(e.source, [])
    edgesBySource.get(e.source).push(e)
  }
  for (const [mod, mEdges] of edgesBySource) {
    const srcLines = srcLinesByMod.get(mod)
    if (!srcLines) continue
    // names of interest = union of declarations of everything M imports
    const nameOwners = new Map() // declName -> [target ids]
    for (const e of mEdges) {
      for (const nm of declSetByMod.get(e.target) ?? []) {
        if (!nameOwners.has(nm)) nameOwners.set(nm, [])
        nameOwners.get(nm).push(e.target)
      }
    }
    if (nameOwners.size === 0) continue
    // first line each name of interest appears (skipping the import block)
    const firstSeen = new Map()
    for (let i = 0; i < srcLines.length; i++) {
      if (/^\s*import\s/.test(srcLines[i])) continue
      for (const tok of srcLines[i].match(/[A-Za-z0-9_']+/g) ?? []) {
        if (nameOwners.has(tok) && !firstSeen.has(tok)) firstSeen.set(tok, i + 1)
      }
    }
    for (const e of mEdges) {
      let bestLine = Infinity
      let bestName = null
      for (const nm of declSetByMod.get(e.target) ?? []) {
        const l = firstSeen.get(nm)
        if (l !== undefined && l < bestLine) {
          bestLine = l
          bestName = nm
        }
      }
      if (bestName) {
        e.usageLine = bestLine
        e.usageName = bestName
      }
    }
  }

  // Fan-in / fan-out degrees for node sizing.
  const inDeg = new Map()
  const outDeg = new Map()
  for (const e of edges) {
    outDeg.set(e.source, (outDeg.get(e.source) || 0) + 1)
    inDeg.set(e.target, (inDeg.get(e.target) || 0) + 1)
  }
  for (const n of nodes.values()) {
    n.inDegree = inDeg.get(n.id) || 0
    n.outDegree = outDeg.get(n.id) || 0
  }

  // Transitive verification status. A module is `sorry` if it has a local
  // sorry/admit, `tainted` if its import closure reaches one (clean locally but
  // resting on an unproven dependency), else `clean`. This is the same
  // closure the dashboard tally takes, baked onto every node so the Progress
  // lens colours by *transitive* cleanliness and matches the headline metric.
  const importersOf = new Map()
  for (const n of nodes.values()) importersOf.set(n.id, [])
  for (const e of edges) importersOf.get(e.target)?.push(e.source)
  const taintedSet = new Set()
  const stack = []
  for (const n of nodes.values()) if (n.sorryCount > 0) { taintedSet.add(n.id); stack.push(n.id) }
  while (stack.length) {
    const cur = stack.pop()
    for (const imp of importersOf.get(cur) ?? []) {
      if (!taintedSet.has(imp)) { taintedSet.add(imp); stack.push(imp) }
    }
  }
  for (const n of nodes.values()) {
    n.taint = n.sorryCount > 0 ? 'sorry' : taintedSet.has(n.id) ? 'tainted' : 'clean'
  }

  const nodeList = [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id))
  return { nodeList, edges }
}

function summarize(nodeList, edges) {
  const byLib = {}
  for (const n of nodeList) {
    const s = (byLib[n.library] ||= {
      modules: 0,
      decls: 0,
      sorryModules: 0,
      sorries: 0,
      blueprintModules: 0,
    })
    s.modules++
    s.decls += n.declCount
    s.sorries += n.sorryCount
    if (n.sorryCount > 0) s.sorryModules++
    if (n.blueprint) s.blueprintModules++
  }
  return {
    libraries: byLib,
    crossLibEdges: edges.filter((e) => e.cross).length,
  }
}

function main() {
  const { nodeList, edges } = build()
  const graph = {
    meta: {
      generatedAt: new Date().toISOString(),
      phase: 1,
      repoRoot: ROOT,
      pins: Object.fromEntries(LIBS.map((l) => [l.name, gitPin(l.dir)])),
      repos: Object.fromEntries(
        LIBS.map((l) => [
          l.name,
          { url: l.repo, prefix: l.prefix, pin: gitPin(l.dir) },
        ]),
      ),
      counts: { modules: nodeList.length, imports: edges.length },
      summary: summarize(nodeList, edges),
      note:
        'Phase 1: module-level graph from source parsing. Status is a heuristic ' +
        '(sorry/admit outside comments); Phase 2 replaces it with CollectAxioms truth.',
    },
    nodes: nodeList,
    edges,
  }
  writeFileSync(OUT, JSON.stringify(graph, null, 2))
  const s = graph.meta.summary.libraries
  console.log(`graph.json written -> ${relative(ROOT, OUT)}`)
  console.log(`  ${nodeList.length} modules, ${edges.length} import edges`)
  for (const [lib, st] of Object.entries(s)) {
    console.log(
      `  ${lib}: ${st.modules} modules, ${st.decls} decls, ` +
        `${st.sorryModules} w/ sorry (${st.sorries} total), ` +
        `${st.blueprintModules} blueprint-covered`,
    )
  }
  console.log(`  cross-lib edges: ${graph.meta.summary.crossLibEdges}`)
}

main()
