import { C, libColor, type Library } from '#/lib/graph'
import type {
  FoundationCrack,
  ImpactItem,
  SubsystemLoad,
  Tally,
  VerificationReport,
} from '#/lib/verification'

const CLEAN = C.ok
const TAINT = C.blueprint
const SORRY = C.bad

export function VerificationPanel({
  report,
  open,
  onSelect,
  onClose,
}: {
  report: VerificationReport
  open: boolean
  onSelect: (moduleId: string) => void
  onClose: () => void
}) {
  if (!open) return null
  const o = report.overall
  const f = report.foundation
  const fc = report.forecast
  const pct = Math.round(o.progress * 100)
  const projPct = Math.round(fc.projectedProgress * 100)

  return (
    <aside className="panel slidein pointer-events-auto flex min-h-0 w-[340px] flex-col overflow-hidden">
      <header className="flex items-start justify-between border-b border-[var(--hairline)] px-4 py-3">
        <div>
          <div className="eyebrow">Verification tally</div>
          <div className="tk mt-1 text-[13px] text-[var(--ink)]">
            How far to verified?
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-[var(--ink-faint)] hover:text-[var(--ink)]"
          aria-label="close"
        >
          ✕
        </button>
      </header>

      <div className="scroll flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4">
        {/* headline progress */}
        <div>
          <div className="flex items-baseline gap-2">
            <span className="kpi-num tabular" style={{ color: CLEAN }}>
              {pct}%
            </span>
            <span className="text-[11.5px] leading-tight text-[var(--ink-dim)]">
              of the stack is fully proven
              <br />
              (no sorry anywhere in its imports)
            </span>
          </div>
          <StackBar tally={o} />
          <div className="mt-2 text-[11.5px] text-[var(--ink)]">
            {o.tainted + o.withSorry} modules to go
            <span className="text-[var(--ink-faint)]">
              {' '}
              · {o.withSorry} with sorry, {o.tainted} blocked by them
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--ink-dim)]">
            <Swatch c={CLEAN} t={`${o.clean} clean`} />
            <Swatch c={TAINT} t={`${o.tainted} dep. on sorry`} />
            <Swatch c={SORRY} t={`${o.withSorry} has sorry`} />
          </div>
          {fc.ready > 0 && (
            <div className="mt-3 rounded-lg border border-[var(--hairline)] bg-[rgba(70,224,161,0.05)] px-2.5 py-2">
              <div className="eyebrow" style={{ color: CLEAN }}>
                ▸ next round
              </div>
              <div className="mt-1 text-[11px] leading-snug text-[var(--ink-dim)]">
                closing the <span style={{ color: CLEAN }}>{fc.ready} ready</span> sorries
                lifts the bar to{' '}
                <span className="tabular" style={{ color: CLEAN }}>
                  {projPct}%
                </span>{' '}
                <span className="text-[var(--ink-faint)]">
                  (+{fc.newlyClean} modules)
                </span>
                {fc.nextReady > 0 && (
                  <>
                    {' '}
                    — then {fc.nextReady} more become closeable.
                  </>
                )}
              </div>
            </div>
          )}
          <p className="mt-2.5 text-[10px] leading-snug text-[var(--ink-faint)]">
            Counts every module in both repos. The formal content alone —
            excluding {report.scope.infraModules} test / widget / FFI / interop /
            build modules —{' '}
            <span style={{ color: CLEAN }}>
              {Math.round(report.scope.proofProgress * 100)}% clean
            </span>{' '}
            ({report.scope.proofClean}/{report.scope.proofTotal}).
          </p>
        </div>

        <Section title="By library">
          <LibRow name="VCVio" tally={report.byLib.VCVio} />
          <LibRow name="ArkLib" tally={report.byLib.ArkLib} />
        </Section>

        <Section title="Where the work is">
          <p className="mb-2 text-[10px] leading-snug text-[var(--ink-faint)]">
            Sorry-bearing subsystems, heaviest first. Tap to jump to the worst
            module.
          </p>
          <div className="flex flex-col gap-2">
            {report.subsystems.map((s) => (
              <SubsystemRow key={s.id} sub={s} onSelect={onSelect} />
            ))}
          </div>
        </Section>

        {report.trustSurface.modules.length > 0 && (
          <Section title="Trust surface · beyond sorry">
            <p className="mb-2 text-[10px] leading-snug text-[var(--ink-faint)]">
              Sorry-free ≠ kernel-verified. These proof modules also trust native
              or compiled code — <span style={{ color: SORRY }}>nd</span> native_decide
              (bypasses the kernel), <span style={{ color: TAINT }}>ext</span> @[extern]
              (runs native C), <span style={{ color: TAINT }}>impl</span>{' '}
              @[implemented_by] (swapped impl). Tap to inspect.
            </p>
            <div className="flex flex-col">
              {report.trustSurface.modules.map((m) => (
                <TrustRow key={m.id} mod={m} onSelect={onSelect} />
              ))}
            </div>
          </Section>
        )}

        <Section title="Foundation · ArkLib on VCVio">
          <Bar value={f.baseClean / Math.max(1, f.baseTotal)} color={CLEAN} />
          <div className="mt-1.5 text-[11px] text-[var(--ink-dim)]">
            ArkLib rests on {f.baseTotal} VCVio modules ·{' '}
            <span style={{ color: CLEAN }}>{f.baseClean} proven down to the root</span>
          </div>
          {f.cracks.length > 0 ? (
            <>
              <p className="mb-1.5 mt-2.5 text-[10px] leading-snug text-[var(--ink-faint)]">
                <span style={{ color: SORRY }}>{f.cracks.length} cracks</span> — VCVio
                primitives ArkLib trusts that still carry a sorry. Direction is clean;
                the foundation isn’t yet. Tap to inspect.
              </p>
              <div className="flex flex-col gap-1">
                {f.cracks.map((c) => (
                  <CrackRow key={c.id} crack={c} onSelect={onSelect} />
                ))}
              </div>
              <div className="mt-2 text-[11px] text-[var(--ink)]">
                {f.arkOnSorry} / {f.arkTotal} ArkLib modules
                <span className="text-[var(--ink-faint)]">
                  {' '}
                  inherit an unproven VCVio dependency
                </span>
              </div>
            </>
          ) : (
            <p className="mt-2 text-[11px]" style={{ color: CLEAN }}>
              Every VCVio module ArkLib rests on is fully proven.
            </p>
          )}
          {f.bridge.umbrellaModules.length > 0 && (
            <div className="mt-3 border-t border-[var(--hairline)] pt-2.5">
              <div className="eyebrow mb-1" style={{ color: TAINT }}>
                bridge hygiene
              </div>
              <p className="mb-1.5 text-[10px] leading-snug text-[var(--ink-faint)]">
                {f.bridge.umbrellaModules.length} of {f.bridge.edges} ArkLib→VCVio
                imports pull in the whole library (<code>import VCVio</code>),
                inheriting every crypto sorry. Tightening to the modules actually
                used would shed taint they may not need. Tap to inspect.
              </p>
              <div className="flex flex-col">
                {f.bridge.umbrellaModules.map((id) => (
                  <UmbrellaRow key={id} id={id} onSelect={onSelect} />
                ))}
              </div>
            </div>
          )}
        </Section>

        <Section title="Blueprint coverage">
          <Bar value={report.blueprint.covered / report.blueprint.total} color={TAINT} />
          <div className="mt-1.5 text-[11px] text-[var(--ink-dim)]">
            {report.blueprint.covered} / {report.blueprint.total} modules mapped to the
            blueprint
          </div>
        </Section>

        <Section title="Documentation">
          <Bar value={report.docs.documented / report.docs.total} color={CLEAN} />
          <div className="mt-1.5 text-[11px] text-[var(--ink-dim)]">
            {report.docs.documented} / {report.docs.total} modules have a docstring
            {report.docs.total - report.docs.documented > 0 && (
              <span style={{ color: SORRY }}>
                {' '}
                · {report.docs.total - report.docs.documented} missing
              </span>
            )}
          </div>
        </Section>

        <Section title="Fix these first">
          <div className="mb-1.5 text-[11px] text-[var(--ink)]">
            <span style={{ color: CLEAN }}>{report.readiness.ready} ready</span> to close
            now
            <span className="text-[var(--ink-faint)]">
              {' '}
              · {report.readiness.blocked} blocked behind upstream sorries
            </span>
          </div>
          <p className="mb-1.5 text-[10px] leading-snug text-[var(--ink-faint)]">
            <span style={{ color: CLEAN }}>ready</span> = nothing unproven upstream ·{' '}
            <span style={{ color: CLEAN }}>frees</span> = modules that go clean if you fix
            just this.
          </p>
          <div className="flex flex-col gap-1">
            {report.impact.map((i) => (
              <ImpactRow key={i.id} item={i} onSelect={onSelect} />
            ))}
          </div>
        </Section>

        <p className="text-[10px] leading-snug text-[var(--ink-faint)]">
          Heuristic (Phase 1): textual sorry, closures within the VCVio/ArkLib stack
          (Mathlib assumed sound). Phase 2 makes this exact via CollectAxioms.
        </p>
      </div>
    </aside>
  )
}

