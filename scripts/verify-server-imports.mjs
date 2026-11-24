#!/usr/bin/env node
/** Fail early if server modules are missing or Node ESM imports have no extension. */
import { readFileSync, existsSync } from 'node:fs'
import { extname, resolve, dirname } from 'node:path'

const roots = ['api/ocr.ts', 'api/process.ts', 'api/generate-config.ts',
  'api/bookkeeping.ts', 'server/source-text.ts', 'server/ocr.ts',
  'server/ai.ts', 'server/bookkeeping-auth.ts', 'server/bookkeeping-read.mjs']
let problems = 0
for (const file of roots) {
  if (!existsSync(file)) {
    console.error(`MISSING ${file} — restore original file from repository/history, do not fabricate authentication`)
    problems++
    continue
  }
  const text = readFileSync(file, 'utf8')
  const imports = text.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(['"])(\.{1,2}\/[^'"\n]+)\1/g)
  for (const [, , spec] of imports) {
    if (!/\.(js|mjs|cjs|json)$/.test(spec)) {
      console.error(`${file}: extensionless or non-runtime import ${spec}`)
      problems++
      continue
    }
    const absolute = resolve(dirname(file), spec)
    const alternatives = spec.endsWith('.js')
      ? [absolute, absolute.slice(0, -3) + '.ts', absolute.slice(0, -3) + '.tsx']
      : [absolute]
    if (!alternatives.some(existsSync)) {
      console.error(`${file}: unresolved ${spec}`)
      problems++
    }
  }
}
if (problems) {
  console.error(`FAIL: ${problems} server import/deployment issue(s). No deployment should proceed.`)
  process.exitCode = 1
} else {
  console.log('PASS: critical server modules are present; local ESM import specifiers are explicit and resolvable.')
}
