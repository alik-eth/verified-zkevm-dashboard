import { useEffect, useRef } from 'react'
import { LENSES } from '#/lib/graph'

const MOVES: Array<{ k: string; t: string }> = [
  { k: 'Lens', t: 'what you ask — recolors the graph (top-right)' },
  { k: 'Enter', t: 'double-click a cluster to drill into it' },
  { k: 'Back', t: 'press Esc (or the “clusters” pill) to go back up' },
  { k: 'Select', t: 'single-click a node → detail panel + source links' },
  { k: 'Find', t: 'press / and type a module or theorem name to jump' },
]

const KEYS: Array<{ k: string; t: string }> = [
  { k: 'dbl-click', t: 'enter a cluster (drill in)' },
  { k: 'Esc', t: 'back — clears search → selection → drill level' },
  { k: '/', t: 'focus search' },
  { k: '?', t: 'toggle this help' },
  { k: 'scroll', t: 'zoom' },
  { k: 'drag', t: 'pan' },
]

export function HelpOverlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open) closeRef.current?.focus()
  }, [open])
  if (!open) return null

  return (
    <div className="help-backdrop" onClick={onClose}>
      <div
        className="panel help-card slidein scroll"
        role="dialog"
        aria-modal="true"
        aria-label="How to navigate"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between border-b border-[var(--hairline)] px-5 py-4">
          <div>
            <div className="eyebrow">Proof Console</div>
            <div className="tk mt-1 text-[15px] text-[var(--ink)]">How to navigate</div>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="rounded-md border border-[var(--hairline)] px-2 py-1 text-[11px] text-[var(--ink-dim)] hover:text-[var(--ink)]"
          >
            ✕ Esc
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-[12.5px] leading-relaxed text-[var(--ink-dim)]">
            One graph, two independent dials:{' '}
            <span className="text-[var(--ink)]">Lens</span> = the question,{' '}
            <span className="text-[var(--ink)]">Scope</span> = the altitude. Selection,
            search and hover are overlays on top — set the two dials, then explore.
          </p>

          <Section title="Moves">
            {MOVES.map((m) => (
              <Row key={m.k} k={m.k} t={m.t} />
            ))}
          </Section>

          <Section title="Lenses">
            {LENSES.map((l) => (
              <div key={l.id} className="flex gap-3 py-1.5 text-[12px]">
                <span
                  className="mt-0.5 shrink-0"
                  style={{ color: l.accent, minWidth: 76 }}
                >
                  ◆ {l.name}
                </span>
                <span className="text-[var(--ink-dim)]">{l.blurb}</span>
              </div>
            ))}
          </Section>

          <Section title="Keys & mouse">
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {KEYS.map((row) => (
                <div key={row.k} className="flex items-center gap-2.5 text-[12px]">
                  <kbd className="kbd shrink-0">{row.k}</kbd>
                  <span className="text-[var(--ink-dim)]">{row.t}</span>
                </div>
              ))}
            </div>
          </Section>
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

function Row({ k, t }: { k: string; t: string }) {
  return (
    <div className="flex gap-3 py-1 text-[12px]">
      <span className="shrink-0 text-[var(--ink)]" style={{ minWidth: 76 }}>
        {k}
      </span>
      <span className="text-[var(--ink-dim)]">{t}</span>
    </div>
  )
}
