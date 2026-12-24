describe('Equations', () => {
  it('renders the math example and jumps from a display equation to its source', () => {
    cy.viewport(1280, 900)
    cy.visit('/')
    cy.get('button[aria-label="Document actions"]').click()
    cy.get('button[aria-label="Load examples"]').click()
    cy.contains('[role="dialog"] .example-card', 'Mathematical notation').click()

    cy.get('.rendered-md .math-display').should('have.length', 3)
    cy.get('.rendered-md .math-error').should('not.exist')
    cy.contains('.rendered-md p', 'Prices such as $5 and $10 stay as text.')
    cy.document().should((doc) => {
      expect(
        [...doc.fonts].some((font) => /KaTeX_Main/.test(font.family) && font.status === 'loaded'),
      ).to.equal(true)
    })

    const modifier = Cypress.platform === 'darwin' ? { metaKey: true } : { ctrlKey: true }
    cy.get('.rendered-md .math-display').first().find('.katex').last().click(modifier)

    cy.get<HTMLTextAreaElement>('.editor-pane textarea')
      .should('have.focus')
      .should(($textarea) => {
        const { selectionStart, value } = $textarea[0]!
        expect(selectionStart).to.equal(value.indexOf('$$\nx ='))
      })
  })
})
