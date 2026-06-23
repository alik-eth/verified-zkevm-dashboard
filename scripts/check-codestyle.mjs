#!/usr/bin/env node
// Tight-codestyle gate. Bans the type-system escape hatches:
//   - loose casts: `as any`, `as unknown`, `as never`
//   - `any` types: `: any`, `any[]`, `any` inside generics
//   - suppression directives: the ts-ignore / ts-nocheck / ts-expect-error
//     family (with an @ prefix) and lint-disabling comments
//
// Casts/`any` are matched only against a "code skeleton" (comments and string
// literals blanked out) so prose like "don't use `as any`" never trips it.
// Suppression directives are matched against raw text (they live in comments).
//
// Usage:
//   node scripts/check-codestyle.mjs [files...]   # scan given files
//   node scripts/check-codestyle.mjs              # scan src/ + extractor/

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const SRC_EXT = /\.(ts|tsx|mjs|cjs|js|jsx)$/
const SKIP = /(^|\/)(node_modules|vendor|\.lake|\.output|dist|\.git)\//
const GENERATED = /\.gen\.(ts|tsx|js)$/

/** Rules checked against the comment/string-stripped skeleton. */
const CODE_RULES = [
  { re: /\bas\s+any\b/, msg: 'loose cast `as any`' },
  { re: /\bas\s+unknown\b/, msg: 'loose cast `as unknown`' },
  { re: /\bas\s+never\b/, msg: 'loose cast `as never`' },
  { re: /:\s*any\b/, msg: '`any` type annotation' },
  { re: /\bany\[\]/, msg: '`any[]` type' },
  { re: /<[^<>]*\bany\b[^<>]*>/, msg: '`any` in generic type arguments' },
]

/**
 * Rules checked against raw text (these directives live in comments).
 * Patterns are built from fragments so this file does not contain the very
 * tokens it bans — letting the checker cleanly dogfood itself.
 */
const AT_TS = '@' + 'ts-'
const RAW_RULES = [
  {
    re: new RegExp(AT_TS + '(ignore|nocheck|expect-error)\\b'),
    msg: 'TypeScript suppression directive',
  },
  { re: new RegExp('eslint' + '-disable'), msg: 'lint-suppression directive' },
]

/** Replace comments and string/template literals with spaces (newlines kept). */
function skeleton(src) {
  let out = ''
  let i = 0
  const n = src.length
  const blank = (s) => s.replace(/[^\n]/g, ' ')
  while (i < n) {
    const c = src[i]
    const c2 = src[i + 1]
    if (c === '/' && c2 === '/') {
      let j = i
      while (j < n && src[j] !== '\n') j++
      out += blank(src.slice(i, j))
      i = j
    } else if (c === '/' && c2 === '*') {
      let j = i + 2
      while (j < n && !(src[j] === '*' && src[j + 1] === '/')) j++
      j = Math.min(n, j + 2)
      out += blank(src.slice(i, j))
      i = j
    } else if (c === "'" || c === '"' || c === '`') {
      const quote = c
      let j = i + 1
      while (j < n) {
        if (src[j] === '\\') {
          j += 2
          continue
        }
        if (src[j] === quote) {
          j++
          break
        }
        j++
      }
      out += c + blank(src.slice(i + 1, j - 1)) + (src[j - 1] ?? '')
      i = j
    } else {
      out += c
      i++
    }
  }
  return out
}

function scanFile(file) {
  const raw = readFileSync(file, 'utf8')
  const code = skeleton(raw)
  const rawLines = raw.split('\n')
  const codeLines = code.split('\n')
  const hits = []
  for (let l = 0; l < rawLines.length; l++) {
    for (const rule of CODE_RULES) {
      if (rule.re.test(codeLines[l])) hits.push({ line: l + 1, rule, text: rawLines[l].trim() })
    }
    for (const rule of RAW_RULES) {
      if (rule.re.test(rawLines[l])) hits.push({ line: l + 1, rule, text: rawLines[l].trim() })
    }
  }
  return hits
}

function walk(dir, acc = []) {
  for (const e of readdirSync(dir)) {
    const full = join(dir, e)
    if (SKIP.test(full + '/')) continue
    const st = statSync(full)
    if (st.isDirectory()) walk(full, acc)
    else if (SRC_EXT.test(full) && !GENERATED.test(full)) acc.push(full)
  }
  return acc
}

function targets() {
  const args = process.argv.slice(2)
  const picked = args.length
    ? args.filter((f) => SRC_EXT.test(f) && !SKIP.test('/' + f) && !GENERATED.test(f))
    : ['src', 'extractor'].flatMap((d) => {
        try {
          return walk(d)
        } catch {
          return []
        }
      })
  return picked
}

function main() {
  const files = targets()
  let total = 0
  for (const file of files) {
    let hits
    try {
      hits = scanFile(file)
    } catch {
      continue
    }
    for (const h of hits) {
      total++
      console.error(`✗ ${file}:${h.line}  ${h.rule.msg}\n    ${h.text}`)
    }
  }
  if (total) {
    console.error(
      `\n${total} codestyle violation${total === 1 ? '' : 's'}. ` +
        'Use precise types instead of escape hatches; do not suppress.',
    )
    process.exit(1)
  }
  console.error(`✓ codestyle clean (${files.length} files)`)
}

main()
