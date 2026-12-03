import { defineConfig, type Plugin } from 'vite'
import dts from 'vite-plugin-dts'
import { resolve } from 'node:path'

// The lexicon data chunks are ~12MB of generated tables; their source maps map generated code to
// itself and would add 14MB to the tarball for nothing. The main and kinetic entry points keep
// theirs. Dropping the map also drops the `sourceMappingURL` comment that would point at it.
function omitDataChunkSourcemaps(): Plugin {
  return {
    name: 'convey-omit-data-chunk-sourcemaps',
    apply: 'build',
    generateBundle(_options, bundle) {
      for (const [fileName, item] of Object.entries(bundle)) {
        if (item.type !== 'chunk' || !/(^|\/)(noun|verb)-data-[^/]*\.js$/.test(fileName)) continue
        item.code = item.code.replace(/\n?\/\/# sourceMappingURL=.*$/m, '')
        item.map = null
        delete bundle[`${fileName}.map`]
      }
    },
  }
}

export default defineConfig({
  plugins: [dts(), omitDataChunkSourcemaps()],
  build: {
    lib: {
      // Two entry points, not one: the kinetic-typography subsystem carries ~11.5MB of
      // WordNet-derived data assets (see src/kinetic/data/README.md) that the rest of this
      // package's consumers should never pay for unless they actually import it. Vite's
      // library mode code-splits automatically across multiple entries in ES format, so
      // shared modules (tokens, grammar, life, etc.) still ship once, not duplicated.
      entry: {
        'convey-web': resolve(__dirname, 'src/index.ts'),
        kinetic: resolve(__dirname, 'src/kinetic/index.ts'),
      },
      name: 'ConveyWeb',
      formats: ['es'],
    },
    sourcemap: true,
  },
})
