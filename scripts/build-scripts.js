import * as esbuild from 'esbuild'
import { copyFileSync, existsSync, mkdirSync, cpSync } from 'node:fs'
import { resolve } from 'node:path'

const isDev = process.argv.includes('--watch')

async function buildAll() {
  if (!existsSync('dist')) {
    mkdirSync('dist', { recursive: true })
  }

  // 1. Build Background Service Worker (ESM format supported in MV3)
  await esbuild.build({
    entryPoints: ['src/background/index.ts'],
    bundle: true,
    outfile: 'dist/background.js',
    format: 'esm',
    target: 'chrome110',
    sourcemap: isDev,
    minify: !isDev,
  })
  console.log('✓ Background service worker built.')

  // 2. Build Content Scripts (IIFE format for webpage execution)
  await esbuild.build({
    entryPoints: ['src/content/index.ts'],
    bundle: true,
    outfile: 'dist/content.js',
    format: 'iife',
    target: 'chrome110',
    sourcemap: isDev,
    minify: !isDev,
  })
  await esbuild.build({
    entryPoints: ['src/content/popup-guard.ts'],
    bundle: true,
    outfile: 'dist/popup-guard.js',
    format: 'iife',
    target: 'chrome110',
    sourcemap: isDev,
    minify: !isDev,
  })
  console.log('✓ Content scripts built.')

  // 3. Copy manifest.json
  copyFileSync('manifest.json', 'dist/manifest.json')
  console.log('✓ Manifest copied.')

  // 4. Copy icons if exists
  if (existsSync('public/icons')) {
    mkdirSync('dist/icons', { recursive: true })
    cpSync('public/icons', 'dist/icons', { recursive: true })
    console.log('✓ Icons copied.')
  }
}

buildAll().catch((err) => {
  console.error(err)
  process.exit(1)
})
