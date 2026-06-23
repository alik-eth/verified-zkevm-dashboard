import { useEffect, useRef } from 'react'
import { C } from '#/lib/graph'

// Newcomer-facing colour key — mirrors the Progress lens / tally in plain words.
const STATUS = [
  {
    c: C.ok,
    label: 'proven',
    t: 'checked by Lean all the way down — no gaps anywhere it depends on',
  },
  {
    c: C.blueprint,
    label: 'blocked',
    t: 'no gap of its own, but it rests on something still unproven',
  },
  {
    c: C.bad,
    label: 'has a gap',
    t: 'contains an unproven step — a Lean ‘sorry’ placeholder',
  },
]

/**
 * First-contact explainer: what this dashboard is and why it matters, for a
 * visitor with no context. Distinct from the `?` overlay, which is mechanics.
 * Auto-shown once (the host tracks "seen" in localStorage) and reopenable.
 */
export function IntroOverlay({
  open,
  onClose,
  proofPercent,
}: {
  open: boolean
  onClose: () => void
  proofPercent: number
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open) ref.current?.focus()
  }, [open])
  if (!open) return null

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="panel help-card slidein scroll"
        role="dialog"
        aria-modal="true"
        aria-label="What this dashboard is"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[var(--hairline)] px-5 py-4">
          <div>
            <div className="eyebrow">Proof Console · Verified·zkEVM</div>
            <div className="tk mt-1 text-[15px] text-[var(--ink)]">
              What you’re looking at
            </div>
          </div>
          <button
            ref={ref}
            onClick={onClose}
            className="rounded-md border border-[var(--hairline)] px-2 py-1 text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            ✕
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-[12.5px] leading-relaxed text-[var(--ink-dim)]">
            <span className="text-[var(--vcvio)]">VCVio</span> and{' '}
            <span className="text-[var(--arklib)]">ArkLib</span> are two{' '}
            <span className="text-[var(--ink)]">Lean 4</span> libraries for formally
            verified cryptography and zero-knowledge proofs. A result only counts as
            done when Lean’s kernel checks it with no gaps. This is a live map of how
            close the two libraries are to that.
          </p>

          <div className="mt-4 flex items-baseline gap-2">
            <span className="kpi-num tabular" style={{ color: C.ok }}>
              {proofPercent}%
            </span>
            <span className="text-[12px] leading-snug text-[var(--ink-dim)]">
              of the formal content is fully proven — kernel-checked, nothing left
              unfinished in its dependencies.
            </span>
          </div>

          <Section title="What the colours mean">
            {STATUS.map((s) => (
              <div key={s.label} className="flex items-center gap-3 py-1.5 text-[12px]">
                <span className="dot shrink-0" style={{ color: s.c, background: s.c }} />
                <span className="shrink-0 text-[var(--ink)]" style={{ minWidth: 78 }}>
                  {s.label}
                </span>
                <span className="text-[var(--ink-dim)]">{s.t}</span>
              </div>
            ))}
          </Section>

          <Section title="Explore">
            <p className="text-[12px] leading-relaxed text-[var(--ink-dim)]">
              Each node is a module; bigger means more declarations. Double-click a
              cluster to drill in, switch{' '}
              <span className="text-[var(--ink)]">lenses</span> (top-right) to recolour
              the same graph, open the{' '}
              <span className="text-[var(--ink)]">verified %</span> panel for the full
              tally, and <span className="text-[var(--ink)]">share</span> any view by its
              URL. Press <kbd className="kbd">?</kbd> for every control.
            </p>
          </Section>

          <button
            onClick={onClose}
            className="mt-5 w-full rounded-lg py-2.5 text-center text-[12px] uppercase tracking-[0.14em] text-[var(--bg)] transition"
            style={{ background: C.ok, boxShadow: `0 0 20px -4px ${C.ok}` }}
          >
            Explore →
          </button>
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="eyebrow mb-1.5">{title}</div>
      {children}
    </div>
  )
}
