// Checks what a consumer actually receives, against the built `dist/` (run `npm run build` first):
//
//  1. every file the package.json `main`/`types`/`exports` map points at exists;
//  2. the tarball ships no source maps for the generated lexicon data chunks;
//  3. both entry points can be imported in plain Node, where there is no DOM (server rendering,
//     build tooling), without throwing;
//  4. the published type declarations compile for a consumer with `skipLibCheck: false`, under
//     both `bundler` and `nodenext` module resolution, resolved through the packed tarball's own
//     `exports` map rather than a path into this checkout.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const failures = []
const fail = (message) => failures.push(message)

if (!existsSync(join(root, 'dist/convey-web.js'))) {
  console.error('verify-package: dist/ is missing. Run `npm run build` first.')
  process.exit(1)
}

// 1. The export map points at files that exist.
const targets = new Set([pkg.main, pkg.module, pkg.types])
const collect = (value) => {
  if (typeof value === 'string') targets.add(value)
  else if (value && typeof value === 'object') Object.values(value).forEach(collect)
}
collect(pkg.exports)
for (const target of targets) {
  if (target && !existsSync(join(root, target))) fail(`package.json points at ${target}, which does not exist`)
}

// 2. Tarball contents.
const tmp = mkdtempSync(join(tmpdir(), 'convey-web-verify-'))
try {
  // `npm pack` runs the package's `prepare` build even with --ignore-scripts, and the build's own
  // output precedes the JSON on stdout, so take the JSON from where it starts.
  const output = execFileSync('npm', ['pack', '--json', '--pack-destination', tmp], {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024,
  })
  const packed = JSON.parse(output.slice(output.lastIndexOf('\n[\n  {') + 1))[0]
  const names = packed.files.map((f) => f.path)
  for (const name of names) {
    if (/-data-[^/]*\.js\.map$/.test(name)) fail(`tarball ships a lexicon data source map: ${name}`)
  }

  // 3. Server-side import: no DOM globals exist here.
  if (typeof globalThis.HTMLElement !== 'undefined' || typeof globalThis.document !== 'undefined') {
    fail('this check must run without DOM globals')
  }
  for (const entry of ['dist/convey-web.js', 'dist/kinetic.js']) {
    try {
      const mod = await import(pathToFileURL(join(root, entry)).href)
      if (Object.keys(mod).length === 0) fail(`${entry} imported but exports nothing`)
    } catch (error) {
      fail(`importing ${entry} in Node threw: ${error instanceof Error ? error.message : error}`)
    }
  }

  // 4. Types, through the packed tarball.
  const installed = join(tmp, 'consumer/node_modules/@hereliesaz/convey-web')
  mkdirSync(installed, { recursive: true })
  execFileSync('tar', ['-xzf', join(tmp, packed.filename), '-C', installed, '--strip-components=1'])
  symlinkSync(join(root, 'node_modules/material-shapes-ts'), join(tmp, 'consumer/node_modules/material-shapes-ts'))
  writeFileSync(join(tmp, 'consumer/package.json'), JSON.stringify({ type: 'module' }))
  writeFileSync(
    join(tmp, 'consumer/index.ts'),
    `import {
  ConveyGrammar, ConveyMotionPolicy, ConveyWeightRegistry, ConveySwitchElement, ConveyOfferElement,
  safeAnimate, animateChange, applyConveyAffordance, ConveyAffordance,
} from '@hereliesaz/convey-web'
import type { ConveyWeight, ConveyMotionLevel } from '@hereliesaz/convey-web'
import { ConveyVerbLexicon, loadConveyVerbData } from '@hereliesaz/convey-web/kinetic'
import pkg from '@hereliesaz/convey-web/package.json' with { type: 'json' }

const level: ConveyMotionLevel = ConveyMotionPolicy.current
const weight: ConveyWeight = 'primary'
const registry = new ConveyWeightRegistry()
registry.register({}, weight)
const grammar: ConveyGrammar = ConveyGrammar.Default
export const unused: unknown[] = [level, grammar, ConveySwitchElement, ConveyOfferElement, safeAnimate, animateChange,
  applyConveyAffordance, ConveyAffordance, ConveyVerbLexicon, loadConveyVerbData, pkg.name]
`,
  )
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  for (const [label, moduleResolution, module] of [
    ['bundler', 'Bundler', 'ESNext'],
    ['nodenext', 'NodeNext', 'NodeNext'],
  ]) {
    const config = join(tmp, `consumer/tsconfig.${label}.json`)
    writeFileSync(
      config,
      JSON.stringify({
        compilerOptions: {
          target: 'ES2022', module, moduleResolution, lib: ['ES2022', 'DOM', 'DOM.Iterable'], strict: true,
          skipLibCheck: false, noEmit: true, resolveJsonModule: true, types: [],
        },
        files: ['index.ts'],
      }),
    )
    try {
      execFileSync('node', [tsc, '-p', config], { cwd: join(tmp, 'consumer'), encoding: 'utf8', stdio: 'pipe' })
    } catch (error) {
      fail(`consumer compile (${label}, skipLibCheck: false) failed:\n${error.stdout ?? error.message}`)
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

if (failures.length > 0) {
  console.error(`verify-package: ${failures.length} problem(s)\n- ${failures.join('\n- ')}`)
  process.exit(1)
}
console.log('verify-package: export map, tarball contents, Node import and consumer types are all fine')
