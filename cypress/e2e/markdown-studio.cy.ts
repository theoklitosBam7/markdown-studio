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

    cy.wrap(null).then(() => {
      expect(downloads).to.have.length(1)
      expect(downloads[0]).to.deep.equal({
        href: 'blob:markdown-studio',
        name: 'Untitled.html',
      })
    })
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

    cy.wrap(null).then(() => {
      expect(popupCapture.locationHref).to.match(/^\/export\/print\?job=/)
      expect(popupCapture.name).to.contain('"title":"Untitled"')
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

  it('shows the Source Navigation hint only when Split mode can use it', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.contains('Double-click to jump to source').should('be.visible')
    cy.get('button[data-mode="preview"]').click()
    cy.contains('Double-click to jump to source').should('not.exist')
    cy.get('button[data-mode="split"]').click()
    cy.contains('Double-click to jump to source').should('be.visible')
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

  it('focuses the editor at the clicked preview block in split mode', () => {
    cy.viewport(1280, 900)
    cy.visit('/')

    cy.contains('.rendered-md h3[data-source-start]', 'Lists').dblclick()

    cy.get('textarea').then(($textarea) => {
      const textarea = $textarea[0] as HTMLTextAreaElement
      const targetOffset = textarea.value.indexOf('### Lists')

      expect(textarea.selectionStart).to.equal(targetOffset)
      expect(textarea.selectionEnd).to.equal(targetOffset)
      expect(textarea).to.equal(textarea.ownerDocument.activeElement)
    })
  })

  it('does not jump back to the editor when preview is the only visible pane', () => {
    cy.viewport('iphone-6')
    cy.visit('/')
    cy.get('.mobile-toolbar-actions [data-mode="preview"]').click()

    cy.get('.rendered-md [data-source-start]').first().dblclick()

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