function StackBar({ tally }: { tally: Tally }) {
  const total = Math.max(1, tally.total)
  const seg = (n: number, c: string) =>
    n > 0 ? <span style={{ width: `${(n / total) * 100}%`, background: c }} /> : null
  return (
    <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[rgba(125,148,188,0.12)]">
      {seg(tally.clean, CLEAN)}
      {seg(tally.tainted, TAINT)}
      {seg(tally.withSorry, SORRY)}
    </div>
  )
}

function SubsystemRow({
  sub,
  onSelect,
}: {
  sub: SubsystemLoad
  onSelect: (moduleId: string) => void
}) {
  const pct = sub.total ? Math.round((sub.clean / sub.total) * 100) : 0
  return (
    <button
      onClick={() => sub.worst && onSelect(sub.worst)}
      title={sub.worst ? `jump to ${sub.worst}` : sub.id}
      className="w-full rounded-md px-1 py-0.5 text-left transition hover:bg-[rgba(125,148,188,0.08)]"
    >
      <div className="flex items-baseline justify-between gap-2 text-[11.5px]">
        <span className="min-w-0 truncate text-[var(--ink-dim)]">{sub.id}</span>
        <span className="shrink-0 tabular text-[10px] text-[var(--ink-faint)]">
          <span style={{ color: SORRY }}>{sub.sorryCount} sorry</span> · {pct}% clean
        </span>
      </div>
      <StackBar
        tally={{
          total: sub.total,
          clean: sub.clean,
          tainted: sub.tainted,
          withSorry: sub.withSorry,
        }}
      />
    </button>
  )
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[rgba(125,148,188,0.12)]">
      <span style={{ width: `${Math.round(value * 100)}%`, background: color }} />
    </div>
  )
}

