/** Finds the headings that a table of contents lists. A heading without a label cannot have a link. */
export function findContentsHeadings(container: HTMLElement): HTMLHeadingElement[] {
  return [...container.querySelectorAll<HTMLHeadingElement>('h1, h2, h3')].filter(
    (heading) => getHeadingLabel(heading) !== '',
  )
}

export function prependTableOfContents(
  container: HTMLElement,
  headings: HTMLHeadingElement[],
): void {
  const { ownerDocument } = container
  const topLevel = Math.min(...headings.map(getHeadingLevel))
  const list = ownerDocument.createElement('ul')

  for (const [index, heading] of headings.entries()) {
    ensureUniqueId(heading, index)

    const link = ownerDocument.createElement('a')
    link.setAttribute('href', `#${encodeURIComponent(heading.id)}`)
    link.textContent = getHeadingLabel(heading)

    const item = ownerDocument.createElement('li')
    item.className = `markdown-contents__item--depth-${getHeadingLevel(heading) - topLevel}`
    item.append(link)
    list.append(item)
  }

  const title = ownerDocument.createElement('p')
  title.className = 'markdown-contents__title'
  title.textContent = 'Contents'

  const nav = ownerDocument.createElement('nav')
  nav.className = 'markdown-contents'
  nav.setAttribute('aria-label', 'Contents')
  nav.append(title, list)
  container.prepend(nav)
}

/** An ID from raw HTML stays when it is unique, because other links in the document can use it. */
function ensureUniqueId(heading: HTMLHeadingElement, index: number): void {
  const { ownerDocument } = heading
  if (heading.id && ownerDocument.getElementById(heading.id) === heading) return

  let id = `export-heading-${index + 1}`
  while (ownerDocument.getElementById(id)) id = `${id}-heading`
  heading.id = id
}

/** A heading that contains only images, such as a logo, uses their alternative text. */
function getHeadingLabel(heading: HTMLHeadingElement): string {
  const readable = heading.cloneNode(true) as HTMLHeadingElement
  // KaTeX adds a visual copy of the MathML text that assistive technology ignores.
  for (const visualMath of readable.querySelectorAll('.katex-html')) visualMath.remove()
  const text = readable.textContent.trim()
  if (text) return text

  return [...heading.querySelectorAll('img')]
    .map((image) => image.alt.trim())
    .filter((alt) => alt !== '')
    .join(' ')
}

function getHeadingLevel(heading: HTMLHeadingElement): number {
  return Number(heading.tagName.slice(1))
}
