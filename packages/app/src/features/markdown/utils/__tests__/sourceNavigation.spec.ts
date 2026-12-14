import { describe, expect, it } from 'vite-plus/test'

import { getSourceLineNumber, resolveSourceWordRange } from '../sourceNavigation'

describe('sourceNavigation', () => {
  it('reports one-based line numbers for source offsets', () => {
    const content = 'First\nSecond\nThird'
    expect(getSourceLineNumber(content, 0)).toBe(1)
    expect(getSourceLineNumber(content, content.indexOf('Second'))).toBe(2)
    expect(getSourceLineNumber(content, content.indexOf('Third'))).toBe(3)
    expect(getSourceLineNumber(content, content.length)).toBe(3)
  })

  it('finds the clicked word in the middle of a long paragraph', () => {
    const content =
      'Paragraph text starts here with several words and then the important adjustment appears in the middle of the paragraph and more words follow after it.'
    const renderedText = content
    const clickedOffset = renderedText.indexOf('adjustment') + 4

    const range = resolveSourceWordRange(content, 0, content.length, renderedText, clickedOffset)

    expect(range).toEqual({
      end: content.indexOf('adjustment') + 'adjustment'.length,
      start: content.indexOf('adjustment'),
    })
  })

  it('chooses the occurrence nearest the click for a repeated word in the same block', () => {
    const content =
      'Choose the first marker in this sentence, then read through many other words before you meet the second marker near the end of the block.'
    const renderedText = content
    const firstOccurrence = content.indexOf('marker')
    const secondOccurrence = content.lastIndexOf('marker')

    const firstRange = resolveSourceWordRange(
      content,
      0,
      content.length,
      renderedText,
      firstOccurrence + 2,
    )
    const secondRange = resolveSourceWordRange(
      content,
      0,
      content.length,
      renderedText,
      secondOccurrence + 2,
    )

    expect(firstRange).toEqual({
      end: firstOccurrence + 'marker'.length,
      start: firstOccurrence,
    })
    expect(secondRange).toEqual({
      end: secondOccurrence + 'marker'.length,
      start: secondOccurrence,
    })
  })

  it('searches only inside the block source range', () => {
    const first = 'Shared label before'
    const second = 'Shared label after'
    const content = `${first}\n\n${second}`
    const blockStart = content.indexOf(second)
    const blockEnd = blockStart + second.length

    const range = resolveSourceWordRange(
      content,
      blockStart,
      blockEnd,
      second,
      second.indexOf('label'),
    )

    expect(range).toEqual({
      end: blockStart + second.indexOf('label') + 'label'.length,
      start: blockStart + second.indexOf('label'),
    })
  })

  it('ignores partial words and returns null when no word matches the source', () => {
    const content = 'a - b'

    expect(resolveSourceWordRange(content, 0, content.length, content, 2)).toBeNull()
    expect(
      resolveSourceWordRange('unbelievable', 0, 12, 'believable', 'believable'.indexOf('lie')),
    ).toBeNull()
    expect(
      resolveSourceWordRange('One paragraph', 0, 13, 'Diagram label', 'Diagram'.length),
    ).toBeNull()
  })

  it('matches words next to markdown markers', () => {
    const content = '## Quarterly **engineering** review'
    const renderedText = 'Quarterly engineering review'
    const clickedOffset = renderedText.indexOf('engineering') + 3

    const range = resolveSourceWordRange(content, 0, content.length, renderedText, clickedOffset)

    expect(range).toEqual({
      end: content.indexOf('engineering') + 'engineering'.length,
      start: content.indexOf('engineering'),
    })
  })
})
