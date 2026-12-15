export interface SourceRange {
  end: number
  start: number
}

export function getSourceLineNumber(content: string, offset: number): number {
  const clampedOffset = Math.max(0, Math.min(offset, content.length))
  let line = 1

  for (let index = 0; index < clampedOffset; index += 1) {
    if (content[index] === '\n') line += 1
  }

  return line
}

// Maps a clicked word in rendered text to the nearest matching occurrence in the block's source range.
export function resolveSourceWordRange(
  sourceContent: string,
  blockStart: number,
  blockEnd: number,
  renderedText: string,
  characterOffset: number,
): null | SourceRange {
  const wordBounds = findWordAt(renderedText, characterOffset)
  if (!wordBounds) return null

  const word = renderedText.slice(wordBounds.start, wordBounds.end)
  const sourceBlock = sourceContent.slice(blockStart, blockEnd)
  const candidates: number[] = []
  let searchFrom = 0

  while (searchFrom <= sourceBlock.length - word.length) {
    const found = sourceBlock.indexOf(word, searchFrom)
    if (found === -1) break

    if (
      !isWordCharacter(sourceBlock[found - 1]) &&
      !isWordCharacter(sourceBlock[found + word.length])
    ) {
      candidates.push(found)
    }
    searchFrom = found + word.length
  }

  if (candidates.length === 0) return null

  const ratio = renderedText.length > 0 ? characterOffset / renderedText.length : 0
  const estimated = blockStart + ratio * (blockEnd - blockStart)
  let bestOffset = candidates[0]!
  let bestDistance = Math.abs(blockStart + bestOffset - estimated)

  for (const candidate of candidates.slice(1)) {
    const distance = Math.abs(blockStart + candidate - estimated)
    if (distance < bestDistance) {
      bestOffset = candidate
      bestDistance = distance
    }
  }

  return {
    end: blockStart + bestOffset + word.length,
    start: blockStart + bestOffset,
  }
}

function findWordAt(renderedText: string, characterOffset: number): null | SourceRange {
  if (!renderedText) return null

  let index = Math.min(Math.max(characterOffset, 0), renderedText.length - 1)
  if (!isWordCharacter(renderedText[index])) {
    if (index === 0 || !isWordCharacter(renderedText[index - 1])) return null
    index -= 1
  }

  let start = index
  while (start > 0 && isWordCharacter(renderedText[start - 1])) start -= 1
  let end = index + 1
  while (end < renderedText.length && isWordCharacter(renderedText[end])) end += 1

  return { end, start }
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /[\p{L}\p{N}_]/u.test(character)
}
