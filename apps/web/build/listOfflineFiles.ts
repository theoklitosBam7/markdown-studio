import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Plugin } from 'vite-plus'

export type OfflineBuildBundle = Record<string, OfflineBuildEntry | undefined>

type OfflineBuildEntry =
  | { code: string; type: 'chunk' }
  | { source: string | Uint8Array; type: 'asset' }

const defaultPublicDirectory = new URL('../public/', import.meta.url)
// Icon generator source; the app never requests it.
const generatorSources = new Set(['logo-maskable.svg'])

export function injectOfflineFiles(bundle: OfflineBuildBundle, publicDirectory: URL): void {
  const worker = bundle['sw.js']
  if (worker?.type !== 'chunk') throw new Error('The build has no service worker')

  const index = bundle['index.html']
  const publicPath = fileURLToPath(publicDirectory)
  const publicFiles = readdirSync(publicPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && !generatorSources.has(entry.name))
    .map((entry) => entry.name)
    .sort()
  const fixedFiles: [string, Buffer | string | Uint8Array | undefined][] = [
    ['/', index?.type === 'asset' ? index.source : undefined],
    ...publicFiles.map((name): [string, Buffer] => [
      `/${name}`,
      readFileSync(join(publicPath, name)),
    ]),
  ]
  // The names of the assets change with their content, but the names of these files do not.
  const assets = Object.keys(bundle).filter((name) => name.startsWith('assets/'))
  const files = [...fixedFiles.map(([path]) => path), ...assets.map((name) => `/${name}`).sort()]
  const version = createHash('sha256').update(files.join('\n'))
  for (const [path, content] of fixedFiles) {
    if (content === undefined) throw new Error(`The build has no file for ${path}`)
    version.update(content)
  }
  worker.code = worker.code
    .replace('__FILES__', JSON.stringify(files))
    .replace('__VERSION__', JSON.stringify(version.digest('hex').slice(0, 12)))
}

/** Tells the service worker which files the app needs without a connection. */
export function listOfflineFiles(): Plugin {
  return {
    apply: 'build',
    generateBundle: {
      handler(_, bundle) {
        injectOfflineFiles(bundle, defaultPublicDirectory)
      },
      order: 'post',
    },
    name: 'list-offline-files',
  }
}
