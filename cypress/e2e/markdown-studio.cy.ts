type BrowserWindow = {
  showOpenFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle[]>
  showSaveFilePicker?: (options?: unknown) => Promise<FileSystemFileHandle>
} & typeof globalThis &
  Window

interface PopupCapture {
  locationHref: string
  name: string
}

function clickDocumentAction(ariaLabel: string): void {
  if (ariaLabel === 'Export HTML' || ariaLabel === 'Export PDF') {
    cy.get('button[aria-label="Export document"]').click()
  }

  cy.get(`button[aria-label="${ariaLabel}"]`).click()
}

function confirmExport(): void {
  cy.get('.export-settings button[type="submit"]').should('be.enabled').click()
  cy.get('.export-settings').should('not.exist')
}

function enterDocumentContent(content: string): void {
  cy.get('.editor-pane textarea').clear()
  cy.get('.editor-pane textarea').type(content, { delay: 0 })
}

function setEmulatedMedia(media: '' | 'print'): void {
  cy.wrap(null).then(() =>
    Cypress.automation('remote:debugger:protocol', {
      command: 'Emulation.setEmulatedMedia',
      params: { media },
    }),
  )
}

function stubBrowserDownload(
  win: BrowserWindow,
  downloads: { href: string; name: string }[],
): void {
  const originalCreateElement = win.document.createElement.bind(win.document)

  cy.stub(win.URL, 'createObjectURL').returns('blob:markdown-studio')
  win.showSaveFilePicker = undefined

  win.document.createElement = ((tagName: string, options?: ElementCreationOptions) => {
    const element = originalCreateElement(tagName, options)

    if (tagName.toLowerCase() === 'a') {
      const anchor = element as HTMLAnchorElement
      anchor.click = () => {
        downloads.push({
          href: anchor.href,
          name: anchor.download,
        })
      }
    }

    return element
  }) as typeof win.document.createElement
}

function stubBrowserOpen(win: BrowserWindow, fileName: string, content: string): void {
  win.showOpenFilePicker = async () =>
    [
      {
        getFile: async () => new win.File([content], fileName, { type: 'text/markdown' }),
        kind: 'file',
        name: fileName,
      } as FileSystemFileHandle,
    ] satisfies FileSystemFileHandle[]
}

function stubBrowserOpenFallbackInput(
  win: BrowserWindow,
  fileName: string,
  content: string,
  options?: { delayMs?: number; pickerError?: DOMException },
): void {
  const originalCreateElement = win.document.createElement.bind(win.document)
  const selectedFile = new win.File([content], fileName, { type: 'text/markdown' })

  if (options?.pickerError) {
    win.showOpenFilePicker = async () => {
      throw options.pickerError
    }
  } else {
    win.showOpenFilePicker = undefined
  }

  win.document.createElement = ((tagName: string, elementOptions?: ElementCreationOptions) => {
    const element = originalCreateElement(tagName, elementOptions)

    if (tagName.toLowerCase() === 'input') {
      const input = element as HTMLInputElement
      const originalClick = input.click.bind(input)

      input.click = () => {
        originalClick()
        win.dispatchEvent(new win.Event('blur'))
        win.dispatchEvent(new win.Event('focus'))

        win.setTimeout(() => {
          Object.defineProperty(input, 'files', {
            configurable: true,
            value: [selectedFile],
          })

          input.dispatchEvent(new win.Event('change'))
        }, options?.delayMs ?? 0)
      }
    }

    return element
  }) as typeof win.document.createElement
}

function stubBrowserPopup(win: BrowserWindow, popupCapture: PopupCapture): void {
  cy.stub(win, 'open').callsFake((url?: string | URL, _target?: string) => {
    const popupWindow = {
      location: {
        get href() {
          return popupCapture.locationHref
        },
        set href(value: string) {
          popupCapture.locationHref = value
        },
      },
      name: '',
    }

    popupCapture.locationHref = typeof url === 'string' ? url : (url?.toString() ?? '')

    return new Proxy(popupWindow, {
      set(targetWindow, property, value) {
        if (property === 'name' && typeof value === 'string') {
          popupCapture.name = value
        }

        Reflect.set(targetWindow, property, value)
        return true
      },
    }) as unknown as Window
  })
}

function stubBrowserSavePicker(win: BrowserWindow, writes: string[], fileName: string): void {
  win.showSaveFilePicker = async () =>
    ({
      createWritable: async () =>
        ({
          close: async () => undefined,
          write: async (value: string) => {
            writes.push(value)
          },
        }) as unknown as FileSystemWritableFileStream,
      kind: 'file',
      name: fileName,
    }) as FileSystemFileHandle
}

