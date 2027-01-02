import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vite-plus/test'

import { injectOfflineFiles, type OfflineBuildBundle } from '../listOfflineFiles'

const temporaryDirectories: string[] = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { force: true, recursive: true })
  }
})

function createBundle(indexSource = '<html>one</html>'): OfflineBuildBundle {
  return {
    'assets/app.js': { source: 'console.log(1)', type: 'asset' },
    'assets/style.css': { source: 'body{}', type: 'asset' },
    'index.html': { source: indexSource, type: 'asset' },
    'sw.js': { code: '__FILES__\n__VERSION__', type: 'chunk' },
  }
}

function createPublicDirectory(files: Record<string, string>): URL {
  const directory = mkdtempSync(join(tmpdir(), 'markdown-studio-public-'))
  temporaryDirectories.push(directory)
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, name), content)
  }
  return pathToFileURL(`${directory}/`)
}

function readInjected(bundle: OfflineBuildBundle): { files: string[]; version: string } {
  const worker = bundle['sw.js']
  if (worker?.type !== 'chunk') throw new Error('The bundle has no worker')
  const [filesJson, versionJson] = worker.code.split('\n')
  if (filesJson === undefined || versionJson === undefined) {
    throw new Error('The worker does not contain the injected files and version')
  }
  return {
    files: JSON.parse(filesJson) as string[],
    version: JSON.parse(versionJson) as string,
  }
}

describe('injectOfflineFiles', () => {
  it('precaches the app shell, public files, and hashed assets with a content version', () => {
    const publicDirectory = createPublicDirectory({
      'favicon.ico': 'icon',
      'logo-maskable.svg': '<svg />',
      'manifest.webmanifest': '{}',
    })
    const bundle = createBundle()
    injectOfflineFiles(bundle, publicDirectory)

    const { files, version } = readInjected(bundle)
    expect(files).toEqual([
      '/',
      '/favicon.ico',
      '/manifest.webmanifest',
      '/assets/app.js',
      '/assets/style.css',
    ])
    expect(version).toMatch(/^[0-9a-f]{12}$/)
  })

  it('changes the version when fixed contents or asset names change', () => {
    const publicDirectory = createPublicDirectory({ 'favicon.ico': 'icon' })
    const first = createBundle()
    const repeated = createBundle()
    const second = createBundle('<html>two</html>')
    const third = createBundle()
    third['assets/app-v2.js'] = { source: 'console.log(2)', type: 'asset' }
    injectOfflineFiles(first, publicDirectory)
    injectOfflineFiles(repeated, publicDirectory)
    injectOfflineFiles(second, publicDirectory)
    injectOfflineFiles(third, publicDirectory)

    const versions = [first, repeated, second, third].map((bundle) => readInjected(bundle).version)
    expect(versions[1]).toBe(versions[0])
    expect(versions[2]).not.toBe(versions[0])
    expect(versions[3]).not.toBe(versions[0])
  })

  it('rejects the bundle when there is no service worker', () => {
    const bundle = createBundle()
    delete bundle['sw.js']
    expect(() => injectOfflineFiles(bundle, createPublicDirectory({}))).toThrow(
      'The build has no service worker',
    )
  })
})