function LibRow({ name, tally }: { name: Library; tally: Tally }) {
  const pct = tally.total ? Math.round((tally.clean / tally.total) * 100) : 0
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between text-[12px]">
        <span className="flex items-center gap-2">
          <span className="dot" style={{ color: libColor(name), background: libColor(name) }} />
          {name}
        </span>
        <span className="tabular text-[var(--ink-dim)]">{pct}% clean</span>
      </div>
      <StackBar tally={tally} />
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="eyebrow mb-2">{title}</div>
      {children}
    </div>
  )
}

function Swatch({ c, t }: { c: string; t: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="dot" style={{ color: c, background: c }} />
      {t}
    </span>
  )
}

function CrackRow({
  crack,
  onSelect,
}: {
  crack: FoundationCrack
  onSelect: (moduleId: string) => void
}) {
  const leaf = crack.id.split('.').slice(-2).join('.')
  return (
    <button
      onClick={() => onSelect(crack.id)}
      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-[rgba(125,148,188,0.08)]"
      title={crack.id}
    >
      <span
        className="tabular shrink-0 rounded px-1.5 py-0.5 text-[10px]"
        style={{
          background: 'rgba(255,93,108,0.16)',
          color: SORRY,
          minWidth: 34,
          textAlign: 'center',
        }}
        title={`${crack.sorryCount} sorry/admit`}
      >
        {crack.sorryCount}◆
      </span>
      <span className="min-w-0 truncate text-[11px] text-[var(--ink-dim)]">{leaf}</span>
      <span
        className="ml-auto shrink-0 tabular text-[10px] text-[var(--ink-faint)]"
        title={`${crack.arkDependents} ArkLib modules depend on this`}
      >
        {crack.arkDependents} ark
      </span>
    </button>
  )
}

