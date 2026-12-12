import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

const router = readFileSync('apps/web/src/router.ts', 'utf8')
const indexPage = readFileSync('apps/web/src/pages/index.vue', 'utf8')
for (const route of ['compose', 'settings', 'admin/account-health', 'admin/agents', 'admin/audit']) {
  assert(router.includes(`import('./pages/${route}.vue')`), `route is not lazy-loaded: ${route}`)
}
assert(indexPage.includes("import('~/components/settings/SettingsPanel.vue')") && indexPage.includes('defineAsyncComponent('), 'settings overlay must load asynchronously')
assert(!/import\s+.*from ['"].*SettingsPanel.vue/.test(indexPage), 'settings overlay must not be eagerly imported')

const assetsDir = 'apps/web/dist/assets'
const scripts = readdirSync(assetsDir).filter((file) => file.endsWith('.js'))
assert(scripts.length >= 8, `expected route chunks, found only ${scripts.length} JavaScript assets`)
const entry = scripts
  .map((file) => ({ file, size: statSync(join(assetsDir, file)).size }))
  .sort((left, right) => right.size - left.size)[0]
assert(entry && entry.size < 800 * 1024, `largest JavaScript chunk is still too large: ${entry?.file} ${entry?.size}`)

console.log(`route code splitting verification ok: ${scripts.length} chunks, largest ${entry.file} ${entry.size} bytes`)
