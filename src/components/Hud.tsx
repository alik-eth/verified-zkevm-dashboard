import type { RefObject } from 'react'
import type { GMeta } from '#/lib/graph'
import {
  C,
  LENSES,
  MAIN_AREAS,
  areaColor,
  type Lens,
  type LensId,
} from '#/lib/graph'

// --- header wordmark + KPIs ------------------------------------------------

export function HeaderBar({ meta }: { meta: GMeta }) {
  const s = meta.summary.libraries
  const totalModules = meta.counts.modules
  const totalDecls = s.VCVio.decls + s.ArkLib.decls
  const sorryModules = s.VCVio.sorryModules + s.ArkLib.sorryModules
  const blueprint = s.VCVio.blueprintModules + s.ArkLib.blueprintModules

  return (
    <header className="flex items-center gap-3 px-4 py-2.5">
      <Logo />
      <div className="leading-tight">
        <div className="tk text-[13px] text-[var(--ink)]">Proof Console</div>
        <div className="eyebrow">Verified·zkEVM — VCVio × ArkLib</div>
        {/* compact scale stats — shown only where the row has room (≥ xl) so the
            brand panel and the right-hand controls panel never collide */}
        <div className="mt-1.5 hidden items-center gap-x-2.5 xl:flex">
          <Stat value={totalModules} label="mod" tint={C.vcvio} />
          <Sep />
          <Stat value={totalDecls} label="decl" tint={C.arklib} />
          <Sep />
          <Stat value={sorryModules} label="sorry" tint={C.bad} />
          <Sep />
          <Stat value={blueprint} label="bp" tint={C.blueprint} />
        </div>
      </div>
    </header>
  )
}

function Stat({ value, label, tint }: { value: number; label: string; tint: string }) {
  return (
    <span className="flex items-baseline gap-1 text-[11px]">
      <span className="tabular font-[var(--display)] font-semibold" style={{ color: tint }}>
        {value.toLocaleString()}
      </span>
      <span className="text-[var(--ink-faint)]">{label}</span>
    </span>
  )
}

function Sep() {
  return <span className="text-[var(--ink-faint)] opacity-40">·</span>
}

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden>
      <circle cx="16" cy="16" r="14.5" stroke={C.vcvio} strokeOpacity="0.35" />
      <circle cx="16" cy="16" r="3.4" fill={C.vcvio} />
      <circle cx="16" cy="4.6" r="2.1" fill={C.arklib} />
      <circle cx="26" cy="21.5" r="2.1" fill={C.blueprint} />
      <circle cx="6" cy="21.5" r="2.1" fill={C.ok} />
      <path d="M16 16 16 4.6M16 16 26 21.5M16 16 6 21.5" stroke={C.vcvio} strokeOpacity="0.5" />
    </svg>
  )
}

// --- lens switcher ---------------------------------------------------------

export function LensSwitcher({
  lens,
  onChange,
}: {
  lens: Lens
  onChange: (id: LensId) => void
}) {
  return (
    <div className="seg" style={{ ['--lens' as string]: lens.accent }}>
      {LENSES.map((l) => (
        <button
          key={l.id}
          data-active={l.id === lens.id}
          style={l.id === lens.id ? { ['--lens' as string]: l.accent } : undefined}
          onClick={() => onChange(l.id)}
          title={l.blurb}
        >
          {l.name}
        </button>
      ))}
    </div>
  )
}

// --- search ----------------------------------------------------------------

export function SearchBox({
  value,
  onChange,
  count,
  inputRef,
}: {
  value: string
  onChange: (v: string) => void
  count: number | null
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  return (
    <div className="search panel flex items-center gap-2 px-3 py-2">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="11" cy="11" r="7" stroke={C.dim} strokeWidth="2" />
        <path d="M21 21l-4.3-4.3" stroke={C.dim} strokeWidth="2" strokeLinecap="round" />
      </svg>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="search modules / decls…"
        spellCheck={false}
        aria-label="Search modules and declarations"
      />
      {value ? (
        <span className="eyebrow tabular shrink-0" style={{ color: C.dim }}>
          {count ?? 0} hit{count === 1 ? '' : 's'}
        </span>
      ) : (
        <kbd
          className="shrink-0 rounded border border-[var(--hairline)] px-1.5 py-0.5 text-[10px] text-[var(--ink-faint)]"
          aria-hidden
        >
          /
        </kbd>
      )}
    </div>
  )
}

// --- legend ----------------------------------------------------------------

const LEGENDS: Record<LensId, Array<{ c: string; t: string }>> = {
  progress: [
    { c: C.ok, t: 'clean (proven closure)' },
    { c: C.blueprint, t: 'depends on a sorry' },
    { c: C.bad, t: 'has sorry / admit' },
  ],
  navigate: MAIN_AREAS.map((a) => ({ c: areaColor(a), t: a })),
  architecture: [
    { c: C.vcvio, t: 'VCVio' },
    { c: C.arklib, t: 'ArkLib' },
    { c: C.blueprint, t: 'cross-lib import' },
  ],
  blueprint: [
    { c: C.blueprint, t: 'blueprint-covered' },
    { c: C.faint, t: 'not referenced' },
  ],
}

export function Legend({ lens }: { lens: Lens }) {
  return (
    <div className="panel slidein flex flex-col gap-2 px-4 py-3">
      <div className="eyebrow">{lens.name} lens</div>
      <p className="max-w-[210px] text-[11px] leading-snug text-[var(--ink-dim)]">
        {lens.blurb}
      </p>
      <div className="mt-1 flex flex-col gap-1.5">
        {LEGENDS[lens.id].map((row) => (
          <div key={row.t} className="flex items-center gap-2 text-[11px] text-[var(--ink-dim)]">
            <span className="dot" style={{ color: row.c, background: row.c }} />
            {row.t}
          </div>
        ))}
      </div>
      {lens.id === 'progress' && (
        <p className="mt-1 max-w-[210px] text-[10px] leading-snug text-[var(--ink-faint)]">
          Sorry nodes also render as a ◆ diamond — a colorblind-safe cue
          alongside the colour.
        </p>
      )}
      {lens.id === 'architecture' && (
        <p className="mt-1 max-w-[210px] text-[10px] leading-snug text-[var(--ink-faint)]">
          Cross-lib imports are dashed; the arrow points to the dependency.
        </p>
      )}
      {lens.id === 'navigate' && (
        <p className="mt-1 max-w-[210px] text-[10px] leading-snug text-[var(--ink-faint)]">
          …and every other top-level namespace gets its own hue.
        </p>
      )}
    </div>
  )
}
