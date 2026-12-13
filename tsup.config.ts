import { defineConfig } from 'tsup'

export default defineConfig([
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
  },
  {
    // One file per locale, so apps only bundle the languages they import
    entry: ['src/lang/*.ts'],
    outDir: 'dist/lang',
    format: ['esm', 'cjs'],
    dts: true,
  },
])
