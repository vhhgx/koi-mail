import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'

const prismaDir = join(process.cwd(), 'prisma')
const devDbPath = join(prismaDir, 'dev.db')

mkdirSync(prismaDir, { recursive: true })
if (!existsSync(devDbPath)) {
  writeFileSync(devDbPath, '')
}

const isWin = process.platform === 'win32'
const npmCmd = isWin ? 'npm.cmd' : 'npm'
const npxCmd = isWin ? 'npx.cmd' : 'npx'

const migrate = spawnSync(npmCmd, ['run', 'db:migrate:deploy'], {
  stdio: 'inherit',
  shell: isWin,
})

if (migrate.status !== 0) {
  process.exit(migrate.status ?? 1)
}

const child = spawn(npxCmd, ['tsx', 'watch', 'apps/api/src/index.ts'], {
  stdio: 'inherit',
  shell: isWin,
  env: {
    ...process.env,
    PORT: process.env.PORT || '4000',
  },
})

child.on('exit', (code) => {
  process.exit(code ?? 0)
})
