# Proof Console — Verified·zkEVM Dashboard

A traversable dependency-graph dashboard over the two Verified-zkEVM Lean
libraries — [**VCVio**](https://github.com/Verified-zkEVM/VCV-io) (the
oracle-computation / crypto framework) and
[**ArkLib**](https://github.com/Verified-zkEVM/ArkLib) (the SNARK proof-system
layer built on top of it). Both are vendored as pinned git submodules under
`vendor/`.

**Live:** [vzkevm.fly.dev](https://vzkevm.fly.dev) (Fly.io, scale-to-zero).

First-time visitors get a one-screen explainer (what this is, the headline
"% proven", and the colour key); it's shown once and reopenable from the **ⓘ**
button. Any view — lens, drilled cluster, selection, search, open panel — is
encoded in the URL, so the **share** button copies a deep link straight to
what you're looking at.

The graph is one data model viewed through four **lenses**:

| Lens | What it shows |
|------|---------------|
| **Navigate** | Structural map — nodes coloured by library, sized by declaration count. |
| **Architecture** | How ArkLib stacks on VCVio — a top-down layered import DAG with cross-library edges highlighted. |
| **Progress** | Transitive proof health — green = proven to the root, amber = rests on an unproven dependency, red = carries a `sorry`/`admit`. |
| **Blueprint** | Modules referenced by ArkLib's leanblueprint `\lean{…}` macros. |

You start in a **cluster overview** (~70 nodes), click a cluster to **drill
into its modules**, select any node for a detail panel with `file:line` /
GitHub source links, and search across modules at any time.

## Quick start

```bash
git clone --recurse-submodules <this-repo> VerifiedZKEVMDashboard
cd VerifiedZKEVMDashboard
pnpm install
pnpm regen      # parse the vendored Lean libs -> public/graph.json
pnpm dev        # http://localhost:3000
```

If you already cloned without submodules:

```bash
git submodule update --init --recursive
```

## How it works

```
vendor/VCV-io  ┐                              ┌ src/        TanStack Start app
vendor/ArkLib  ┴─ extractor/extract.mjs ──► public/graph.json ──► Cytoscape graph
```

- **`extractor/extract.mjs`** — a build-free Node script. It parses `import`
  lines, declaration headers, `sorry`/`admit` counts, and blueprint references
  straight from the vendored `.lean` source, then writes `public/graph.json`
  (the single data contract: `module` nodes + `imports` edges with per-module
  metadata). No Lean toolchain or build required.
- **`src/`** — a [TanStack Start](https://tanstack.com/start) (React + Vite)
  app. [Cytoscape.js](https://js.cytoscape.org) with an ELK layered/stress
  layout renders the graph; the four lenses are filters + colourings over the
  one model.

Re-run `pnpm regen` whenever you bump the submodules to a new commit.

## Pinned versions

The submodules track the **public** GitHub commits, so the dashboard reflects
the canonical released state of each library:

- `vendor/VCV-io` → `Verified-zkEVM/VCV-io@main`
- `vendor/ArkLib` → `Verified-zkEVM/ArkLib@6d282249`

## Roadmap — Phase 2

Phase 1 (this) is module-level and parses source directly, so proof status is a
heuristic (`sorry`/`admit` outside comments). Phase 2 adds a Lean metaprogram
run in ArkLib's lake environment that walks `Environment.constants` to emit:

- **declaration-level** nodes and `uses` edges (drill below the module level), and
- ground-truth axiom hygiene via `CollectAxioms` (real `sorryAx` / `native_decide`
  taint, the same data as `#print axioms`).

That requires a one-time build of the submodules; the graph schema already has
room for `decl` nodes and `uses` edges.

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm regen` | Rebuild `public/graph.json` from the vendored submodules. |
| `pnpm dev` | Dev server on port 3000. |
| `pnpm build` | Production build (`.output/`). |
| `pnpm preview` | Preview the production build. |