function UmbrellaRow({ id, onSelect }: { id: string; onSelect: (moduleId: string) => void }) {
  const leaf = id.split('.').slice(-2).join('.')
  return (
    <button
      onClick={() => onSelect(id)}
      title={`${id} — imports the whole VCVio`}
      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-[rgba(125,148,188,0.08)]"
    >
      <span
        className="shrink-0 rounded px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em]"
        style={{ background: 'rgba(245,196,81,0.16)', color: TAINT }}
      >
        import VCVio
      </span>
      <span className="min-w-0 truncate text-[11px] text-[var(--ink-dim)]">{leaf}</span>
    </button>
  )
}

function TcbChip({ c, label, title }: { c: string; label: string; title: string }) {
  return (
    <span
      className="tabular shrink-0 rounded px-1 py-0.5 text-[9px]"
      title={title}
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}
    >
      {label}
    </span>
  )
}

function TrustRow({
  mod,
  onSelect,
}: {
  mod: { id: string; nativeDecide: number; extern: number; implementedBy: number }
  onSelect: (moduleId: string) => void
}) {
  // last three segments — the scheme prefix (MLDSA/MLKEM/Falcon) disambiguates
  // the otherwise-identical Concrete.FFI / Concrete.NTT leaves
  const leaf = mod.id.split('.').slice(-3).join('.')
  return (
    <button
      onClick={() => onSelect(mod.id)}
      title={mod.id}
      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-[rgba(125,148,188,0.08)]"
    >
      <span className="min-w-0 flex-1 truncate text-[11px] text-[var(--ink-dim)]">{leaf}</span>
      {mod.nativeDecide > 0 && (
        <TcbChip c={SORRY} label={`nd ${mod.nativeDecide}`} title="native_decide — bypasses the kernel" />
      )}
      {mod.extern > 0 && (
        <TcbChip c={TAINT} label={`ext ${mod.extern}`} title="@[extern] — runs native code" />
      )}
      {mod.implementedBy > 0 && (
        <TcbChip
          c={TAINT}
          label={`impl ${mod.implementedBy}`}
          title="@[implemented_by] — swapped implementation"
        />
      )}
    </button>
  )
}

function ImpactRow({
  item,
  onSelect,
}: {
  item: ImpactItem
  onSelect: (moduleId: string) => void
}) {
  const leaf = item.id.split('.').slice(-2).join('.')
  return (
    <button
      onClick={() => onSelect(item.id)}
      className="flex items-center gap-2 rounded-md px-1.5 py-1 text-left transition hover:bg-[rgba(125,148,188,0.08)]"
      title={`${item.id} · blast ${item.dependents}`}
    >
      <span
        className="tabular shrink-0 rounded px-1.5 py-0.5 text-[10px]"
        style={{
          background: 'rgba(70,224,161,0.16)',
          color: CLEAN,
          minWidth: 38,
          textAlign: 'center',
        }}
        title={`fixing this frees ${item.unlocks} module(s)`}
      >
        +{item.unlocks}
      </span>
      <span className="min-w-0 truncate text-[11px] text-[var(--ink-dim)]">{leaf}</span>
      {item.ready ? (
        <span
          className="ml-auto shrink-0 text-[10px] uppercase tracking-[0.08em]"
          style={{ color: CLEAN }}
          title="nothing unproven upstream — closeable now"
        >
          ready
        </span>
      ) : (
        <span
          className="ml-auto shrink-0 tabular text-[10px] text-[var(--ink-faint)]"
          title={`blocked behind ${item.blockedBy} upstream sorry-module(s)`}
        >
          blk·{item.blockedBy}
        </span>
      )}
    </button>
  )
}