describe('Markdown Studio responsive shell', () => {
  afterEach(() => setEmulatedMedia(''))

  it('keeps the primary mobile controls visible and usable', () => {
    cy.viewport('iphone-6')
    cy.visit('/')

    // Mobile toolbar should show the active document, view toggle, outline, and menu
    cy.get('.mobile-toolbar-actions').should('be.visible')
    cy.get('.mobile-toolbar-actions__document-name').should('contain', 'Untitled.md')
    cy.get('.mobile-toolbar-actions [data-mode="editor"]').should('be.visible')
    cy.get('.mobile-toolbar-actions [data-mode="preview"]').should('be.visible')
    cy.get('button[aria-label="Show document outline"]').should('be.visible')

    // Open action sheet via hamburger menu
    cy.get('button[aria-label="Menu"]')
      .should('be.visible')
      .and('have.attr', 'aria-expanded', 'false')
      .click()
    cy.get('button[aria-label="Menu"]').should('have.attr', 'aria-expanded', 'true')
    cy.get('.mobile-action-sheet').should('be.visible')
    cy.get('.mobile-action-sheet__title').should('contain', 'Actions')
    cy.get('.mobile-action-sheet__group-label').then(($labels) => {
      expect($labels.map((_, label) => label.textContent?.trim()).get()).to.deep.equal([
        'Document',
        'Edit',
        'Export',
        'Appearance',
        'More',
        'Danger',
      ])
    })
    cy.get('.mobile-action-sheet__footer .mobile-action-sheet__cancel').should('be.visible')

    // All CTAs should be in the action sheet
    cy.get('.mobile-action-sheet__action').contains('Open').should('be.visible')
    cy.get('.mobile-action-sheet__action').contains('Save').should('be.visible')
    cy.get('.mobile-action-sheet__action').contains('Load Examples').should('be.visible')
    cy.get('.mobile-action-sheet__action').contains('Copy Markdown').should('be.visible')
    cy.get('.mobile-action-sheet__action').contains('Clear Document').should('be.visible')
    cy.get('.mobile-action-sheet__action').contains('Export as HTML').should('be.visible')
    cy.contains('.mobile-action-sheet__action', 'Export as PDF')
      .should('be.visible')
      .and('be.disabled')
      .within(() => {
        cy.contains("PDF export isn't available on mobile or installed PWAs yet.").should(
          'be.visible',
        )
        cy.contains('Use Export as HTML instead.').should('be.visible')
      })

    // Close action sheet and switch to preview mode
    cy.get('.mobile-action-sheet__cancel').click()
    cy.get('.mobile-action-sheet').should('not.exist')

    cy.get('.mobile-toolbar-actions [data-mode="preview"]').click()
    cy.get('.preview-pane').should('be.visible')
    cy.get('.editor-pane').should('not.be.visible')

    // Theme switching lives in the action sheet
    cy.get('button[aria-label="Menu"]').click()
    cy.get('.mobile-action-sheet__action').contains('Switch to dark mode').click()
    cy.get('html').should('have.attr', 'data-theme', 'dark')
    cy.get('.mobile-action-sheet').should('not.exist')

    // Open examples from action sheet
    cy.get('button[aria-label="Menu"]').click()
    cy.get('.mobile-action-sheet__action').contains('Load Examples').click()
    cy.contains('[role="dialog"] h2', 'Load an example').should('be.visible')
    cy.get('[role="dialog"]').should(($dialog) => {
      const dialogRect = $dialog[0].getBoundingClientRect()
      expect(dialogRect.right).to.be.lessThan(Cypress.config('viewportWidth') + 1)
      expect(dialogRect.left).to.be.greaterThan(-1)
    })
    cy.get('.modal-overlay.open button[aria-label="Close dialog"]').click()

    // Clear document from action sheet requires confirmation
    cy.get('button[aria-label="Menu"]').click()
    cy.get('.mobile-action-sheet__action').contains('Clear Document').click()
    cy.get('.modal-overlay.open').should('contain', 'Clear this document?')
    cy.get('button[aria-label="Confirm clear"]').click()
    cy.get('textarea').should('have.value', '')
  })

  it('keeps split view on desktop and hides it on mobile', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    cy.get('.toolbar__primary button[aria-label="Open document"]').should('be.visible')
    cy.get('.toolbar__primary button[aria-label="Save document"]').should('be.visible')
    cy.get('.toolbar__desktop-controls').contains('button', 'Split').should('be.visible')
    cy.get('.editor-pane').should('be.visible')
    cy.get('.preview-pane').should('be.visible')

    cy.viewport('iphone-6')
    cy.visit('/')
    cy.contains('button', 'Split').should('not.exist')
    cy.get('.mobile-toolbar-actions [data-mode="editor"]').should('be.visible')
    cy.get('.mobile-toolbar-actions [data-mode="preview"]').should('be.visible')
  })

  it('opens a markdown file from the web toolbar', () => {
    cy.viewport(1280, 900)
    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserOpen(win, 'web-notes.md', '# Imported from Cypress')
      },
    })

    clickDocumentAction('Open document')

    cy.get('textarea').should('have.value', '# Imported from Cypress')
    cy.get('.toolbar__document strong').should('contain', 'web-notes.md')
    cy.get('.status-bar').should('contain', 'Opened web-notes.md')
  })

  it('opens a markdown file when the browser file input change arrives after focus returns', () => {
    cy.viewport(1280, 900)
    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserOpenFallbackInput(win, 'brave-delayed.md', '# Loaded via fallback', {
          delayMs: 50,
        })
      },
    })

    clickDocumentAction('Open document')

    cy.get('textarea').should('have.value', '# Loaded via fallback')
    cy.get('.toolbar__document strong').should('contain', 'brave-delayed.md')
    cy.get('.status-bar').should('contain', 'Opened brave-delayed.md')
  })

  it('navigates, replaces and saves in a file with CRLF line endings', () => {
    const fileText = '# Title\r\n\r\nIntro line\r\n\r\nalpha beta gamma\r\n'
    const savedTexts: string[] = []

    const stubFile = (win: BrowserWindow) => {
      const handle = {
        createWritable: async () => ({
          close: async () => undefined,
          write: async (text: string) => {
            savedTexts.push(text)
          },
        }),
        getFile: async () => new win.File([fileText], 'windows.md', { type: 'text/markdown' }),
        kind: 'file',
        name: 'windows.md',
      } as unknown as FileSystemFileHandle
      win.showOpenFilePicker = async () => [handle]
      win.showSaveFilePicker = async () => handle
    }

    cy.visit('/', { onBeforeLoad: stubFile })
    clickDocumentAction('Open document')

    cy.contains('.rendered-md p', 'alpha beta gamma').then(($paragraph) => {
      const paragraph = $paragraph[0]!
      const word = paragraph.ownerDocument.createRange()
      word.setStart(paragraph.firstChild!, 7)
      word.setEnd(paragraph.firstChild!, 8)
      const wordBounds = word.getBoundingClientRect()
      const bounds = paragraph.getBoundingClientRect()
      const isMac = Cypress.platform === 'darwin'

      cy.wrap($paragraph).trigger('mouseover')
      cy.get('.source-gutter-chip').should('have.text', 'L5')
      cy.wrap($paragraph).click(
        wordBounds.left - bounds.left + 1,
        wordBounds.top - bounds.top + wordBounds.height / 2,
        { ctrlKey: !isMac, metaKey: isMac },
      )
    })
    cy.get<HTMLTextAreaElement>('.editor-pane textarea').should(($editor) => {
      const { selectionEnd, selectionStart, value } = $editor[0]!
      expect(value.slice(selectionStart, selectionEnd)).to.equal('beta')
    })

    cy.get('.editor-pane textarea').type('{ctrl}h')
    cy.get('.find-replace-bar__input').first().type('beta')
    cy.get('.find-replace-bar__input').eq(1).type('BETA')
    cy.get('button[aria-label="Replace current"]').click()
    cy.get('.editor-pane textarea').should(
      'have.value',
      '# Title\n\nIntro line\n\nalpha BETA gamma\n',
    )

    const editedText = fileText.replace('beta', 'BETA')
    cy.window()
      .its('localStorage')
      .invoke('getItem', 'markdown-studio:web-draft')
      .should('include', 'BETA')
    cy.visit('/', { onBeforeLoad: stubFile })
    cy.contains('.rendered-md p', 'alpha BETA gamma')
    clickDocumentAction('Save document')
    cy.wrap(savedTexts).should('deep.equal', [editedText])
  })

  it('falls back to the browser file input when showOpenFilePicker fails', () => {
    cy.viewport(1280, 900)
    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserOpenFallbackInput(win, 'picker-fallback.md', '# Recovered from picker error', {
          pickerError: new win.DOMException('Denied', 'SecurityError'),
        })
      },
    })

    clickDocumentAction('Open document')

    cy.get('textarea').should('have.value', '# Recovered from picker error')
    cy.get('.toolbar__document strong').should('contain', 'picker-fallback.md')
    cy.get('.status-bar').should('contain', 'Opened picker-fallback.md')
  })

  it('downloads markdown from the web toolbar when no persistent file handle exists', () => {
    cy.viewport(1280, 900)
    const downloads: { href: string; name: string }[] = []

    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserDownload(win as BrowserWindow, downloads)
      },
    })

    cy.get('textarea').clear()
    cy.get('textarea').type('# Downloaded from web')
    clickDocumentAction('Save document')

    cy.wrap(null).then(() => {
      expect(downloads).to.have.length(1)
      expect(downloads[0]).to.deep.equal({
        href: 'blob:markdown-studio',
        name: 'Untitled.md',
      })
    })
    cy.get('.toolbar__document strong').should('contain', 'Untitled.md')
    cy.get('.status-bar').should('contain', 'Saved Untitled.md')
  })

  it('reuses the browser save handle after the first save', () => {
    cy.viewport(1280, 900)
    const writes: string[] = []

    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserSavePicker(win as BrowserWindow, writes, 'picked-from-browser.md')
      },
    })

    cy.get('textarea').clear()
    cy.get('textarea').type('# First save')
    clickDocumentAction('Save document')
    cy.get('.toolbar__document strong').should('contain', 'picked-from-browser.md')

    cy.get('textarea').clear()
    cy.get('textarea').type('# Second save')
    clickDocumentAction('Save document')

    cy.wrap(null).then(() => {
      expect(writes).to.deep.equal(['# First save', '# Second save'])
    })
    cy.get('.status-bar').should('contain', 'Saved picked-from-browser.md')
  })

  it('downloads standalone html from the export menu in the browser', () => {
    cy.viewport(1280, 900)
    const downloads: { href: string; name: string }[] = []

    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserDownload(win as BrowserWindow, downloads)
      },
    })

    cy.get('textarea').clear()
    cy.get('textarea').type('# Exported as HTML')
    clickDocumentAction('Export HTML')
    cy.get('.export-settings').should('contain', 'apply to PDF only')
    cy.get('button[aria-label="Cancel export"]').click()
    cy.get('.export-settings').should('not.exist')
    cy.focused().should('have.attr', 'aria-label', 'Export document')
    cy.wrap(downloads).should('have.length', 0)

    clickDocumentAction('Export HTML')
    confirmExport()

    cy.wrap(null).then(() => {
      expect(downloads).to.have.length(1)
      expect(downloads[0]).to.deep.equal({
        href: 'blob:markdown-studio',
        name: 'Untitled.html',
      })
    })
  })

  it('returns focus to the editor after canceling an export from the command palette', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    cy.get('.editor-pane textarea').click()
    cy.get('.editor-pane textarea').type('{ctrl}k')
    cy.get('.command-palette input').type('Export HTML{enter}')
    cy.get('.export-settings button[type="submit"]').should('be.enabled')

    cy.get('button[aria-label="Cancel export"]').click()

    cy.get('.editor-pane textarea').should('have.focus')
  })

  it('opens the print export route and renders the pdf document without the fallback error state', () => {
    cy.viewport(1280, 900)
    const popupCapture: PopupCapture = {
      locationHref: '',
      name: '',
    }

    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserPopup(win as BrowserWindow, popupCapture)
        cy.stub(win, 'print').as('appPrint')
      },
    })

    cy.get('textarea').clear()
    cy.get('textarea').type('# Exported as PDF')
    clickDocumentAction('Export PDF')
    cy.get('.export-settings [name="title"]').clear()
    cy.get('.export-settings [name="title"]').type('Quarterly report')
    cy.get('.export-settings [name="paperSize"]').select('A4')
    cy.get('.export-settings [name="orientation"]').select('Landscape')
    confirmExport()

    cy.wrap(null).then(() => {
      expect(popupCapture.locationHref).to.match(/^\/export\/print\?job=/)
      expect(popupCapture.name).to.contain('"title":"Quarterly report"')
      expect(popupCapture.name).to.contain('<h1>Exported as PDF</h1>')
    })

    cy.then(() => {
      const printJobId = popupCapture.locationHref.split('job=')[1]
      if (!printJobId) {
        throw new Error('Missing print job id in captured popup URL')
      }

      cy.visit(popupCapture.locationHref, {
        onBeforeLoad(win) {
          win.localStorage.setItem(`markdown-studio:print-export:${printJobId}`, popupCapture.name)
          cy.stub(win, 'print').as('printExport')
        },
      })
    })

    cy.contains('.print-view__error', 'The export job is no longer available.').should('not.exist')
    cy.get('.print-view__document').should('contain', 'Exported as PDF')
    cy.get('@printExport').should('have.been.calledOnce')
    cy.get('.print-view style').should(
      'contain.text',
      '@page { size: A4 landscape; margin: 14mm 12mm; }',
    )

    cy.visit('/')
    clickDocumentAction('Export PDF')
    cy.get('.export-settings [name="title"]').should('have.value', 'Untitled')
    cy.get('.export-settings [name="paperSize"]').should('have.value', 'a4')
    cy.get('button[aria-label="Reset export settings"]').click()
    cy.get('.export-settings [name="paperSize"]').should('have.value', 'browser-default')
  })

  it('prints a dark document with contents links and page numbers', () => {
    cy.viewport(1280, 900)
    const popupCapture: PopupCapture = { locationHref: '', name: '' }
    cy.visit('/', {
      onBeforeLoad(win) {
        stubBrowserPopup(win as BrowserWindow, popupCapture)
      },
    })
    cy.get('textarea').clear()
    cy.get('textarea').type('# Guide{enter}{enter}## Same{enter}{enter}## Same')
    clickDocumentAction('Export PDF')
    cy.get('.export-settings [name="theme"]').select('Dark')
    cy.get('.export-settings [name="hasTableOfContents"]').check()
    cy.get('.export-settings [name="hasTitleHeader"]').check()
    cy.get('.export-settings [name="hasPageNumbers"]').check()
    confirmExport()

    setEmulatedMedia('print')
    cy.then(() => {
      cy.visit(popupCapture.locationHref, {
        onBeforeLoad(win) {
          win.name = popupCapture.name
          cy.stub(win, 'print').as('printExport')
        },
      })
    })
    cy.get('@printExport').should('have.been.calledOnce')

    cy.get('body').should('have.css', 'background-color', 'rgb(24, 34, 28)')
    // Browsers leave out page backgrounds by default.
    cy.get('body').should('have.css', 'print-color-adjust', 'exact')
    cy.get('.print-view__document').should('have.css', 'color', 'rgb(231, 236, 230)')
    cy.get('.print-view__document nav a').should('have.length', 3)
    cy.get('.print-view__document nav a')
      .last()
      .then(($link) => {
        const id = $link.attr('href')?.slice(1)
        cy.get(`[id="${id}"]`).should('have.text', 'Same')
        cy.get('.print-view__document h2').last().should('have.id', id)
      })
    cy.get<HTMLStyleElement>('.print-view style').then(($style) => {
      const rules = [...($style[0]?.sheet?.cssRules ?? [])].map((rule) => rule.cssText).join('\n')
      expect(rules).to.contain('@top-center')
      expect(rules).to.contain('counter(pages)')
    })
  })

  it('fills the printed page width so that the selected side margins apply', () => {
    // An A4 landscape page is about 1120 px wide, which is wider than the on-screen text column.
    cy.viewport(1120, 790)
    setEmulatedMedia('print')
    cy.visit('/export/print?job=wide', {
      onBeforeLoad(win) {
        win.localStorage.setItem(
          'markdown-studio:print-export:wide',
          JSON.stringify({ bodyHtml: '<p>Wide page</p>', title: 'Wide' }),
        )
        cy.stub(win, 'print').as('printExport')
      },
    })
    cy.get('@printExport').should('have.been.calledOnce')

    cy.get('.print-view__document p').invoke('outerWidth').should('eq', 1120)
    // A gap above the document would push the full-height page onto a blank second page.
    cy.get('.print-view').should(($view) => {
      expect($view[0]?.getBoundingClientRect().top).to.eq(0)
    })
  })

  it('syncs preview scrolling with the editor in split mode', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('textarea').then(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      textarea.scrollTop = 240
      textarea.dispatchEvent(new Event('scroll'))
    })

    cy.get('.preview-scroll').should(($preview) => {
      expect(($preview[0] as HTMLDivElement).scrollTop).to.be.greaterThan(0)
    })
  })

  it('opens the command palette and runs Find from the editor', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('textarea').trigger('keydown', { ctrlKey: true, key: 'k' })
    cy.get('.command-palette__input').should('be.focused').type('find{enter}')

    cy.get('.command-palette').should('not.exist')
    cy.get('.find-replace-bar__input').first().should('be.focused')
  })

  it('expands and collapses Replace from Find', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('button[aria-label="Find in document"]').click()
    cy.get('button[aria-label="Toggle Replace"]').click()
    cy.get('input[placeholder="Replace"]').should('be.visible')
    cy.get('button[aria-label="Toggle Replace"]').click()
    cy.get('input[placeholder="Replace"]').should('not.exist')
  })

  it('shows block formatting inline on wide panes and in More on narrow panes', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('button[title="Numbered list"]').should('be.visible')
    cy.get('button[aria-label="More formatting"]').should('not.be.visible')
    cy.viewport('iphone-6')
    cy.get('button[title="Numbered list"]').should('not.be.visible')
    cy.get('button[aria-label="More formatting"]').click()
    cy.contains('button', 'Numbered list').should('be.visible')
    cy.viewport(1280, 900)
    cy.get('button[title="Numbered list"]').should('be.visible')
    cy.viewport('iphone-6')
    cy.get('button[aria-label="More formatting"]').should('have.attr', 'aria-expanded', 'false')
  })

  it('shows the source gutter and line chip only for the innermost hovered block in Split mode', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = [
      '# Title',
      '',
      '> Quote paragraph',
      '>',
      '> - Nested item',
      '',
      'Outer paragraph',
    ].join('\n')
    enterDocumentContent(content)

    cy.get('.pane-hint').should('not.exist')
    cy.get('.rendered-md li').first().trigger('mouseover')
    cy.get('.source-gutter-chip')
      .should('be.visible')
      .and('have.text', 'L5')
      .and(
        'have.attr',
        'title',
        'Jump to source, line 5 (⌘-click or Ctrl-click text to jump to the exact position)',
      )
      .and(
        'have.attr',
        'aria-label',
        'Jump to source, line 5 (⌘-click or Ctrl-click text to jump to the exact position)',
      )
    cy.get('.source-gutter-bar--hover').should('have.length', 1)
    cy.get('.rendered-md li')
      .first()
      .then(($item) => {
        const item = $item[0]!
        cy.get('.source-gutter-bar--hover').should(
          'have.attr',
          'data-hover-source-id',
          item.dataset.sourceId,
        )
        expect(item.closest('blockquote')?.dataset.sourceId).not.to.equal(item.dataset.sourceId)
        cy.get('.source-gutter-chip').then(($chip) => {
          const chipRect = $chip[0]!.getBoundingClientRect()
          const itemRect = item.getBoundingClientRect()
          expect(chipRect.right).to.be.at.most(itemRect.left + 1)
        })
      })

    cy.get('button[data-mode="preview"]').click()
    cy.get('.rendered-md p').first().trigger('mouseover')
    cy.get('.source-gutter-chip').should('not.exist')
    cy.get('.source-gutter-bar--active').should('not.exist')
  })

  it('keeps Source Navigation indicators outside document content at 960 and 1280 widths', () => {
    for (const width of [960, 1280]) {
      cy.viewport(width, 900)
      cy.visit('/')
      enterDocumentContent(
        [
          'Line one',
          '',
          'Line two',
          '',
          'Line three',
          '',
          'Line four',
          '',
          'Line five',
          '',
          'Line six',
          '',
          '# Quarterly engineering review and planning notes',
          '',
          'Paragraph text.',
        ].join('\n'),
      )

      cy.get('.rendered-md h1').trigger('mouseover')
      cy.get('.source-gutter-chip').should('be.visible').and('have.text', 'L13')
      cy.get('.rendered-md h1').then(($heading) => {
        const heading = $heading[0]!
        const headingRect = heading.getBoundingClientRect()
        const scrollRect = heading.closest('.preview-scroll')!.getBoundingClientRect()
        cy.get('.source-gutter-chip').should(($chip) => {
          const chipRect = $chip[0]!.getBoundingClientRect()
          expect(chipRect.left).to.be.at.least(scrollRect.left - 1)
          expect(chipRect.right).to.be.at.most(headingRect.left + 1)
        })
        cy.get('.source-gutter-bar--hover').should(($bar) => {
          const barRect = $bar[0]!.getBoundingClientRect()
          expect(barRect.left).to.be.at.least(0)
          expect(barRect.right).to.be.at.most(headingRect.left + 1)
        })
      })
    }
  })

  it('jumps to the block start when the line chip is clicked', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = ['# Heading', '', '> Quote', '', 'Second paragraph with words'].join('\n')
    enterDocumentContent(content)

    cy.get('.rendered-md blockquote p').trigger('mouseover')
    cy.get('.rendered-md blockquote p').then(($paragraph) => {
      const blockRect = $paragraph[0]!.getBoundingClientRect()
      cy.get('.source-gutter-chip').then(($chip) => {
        const chipRect = $chip[0]!.getBoundingClientRect()
        cy.get('.preview-scroll').trigger('pointermove', {
          clientX: (chipRect.right + blockRect.left) / 2,
          clientY: chipRect.top + chipRect.height / 2,
        })
      })
    })
    cy.get('.source-gutter-chip').should('be.visible').click()

    cy.get('textarea').should(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      expect(textarea.selectionStart).to.equal(content.indexOf('> Quote'))
      expect(textarea.selectionEnd).to.equal(content.indexOf('> Quote'))
      expect(textarea.ownerDocument.activeElement).to.equal(textarea)
    })
  })

  it('jumps to the clicked word on modifier-click', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = 'Alpha beta gamma delta beta omega'
    enterDocumentContent(content)

    cy.get('.rendered-md p').then(($paragraph) => {
      const paragraph = $paragraph[0]!
      const textNode = paragraph.firstChild!
      const wordStart = paragraph.textContent!.lastIndexOf('beta')
      const range = paragraph.ownerDocument.createRange()
      range.setStart(textNode, wordStart)
      range.setEnd(textNode, wordStart + 'beta'.length)
      const wordRect = range.getBoundingClientRect()
      const paragraphRect = paragraph.getBoundingClientRect()
      const modifier = Cypress.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true }
      cy.wrap(paragraph).click(
        wordRect.left + wordRect.width / 2 - paragraphRect.left,
        wordRect.top + wordRect.height / 2 - paragraphRect.top,
        modifier,
      )
    })

    cy.get('textarea').should(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      expect(textarea.ownerDocument.activeElement).to.equal(textarea)
      expect(textarea.value.slice(textarea.selectionStart, textarea.selectionEnd)).to.equal('beta')
      expect(textarea.selectionStart).to.equal(content.lastIndexOf('beta'))
    })
  })

  it('leaves double-click word selection in the Live Preview and does not move focus', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = 'Selectable words remain in the preview'
    enterDocumentContent(content)

    cy.get('.rendered-md p').then(($paragraph) => {
      const paragraph = $paragraph[0]!
      const doc = paragraph.ownerDocument
      const win = doc.defaultView as unknown as { dblclickPrevented?: boolean }
      const textNode = paragraph.firstChild!
      const wordStart = paragraph.textContent!.indexOf('remain')
      const range = doc.createRange()
      range.setStart(textNode, wordStart)
      range.setEnd(textNode, wordStart + 'remain'.length)
      const selection = doc.defaultView!.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
      doc.addEventListener('dblclick', (event) => {
        win.dblclickPrevented = event.defaultPrevented
      })
    })

    cy.get('.rendered-md p').dblclick()

    cy.window().then((win) => {
      const selectedText = win.getSelection()?.toString().trim() ?? ''
      expect(selectedText).to.equal('remain')
      expect((win as unknown as { dblclickPrevented?: boolean }).dblclickPrevented).to.equal(false)
    })
    cy.get('textarea').should(($textarea) => {
      expect(($textarea[0] as HTMLTextAreaElement).ownerDocument.activeElement).not.to.equal(
        $textarea[0],
      )
    })
  })

  it('shows the block that holds the editor caret and follows caret movement', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = ['# Heading', '', 'First paragraph', '', 'Second paragraph'].join('\n')
    enterDocumentContent(content)

    const moveCaret = (offset: number) => {
      cy.get('textarea').focus()
      cy.get('textarea').then(($textarea) => {
        const textarea = $textarea[0] as HTMLTextAreaElement
        textarea.setSelectionRange(offset, offset)
        textarea.ownerDocument.dispatchEvent(new Event('selectionchange'))
      })
    }

    moveCaret(content.indexOf('Second paragraph'))
    cy.get('.rendered-md p')
      .eq(1)
      .then(($paragraph) => {
        cy.get('.source-gutter-bar--active').should(
          'have.attr',
          'data-active-source-id',
          $paragraph[0]!.dataset.sourceId,
        )
      })

    moveCaret(0)
    cy.get('.rendered-md h1').then(($heading) => {
      cy.get('.source-gutter-bar--active').should(
        'have.attr',
        'data-active-source-id',
        $heading[0]!.dataset.sourceId,
      )
    })
  })

  it('reveals the Live Preview selection from the Command Palette and shortcut', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    const content = ['# Heading', '', 'First paragraph', '', 'Second paragraph with words'].join(
      '\n',
    )
    enterDocumentContent(content)

    const selectSecondParagraph = () => {
      cy.get('.rendered-md p')
        .eq(1)
        .then(($paragraph) => {
          const paragraph = $paragraph[0]!
          const range = paragraph.ownerDocument.createRange()
          range.selectNodeContents(paragraph)
          const selection = paragraph.ownerDocument.defaultView!.getSelection()!
          selection.removeAllRanges()
          selection.addRange(range)
        })
    }

    selectSecondParagraph()
    cy.get('body').trigger('keydown', { ctrlKey: true, key: 'k' })
    cy.get('.command-palette__input').type('reveal')
    cy.contains('.command-palette__option', 'Reveal Live Preview Selection in Editor').should(
      'be.visible',
    )
    cy.get('.command-palette__input').type('{enter}')
    cy.get('textarea').should(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      expect(textarea.ownerDocument.activeElement).to.equal(textarea)
      expect(textarea.selectionStart).to.equal(content.indexOf('Second paragraph'))
    })

    selectSecondParagraph()
    cy.get('body').trigger('keydown', { ctrlKey: true, key: 'l', shiftKey: true })
    cy.get('textarea').should(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      expect(textarea.ownerDocument.activeElement).to.equal(textarea)
      expect(textarea.selectionStart).to.equal(content.indexOf('Second paragraph'))
    })

    cy.get('textarea').blur()
    cy.get('body').trigger('keydown', { key: '?' })
    cy.contains('.shortcuts-row__label', 'Reveal Live Preview Selection in Editor').should(
      'be.visible',
    )
  })

  it('scrolls the command palette results with arrow-key navigation', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('textarea').trigger('keydown', { ctrlKey: true, key: 'k' })
    cy.get('.command-palette__input').should('be.focused')

    for (let index = 0; index < 12; index += 1) {
      cy.get('.command-palette__input').type('{downArrow}')
    }

    cy.get('.command-palette__results').should(($results) => {
      expect(($results[0] as HTMLElement).scrollTop).to.be.greaterThan(0)
    })
  })

  it('keeps code line numbers in view when a wide code block scrolls sideways', () => {
    cy.viewport(1280, 900)
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.clear()
        win.localStorage.setItem('markdown-studio:live-preview-code-line-numbers', 'true')
      },
    })
    cy.get('.editor-pane textarea').clear()
    cy.get('.editor-pane textarea').type(`\`\`\`ts\nconst wide = '${'x'.repeat(300)}'\n\`\`\``, {
      delay: 0,
    })

    cy.get('.rendered-md .code-block pre').then(($pre) => {
      const pre = $pre[0]!
      const gutter = pre.querySelector('.code-line-numbers')!
      const offsetFromBlock = () =>
        gutter.getBoundingClientRect().left - pre.getBoundingClientRect().left
      const before = offsetFromBlock()

      pre.scrollLeft = pre.scrollWidth
      expect(pre.scrollLeft).to.be.greaterThan(200)
      expect(offsetFromBlock()).to.be.closeTo(before, 1)
    })
  })

  it('starts a code block at the top of Live Preview like any other first block', () => {
    cy.viewport(1280, 900)
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.clear()
      },
    })
    const topOf = (selector: string) =>
      cy.get(selector).then(($element) => {
        const scroll = $element[0]!.closest('.preview-scroll')!
        return $element[0]!.getBoundingClientRect().top - scroll.getBoundingClientRect().top
      })

    cy.get('.editor-pane textarea').clear()
    cy.get('.editor-pane textarea').type('Paragraph first', { delay: 0 })
    topOf('.rendered-md > p').then((paragraphTop) => {
      cy.get('.editor-pane textarea').clear()
      cy.get('.editor-pane textarea').type('```ts\nconst first = 1\n```', { delay: 0 })
      topOf('.rendered-md .code-block pre').should('be.closeTo', paragraphTop, 1)
    })
  })

  it('does not enable Source Navigation when the Live Preview is the only visible pane', () => {
    cy.viewport('iphone-6')
    cy.visit('/')
    cy.get('.mobile-toolbar-actions [data-mode="preview"]').click()

    cy.get('.rendered-md [data-source-start]').first().trigger('mouseover')
    cy.get('.source-gutter-chip').should('not.exist')
    cy.get('.source-gutter-bar--active').should('not.exist')

    cy.get('.rendered-md [data-source-start]').first().trigger('dblclick')

    cy.get('.preview-pane').should('be.visible')
    cy.get('.editor-pane').should('not.be.visible')
  })

  it('closes the document actions menu when clicking outside of it', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.get('button[aria-label="Document actions"]').click()
    cy.get('#workspace-document-actions').should('be.visible')

    cy.get('textarea').click('topLeft')
    cy.get('#workspace-document-actions').should('not.exist')
  })
})
