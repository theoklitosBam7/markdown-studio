#!/usr/bin/env node

import { execFile as execFileCallback } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const rootDir = fileURLToPath(new URL('..', import.meta.url))
const execFile = promisify(execFileCallback)
export const allowedReleaseNoteScopes = [
  'editor',
  'preview',
  'diagrams',
  'export',
  'file-operations',
  'command-palette',
  'workspace-drafts',
  'ui',
  'performance',
  'accessibility',
  'desktop',
  'web',
  'cli',
  'release',
  'testing',
  'docs',
  'general',
  'other',
]

const scopeSortOrder = new Map(allowedReleaseNoteScopes.map((scope, index) => [scope, index]))

const artifactExcludedScopes = {
  desktop: ['cli', 'other', 'web'],
  npm: ['desktop', 'other'],
}

const releaseNoteScopeAliases = new Map([
  ['a11y', 'accessibility'],
  ['app', 'editor'],
  ['ci', 'release'],
  ['documentation', 'docs'],
  ['electron', 'desktop'],
  ['markdown-editor', 'editor'],
  ['markdown', 'preview'],
  ['test', 'testing'],
  ['tests', 'testing'],
  ['useDocumentActions', 'file-operations'],
  ['workflows', 'release'],
])

const scopeTitleOverrides = { cli: 'CLI', ui: 'UI' }

export function extractChangelogSection(source, version) {
  const heading = `## ${version}`
  const startIndex = source.indexOf(heading)

  if (startIndex === -1) {
    throw new Error(`Could not find changelog section for version ${version}.`)
  }

  const contentStartIndex = startIndex + heading.length
  const nextHeadingIndex = source.indexOf('\n## ', contentStartIndex)
  const rawSection =
    nextHeadingIndex === -1
      ? source.slice(contentStartIndex)
      : source.slice(contentStartIndex, nextHeadingIndex)

  const section = rawSection.trim()

  if (!section) {
    throw new Error(`Changelog section for version ${version} is empty.`)
  }

  return section
}

export async function findPreviousArtifactTag({ currentTag, ref, tagPattern }) {
  const stdout = await runGit(['tag', '--merged', ref, '--list', tagPattern, '--sort=-v:refname'])
  const tags = stdout
    .split('\n')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .filter((tag) => tag !== currentTag)

  return tags[0] ?? null
}

export async function generateReleaseNotes({
  artifactType,
  changelogPath,
  currentTag,
  outputPath,
  ref,
  tagPattern,
  version,
}) {
  const changelogSource = await readFile(changelogPath, 'utf8')
  const sections = [renderReleaseNotes({ changelogSource, version })]
  if (artifactType !== 'npm') {
    const previousTag = await findPreviousArtifactTag({ currentTag, ref, tagPattern })
    const commitSubjects = await getCommitSubjectsSinceTag({ previousTag, ref })
    const contributors = await getContributors({ artifactType, previousTag, ref })
    sections.push(renderCommitsByScopeSection(commitSubjects, artifactType))
    sections.push(renderContributorsSection(contributors))
  }

  await mkdir(path.dirname(outputPath), { recursive: true })
  await writeFile(outputPath, `${sections.join('\n\n')}\n`, 'utf8')
}

export async function getCommitSubjectsSinceTag({ previousTag, ref }) {
  const revisionRange = previousTag ? `${previousTag}..${ref}` : ref
  const stdout = await runGit(['log', '--format=%s', revisionRange])

  return stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export async function getContributors({ artifactType = null, previousTag, ref }) {
  const revisionRange = previousTag ? `${previousTag}..${ref}` : ref
  const stdout = await runGit(['log', '--format=%H%x00%aN%x00%aE%x00%s', revisionRange])

  const commits = stdout
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [hash, name, email, subject] = line.split('\0')
      return { email, hash, name, subject }
    })

  const filteredCommits = artifactType
    ? commits.filter((commit) => shouldIncludeCommitSubject(commit.subject, artifactType))
    : commits

  const seen = new Set()
  const uniqueAuthors = []
  for (const author of filteredCommits) {
    if (!seen.has(author.email)) {
      seen.add(author.email)
      uniqueAuthors.push(author)
    }
  }

  return uniqueAuthors.map((author) => ({
    ...author,
    username: resolveGitHubUsername(author.email),
  }))
}

export function groupCommitSubjectsByScope(subjects, artifactType = null) {
  const groups = new Map()

  for (const subject of subjects) {
    if (!shouldIncludeCommitSubject(subject, artifactType)) continue

    const entry = parseConventionalCommitSubject(subject)
    const scopeEntries = groups.get(entry.scope) ?? []
    scopeEntries.push(entry)
    groups.set(entry.scope, scopeEntries)
  }

  return [...groups.entries()]
    .sort(
      ([leftScope], [rightScope]) => scopeSortOrder.get(leftScope) - scopeSortOrder.get(rightScope),
    )
    .map(([scope, entries]) => ({
      entries,
      scope,
    }))
}

