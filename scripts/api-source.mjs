import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

// Legacy source assertions cover handlers as well as middleware and helpers.
export function readApiSource() {
  const root = 'apps/api/src'
  return readdirSync(root, { recursive: true })
    .filter(file => file.endsWith('.ts') && !file.endsWith('.d.ts'))
    .sort()
    .map(file => readFileSync(join(root, file), 'utf8'))
    .join('\n')
}
