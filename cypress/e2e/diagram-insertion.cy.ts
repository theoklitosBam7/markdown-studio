describe('Diagram insertion', () => {
  beforeEach(() => {
    cy.viewport(1280, 900)
    cy.visit('/')
    cy.get('.editor-pane textarea').clear()
  })

  for (const label of [
    'Flowchart',
    'Sequence',
    'Entity relationship',
    'State',
    'Gantt',
    'Mind map',
  ]) {
    it(`renders the ${label} preset in Live Preview`, () => {
      cy.get('button[aria-label="Insert Diagram"]').click()
      cy.contains('dialog[open] button', label).click()
      cy.get('.editor-pane textarea').should('have.focus')
      cy.get('.mermaid-wrap svg', { timeout: 15000 }).should('be.visible')
    })
  }

  for (const [name, before, after, selector] of [
    ['JavaScript fence', '```js\nfirst()', '\nsecond()\n```', '.rendered-md > .mermaid-wrap'],
    [
      'quoted fence',
      '> ```js\n> first()',
      '\n> second()\n> ```',
      'blockquote .code-block + .mermaid-wrap',
    ],
    ['list fence', '- ```js\n  first()', '\n  second()\n  ```', 'li .code-block + .mermaid-wrap'],
    ['quote in a list', '- > First', '\n  > Second', 'li blockquote .mermaid-wrap'],
    ['list in a quote', '> - First', '\n> - Second', 'blockquote li .mermaid-wrap'],
    ['ordered list', '1. First item', '\n2. Second item', 'ol > li:first-child .mermaid-wrap'],
    ['blockquote', '> First item', '\n> Second item', 'blockquote .mermaid-wrap'],
  ] as const) {
    it(`preserves the surrounding ${name} in Live Preview`, () => {
      cy.get('.editor-pane textarea').type(before + after, { delay: 0 })
      cy.get<HTMLTextAreaElement>('.editor-pane textarea').then(($editor) => {
        $editor[0]!.setSelectionRange(before.length, before.length)
      })
      cy.get('button[aria-label="Insert Diagram"]').click()
      cy.contains('dialog[open] button', 'Flowchart').click()
      cy.get(selector + ' svg').should('be.visible')
    })
  }

  it(
    'inserts with the keyboard and restores the document with Undo and Redo',
    { browser: '!firefox' },
    () => {
      cy.get('.editor-pane textarea').focus()
      cy.then(() =>
        Cypress.automation('remote:debugger:protocol', {
          command: 'Input.insertText',
          params: { text: 'Notes' },
        }),
      )
      cy.get('.editor-pane textarea').should('have.value', 'Notes').type('{ctrl}k')
      cy.get('.command-palette__input').type('Insert Diagram{enter}')
      cy.contains('dialog[open] button', 'Flowchart').should('be.focused')
      for (const type of ['keyDown', 'keyUp']) {
        cy.then(() =>
          Cypress.automation('remote:debugger:protocol', {
            command: 'Input.dispatchKeyEvent',
            params: { code: 'Enter', key: 'Enter', text: '\r', type, windowsVirtualKeyCode: 13 },
          }),
        )
      }
      cy.get('dialog[open]').should('not.exist')
      cy.get('.editor-pane textarea')
        .should('be.focused')
        .invoke('val')
        .then((inserted) => {
          expect(inserted).to.include('Notes\n```mermaid\nflowchart')
          cy.get('button[aria-label="Undo"]').click()
          cy.get('.editor-pane textarea').should('have.value', 'Notes')
          cy.get('button[aria-label="Redo"]').click()
          cy.get('.editor-pane textarea').should('have.value', inserted)
        })
    },
  )
})
