# Proof Console — UX Analysis

_Heuristic review grounded in the live app (localhost:3000) and source
(`src/`, `extractor/`). Phase 1, module-level._

## Executive summary

Proof Console has a **strong skeleton**: one graph model viewed through four
lenses is an elegant, scalable idea; the cluster → module → detail drill
hierarchy is sound; the source links (GitHub + VS Code), scope breadcrumb, and
dark "instrument" aesthetic all fit the audience. The build-free extractor is a
pragmatic call that made the whole thing shippable without a Lean build.

But the tool's **center of gravity is misaligned with its primary user**. A
proof-campaign researcher lives and dies by a specific signal: *is this headline
theorem assumption-free / non-vacuous / free of `sorryAx`?* That signal is
exactly the **unbuilt Phase 2**. Meanwhile the **built "Progress" lens is a
textual `sorry`/`admit` heuristic** that can both over-count (prose) and, more
dangerously, give **false confidence** — a module can be "clean" (no `sorry`)
while housing a vacuous or `sorryAx`-tainted theorem, which is precisely the
failure mode this user fights (see the project's own `#228 was VACUOUS` and
`#188 forgery_yields_collision was FALSE-as-stated` history).

Secondary friction: granularity stops at modules (campaigners think in
**theorem names**), the clustering is mechanical (35 of 72 clusters are
singletons; the largest, `ArkLib.Data`, is 113 modules), search is module-only,
and the "all modules" view is a 689-node hairball (~8 s layout, labels hidden).

**Net:** it's an excellent **map** and onboarding aid today; it is not yet a
**campaign workbench**. The three highest-leverage moves are (1) ship
declaration-level nodes + real axiom hygiene, (2) make the current status
honest about being a heuristic, (3) fix clustering and the all-modules
legibility.

---

## 1. Use cases / jobs-to-be-done

### P1 — The Campaigner (primary, the repo owner)
Running multi-week, multi-session proofs (`#188`, `#228`); obsessed with
`sorry` count, axiom cleanliness of *headline* theorems, and vacuity.
- **Jobs:** "Which theorems still have `sorry`?" · "Is
  `euf_cma_security_of_nma` axiom-clean (no `sorryAx`)?" · "If I touch this
  lemma, what downstream breaks?" · "Where did this campaign leave off?"
- **Today:** Can eyeball *module-level* sorry density (Progress lens) and see
  architecture, but **cannot drill to a theorem, search a theorem name, trust
  the status, or see axiom info at all.** The crown-jewel jobs are unserved or
  only heuristically approximated.
- **Verdict:** Partially served, and the part that's served is the least
  valuable to this persona. **The most valuable feature is the one not built.**

### P2 — The Onboarder (best current fit)
A newcomer (or the broader Verified-zkEVM team) learning the codebase.
- **Jobs:** "How does ArkLib sit on VCVio?" · "Where does `Sumcheck` live and
  what does it sit on?" · "What are the big foundational modules?"
- **Today:** The **Architecture lens** (top-down layered DAG with cross-library
  edges) answers the stacking question well; Navigate + degree-sizing surface
  foundations; search-by-name + drill find a concept's home. This is the
  tool's **strongest, most complete flow.**
- **Verdict:** Well served. Lead with this in any demo.

### P3 — The Maintainer / Reviewer
Assessing coupling, layering health, refactor blast-radius.
- **Jobs:** "What are the high-fan-in choke points?" · "Any layering smells
  (e.g. something low importing something high)?" · "How tangled is cluster X?"
- **Today:** Node size ∝ degree and the cross-lib edge highlight give hints, but
  there's **no ranked metrics view, no fan-in/out leaderboard, no cycle/layer
  warning.** You infer from the picture.
- **Verdict:** Partially served; needs a tabular/metrics companion to the graph.

### P4 — The Auditor (implied, NOT served)
Wants to certify "this security theorem rests only on
`[propext, Classical.choice, Quot.sound]`."
- The product's framing (a *Verified*-zkEVM proof console) implies this, but the
  tool **cannot answer it** — no axiom data exists in Phase 1. This is the
  biggest expectation-vs-capability gap.

---

## 2. Feature analysis

### What exists, and how well it works
- **Lens system (4 views over one model)** — *Strong.* The best architectural
  decision; recolor/relayout is smooth and the legend is lens-aware.
- **Drill: cluster → module → detail** — *Good idea, uneven payoff.* Works, but
  see clustering problems below.
