import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = fileURLToPath(new URL('../', import.meta.url))
const outputDir = join(projectRoot, '.test-build')

try {
  execFileSync(
    process.execPath,
    [join(projectRoot, 'node_modules/typescript/bin/tsc'), '-p', join(projectRoot, 'tsconfig.test.json')],
    { cwd: projectRoot, stdio: 'inherit' },
  )
  writeFileSync(join(outputDir, 'package.json'), JSON.stringify({ type: 'commonjs' }))
  execFileSync(process.execPath, ['--test', 'tests/reconcile.test.cjs', 'tests/mapper.test.cjs'], {
    cwd: projectRoot,
    stdio: 'inherit',
  })
} finally {
  rmSync(outputDir, { recursive: true, force: true })
}