export function parseConventionalCommitSubject(subject) {
  const match = subject.match(/^([a-z]+)(?:\(([^)]+)\))?(!)?:\s+(.+)$/i)

  if (!match) {
    return {
      description: subject,
      rawScope: null,
      scope: 'other',
      subject,
      type: 'other',
    }
  }

  const [, type, scope, , description] = match
  const normalizedScope = normalizeReleaseNoteScope(scope || null)

  return {
    description,
    rawScope: scope || null,
    scope: normalizedScope,
    subject,
    type: type.toLowerCase(),
  }
}

export function renderCommitsByScopeSection(subjects, artifactType = null) {
  if (subjects.length === 0) {
    return '## Commits by scope\n\n_No matching commits found for this release range._'
  }

  const groups = groupCommitSubjectsByScope(subjects, artifactType)

  if (groups.length === 0) {
    return '## Commits by scope\n\n_No matching commits found for this release range._'
  }

  const lines = ['## Commits by scope']

  for (const group of groups) {
    lines.push('', `### ${formatReleaseNoteScopeTitle(group.scope)}`)

    for (const entry of group.entries) {
      lines.push(`- ${entry.subject}`)
    }
  }

  return lines.join('\n')
}

export function renderContributorsSection(contributors) {
  if (contributors.length === 0) {
    return '## Contributors\n\n_No contributors found for this release range._'
  }

  const lines = ['## Contributors']
  for (const c of contributors) {
    if (c.username) {
      lines.push(`- [@${c.username}](https://github.com/${c.username}) (${c.name})`)
    } else {
      lines.push(`- ${c.name}`)
    }
  }

  return lines.join('\n')
}

export function renderReleaseNotes({ changelogSource, version }) {
  return extractChangelogSection(changelogSource, version)
}

export function resolveGitHubUsername(email) {
  const match = email.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/)
  return match ? match[1] : null
}

export function shouldIncludeCommitSubject(subject, artifactType = null) {
  const entry = parseConventionalCommitSubject(subject)

  if (entry.type === 'chore' && entry.rawScope === 'release') return false

  if (artifactType && artifactExcludedScopes[artifactType]?.includes(entry.scope)) return false

  return true
}

function formatReleaseNoteScopeTitle(scope) {
  return (
    scopeTitleOverrides[scope] ?? scope.replace(/-/g, ' ').replace(/^\w/, (c) => c.toUpperCase())
  )
}

function normalizeReleaseNoteScope(scope) {
  if (!scope) return 'general'

  const aliasedScope = releaseNoteScopeAliases.get(scope) ?? scope

  if (allowedReleaseNoteScopes.includes(aliasedScope)) {
    return aliasedScope
  }

  return 'other'
}

function parseArgs(argv) {
  const args = {
    artifactType: null,
    changelog: '',
    currentTag: '',
    output: '',
    ref: 'HEAD',
    tagPattern: '',
    version: '',
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const value = argv[index + 1]

    if (arg === '--artifact-type') {
      args.artifactType = value ?? null
      index += 1
      continue
    }

    if (arg === '--changelog') {
      args.changelog = value ?? ''
      index += 1
      continue
    }

    if (arg === '--output') {
      args.output = value ?? ''
      index += 1
      continue
    }

    if (arg === '--current-tag') {
      args.currentTag = value ?? ''
      index += 1
      continue
    }

    if (arg === '--ref') {
      args.ref = value ?? ''
      index += 1
      continue
    }

    if (arg === '--tag-pattern') {
      args.tagPattern = value ?? ''
      index += 1
      continue
    }

    if (arg === '--version') {
      args.version = value ?? ''
      index += 1
      continue
    }
  }

  const needsGitHistory = args.artifactType !== 'npm'
  if (
    !args.changelog ||
    !args.output ||
    !args.version ||
    (needsGitHistory && (!args.currentTag || !args.ref || !args.tagPattern))
  ) {
    throw new Error(
      'Usage: node ./scripts/generate-release-notes.mjs --changelog <path> --version <version> --artifact-type <desktop|npm> --output <path> [--current-tag <tag> --tag-pattern <pattern> --ref <git-ref> (desktop)]',
    )
  }

  return args
}

async function runGit(args) {
  const { stdout } = await execFile('git', args, { cwd: rootDir })
  return stdout.trim()
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { artifactType, changelog, currentTag, output, ref, tagPattern, version } = parseArgs(
    process.argv.slice(2),
  )
  const changelogPath = path.resolve(rootDir, changelog)
  const outputPath = path.resolve(rootDir, output)

  await generateReleaseNotes({
    artifactType,
    changelogPath,
    currentTag,
    outputPath,
    ref,
    tagPattern,
    version,
  })
}