- **Detail panel + source links (GitHub @pin, VS Code)** — *Excellent, high
  value.* The GitHub-at-pinned-commit link is exactly right for a vendored,
  version-pinned tool.
- **Search** — *Works, but shallow.* Matches module/cluster names only; dims
  non-matches; no auto-drill to results; can't find a declaration.
- **KPI header / scope breadcrumb / legend** — *Good orientation.* KPIs are
  accurate (verified: 80 modules-with-sorry = 65 ArkLib + 15 VCVio).
- **Aesthetic (blueprint/phosphor HUD, grain, scanline)** — *Strong identity,*
  appropriate restraint; mostly polish (see "impressive-but-low-value").

### Gaps, by impact
1. **Declaration-level nodes + real axiom hygiene (Phase 2).** *Highest impact.*
   It is the primary persona's core job and the product's implied promise.
   Without it the tool is a map, not a verification instrument.
2. **Theorem/declaration search + "jump to."** Campaigners search by names like
   `gpv_tape_avg_flag_le_collisionBound`; today search can't see declarations.
3. **A "worklist" companion to the graph** — a filterable *table* of
   modules/theorems by status (has-sorry, sorryAx, blueprint-uncovered),
   sortable, exportable. The graph is for comprehension; a list is for *work*.
   The KPI says "80 modules w/ sorry" but offers no way to enumerate them.
4. **Meaningful clustering** (see §3-F3). Mechanical first-two-segments yields
   35 singletons + a 113-node mega-cluster.
5. **Node hover tooltips** (cheap, high value): today you must *click* a node to
   learn its name — every identification costs a selection.
6. **Colorblind-safe status encoding** (cheap): Progress uses green/red only.
7. **Deep-linkable state** (URL ↔ lens/scope/selection) for sharing a finding.

### Impressive but low-value
- **The "all modules" 689-node hairball.** A great screenshot, poor instrument:
  ~8 s ELK-stress layout, labels suppressed, heavy overlap. It reads as "wow"
  but answers no question better than the cluster overview does.
- **Scanline / grain atmospherics.** Lovely; pure polish. Fine to keep, but it's
  not moving any job forward.

### Small but high-value
- Node tooltips · a "this status is a textual heuristic" note in the Progress
  lens · `Esc` to clear selection/search · a sorry/axiom worklist drawer ·
  colorblind-safe status (shape/icon + color).

---

## 3. Usability evaluation (heuristic, with severity + fix)

Severity scale: **Critical** (blocks a core job / misleads) · **Serious**
(major friction) · **Minor** · **Polish**.

- **F1 — Status is a heuristic presented as truth. [Serious, leaning Critical
  for the primary user]** "Match between system and reality": the Progress lens
  colors a module red iff its source text contains `sorry`/`admit` outside
  comments (`extractor/extract.mjs`). It silently misses the failure mode this
  user cares about most — a theorem that is `sorryAx`-tainted or **vacuous with
  no `sorry`** reads as *clean*. *Fix:* (a) label the lens "Progress
  (heuristic)" with a tooltip until Phase 2; (b) ship `CollectAxioms` truth and
  make "axiom-clean" the headline status; (c) flag a module as "unknown" rather
  than "clean" when it has no `sorry` but exports theorems that could be
  vacuous.

- **F2 — No declaration granularity / theorem search. [Serious]** The mental
  model of the user is theorems; the tool's atom is the module. *Fix:* Phase-2
  decl nodes; meanwhile let search match declaration leaf-names already parsed
  by the extractor (it captures `declLeaves` but discards them).

- **F3 — Mechanical clustering produces noise + mega-clusters. [Serious]**
  72 clusters, **35 singletons**, largest `ArkLib.Data`=113, then 69/58/49/43.
  The overview is cluttered with one-module dots while drilling a mega-cluster
  dumps 113 nodes into one layered layout. *Fix:* cap/merge singletons into a
  parent ("VCVio · misc"), and for big clusters add a third level (3-segment
  sub-grouping) so a drill lands on ~15–30 nodes, not 113.

- **F4 — "All modules" view is slow + illegible. [Serious]** 689 nodes via ELK
  `stress` (~8 s) with `min-zoomed-font-size: 9` hiding nearly all labels at fit
  zoom. *Fix:* default this view to a faster layout (elk `force`/`fcose`) with a
  progress indicator; render labels only for high-degree hubs; or gate it behind
  a confirm. Consider not offering raw all-689 at all — the cluster overview is
  the better default.

