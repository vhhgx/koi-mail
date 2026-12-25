#!/usr/bin/env bash
# Compare locally built runner images for the same platform. Redirect stdout to save the measurements.
# bash scripts/verify-docker-production-deps.sh koi:runner [koi:before]
set -euo pipefail

if (( $# < 1 || $# > 2 )); then
  echo "Usage: bash $0 RUNNER_IMAGE [BEFORE_IMAGE]" >&2
  exit 2
fi

inspect_image() {
  local label=$1 image=$2 bytes
  bytes=$(docker image inspect --format '{{.Size}}' "$image")
  docker run --rm -i --network=none --entrypoint node \
    -e npm_config_offline=true -e DATABASE_URL=file:/tmp/koi-deps.db \
    "$image" --input-type=module - "$label" "$image" "$bytes" <<'NODE'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { relative, resolve } from 'node:path'

const [label, image, bytes] = process.argv.slice(2)
const readJson = path => JSON.parse(readFileSync(path, 'utf8'))
const installed = new Map()

// Count physical package locations, including nested versions that npm ls may deduplicate.
// npm metadata, .bin links and the generated .prisma client are not installed packages.
function scan(directory) {
  for (const entry of readdirSync(directory)) {
    if (entry.startsWith('.')) continue
    const path = directory + '/' + entry
    if (entry.startsWith('@')) {
      scan(path)
      continue
    }
    installed.set(path, readJson(path + '/package.json'))
    if (existsSync(path + '/node_modules')) scan(path + '/node_modules')
  }
}

scan('node_modules')
console.log(`${label} image=${image} size_bytes=${bytes} installed_packages=${installed.size}`)
if (label === 'before') process.exit(0)

const { packages } = readJson('package-lock.json')
const manifest = readJson('package.json')
for (const field of ['dependencies', 'devDependencies']) {
  assert.deepEqual(packages[''][field], manifest[field], 'Stale package-lock.json: ' + field)
}
for (const name of ['tsx', 'prisma', '@prisma/client']) {
  assert.ok(manifest.dependencies[name], 'Missing runtime dependency: ' + name)
}

const forbidden = new Set(['vite', 'vitest', 'vue-tsc', '@vitejs/plugin-vue', 'concurrently'])
for (const [path, pkg] of installed) {
  assert.ok(!forbidden.has(pkg.name), 'Development tool shipped: ' + path)
  const locked = packages[path]
  assert.ok(locked && !locked.dev, 'Unexpected or dev-only package: ' + path)
  assert.equal(pkg.name, locked.name ?? path.split('node_modules/').at(-1), path)
  assert.equal(pkg.version, locked.version, path)
}
for (const [path, pkg] of Object.entries(packages)) {
  // Optional packages (including other platforms' binaries) may legitimately be absent.
  if (!path || pkg.dev || pkg.optional || pkg.devOptional) continue
  assert.ok(installed.has(path), 'Missing production package: ' + path)
}

const listing = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { encoding: 'utf8' })
const listed = listing.trim().split('\n').map(path => relative(process.cwd(), path)).filter(Boolean)
assert.deepEqual(new Set(listed), new Set(installed.keys()), 'npm ls differs from installed production packages')

// Resolve from the bridge CLI so a different hoisted esbuild cannot mask a missing binary.
const cli = 'node_modules/tsx/dist/cli.mjs'
const esbuild = createRequire(resolve(cli)).resolve('esbuild')
const load = createRequire(esbuild)
const binary = load.resolve(`@esbuild/${process.platform}-${process.arch}/bin/esbuild`)
assert.equal(execFileSync(binary, ['--version'], { encoding: 'utf8' }).trim(), load('esbuild/package.json').version)
execFileSync(process.execPath, [cli, '-e', 'const n: number = 42; if (n !== 42) throw Error()'], { stdio: 'inherit' })

// Exercise the migration CLI and load the generated client's native query engine offline.
execFileSync('npm', ['run', 'db:migrate:deploy'], { stdio: 'inherit' })
const { PrismaClient } = await import('@prisma/client')
const db = new PrismaClient()
try {
  const rows = await db.$queryRaw`SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL`
  assert.ok(rows.length > 0, 'No completed migrations')
  console.log(`Production dependencies OK, ${rows.length} migrations applied`)
} finally {
  await db.$disconnect()
}
NODE
}

if (( $# == 2 )); then
  inspect_image before "$2"
fi
inspect_image after "$1"