- **F5 — Accessibility. [Serious]** (1) Progress lens is **green/red only** →
  fails for deuteranopia/protanopia, and green-vs-red is *the* status axis.
  (2) The graph canvas is **not keyboard-navigable** and exposes nothing to
  screen readers. (3) No visible focus ring on graph elements. *Fix:* add a
  non-color status cue (a ▲/● glyph or border style for sorry); make the
  worklist table (F-gap-3) the keyboard/AT-accessible path into the same data;
  ensure all HUD controls have focus states.

- **F6 — Zero-result search looks like a broken render. [Minor]** On no match,
  `node.dim` sets `opacity: 0.07` (cy.ts:97) on *everything* → the canvas goes
  near-black. The "0 hits" chip mitigates it, but the visual reads as a crash.
  *Fix:* on zero matches, keep nodes at ~0.25 and show an inline "no modules
  match 'x'" overlay; don't dim to near-invisible.

- **F7 — Color semantics collide across lenses. [Minor]** Amber `#f5c451` means
  "cross-library import edge" (Architecture) **and** "blueprint-covered node"
  (Blueprint). Teal/violet encode both *library* and UI accents. *Fix:* give
  cross-lib edges their own hue (or a dashed style) distinct from blueprint
  gold; document the palette so a color means one thing.

- **F8 — Identification costs a click. [Minor]** No hover tooltip on nodes; the
  only way to read a node's full id is to select it and open the detail panel.
  With labels hidden until zoomed, scanning is slow. *Fix:* hover tooltip with
  id + status; show labels for hovered node regardless of zoom.

- **F9 — No provenance/staleness affordance + no "heuristic" disclosure.
  [Minor]** `meta.generatedAt`/pins exist in data but aren't surfaced as "data
  from commit X, generated N ago — run `pnpm regen`." *Fix:* a small footer
  affordance already shows pins; add generated-at + a "heuristic status" note.

- **F10 — No deep-linking / state persistence. [Polish]** Refresh resets to
  Navigate + overview; you can't share "Architecture lens, drilled into
  `ArkLib.ProofSystem`, `Sumcheck` selected." *Fix:* encode lens/scope/selection
  in the URL (search params) — TanStack Router makes this first-class.

- **F11 — Import direction is lost in non-Architecture layouts. [Minor]** Edges
  are drawn without arrows; "who imports whom" (the key coupling question) is
  only legible in the Architecture layered view. *Fix:* optional directional
  arrows / source-tinted edges; or on selection, color in- vs out-edges
  differently in the detail-highlight.

### Heuristics that pass well
Visibility of current state (scope breadcrumb, lens legend, "computing layout"
spinner), aesthetic-and-minimalist design, recognition over recall in the lens
switcher, and graceful empty/error states (the Splash with a `pnpm regen` hint
is genuinely good). Consistency is high.

---

## 4. Prioritized recommendations

**P0 — do next**
1. **Ship Phase 2: declaration nodes + `CollectAxioms` axiom truth.** [L] The
   primary job and the product's implied promise; everything else is a map
   without it.
2. **Make status honest now.** [S] Rename the lens "Progress (heuristic)", add a
   tooltip, and treat "no `sorry`" as *unknown*, not *clean*, for modules that
   export theorems — until F1's axiom data lands. Prevents false confidence.
3. **Add a worklist drawer.** [M] A sortable/filterable table of modules (later
   theorems) by status — the "give me the 80 sorry modules" enumeration the KPI
   currently teases. Doubles as the accessible/keyboard path.

**P1 — high value, mostly cheap**
4. **Fix clustering:** fold singletons, sub-group mega-clusters to ≤~30 on
   drill. [M]
5. **Declaration-name search** (reuse `declLeaves` the extractor already
   computes). [S]
6. **Node hover tooltips** + reveal label on hover. [S]
7. **Colorblind-safe status** (glyph/border + color). [S]
8. **Tame "all modules":** faster layout + hub-only labels, or demote it. [M]

**P2 — polish / leverage**
9. URL deep-linking of lens/scope/selection. [M]
10. Distinct cross-lib edge styling vs blueprint gold; palette doc. [S]
11. Softer zero-result search state. [S]
12. Surface generated-at/provenance + a regen affordance in-app. [S]

**Opinionated top 3:** #1 (axiom truth is the whole point), #2 (until then,
don't mislead), #3 (turn the graph from a picture into a workbench). Do #2 and
#3 this week; they're small and they convert the primary user from "nice
visualization" to "I open this every morning."
