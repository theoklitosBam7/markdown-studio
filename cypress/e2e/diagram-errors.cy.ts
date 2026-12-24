describe('Diagram errors', () => {
  it('keeps the lines of a syntax error and renders the rest of the document', () => {
    cy.visit('/')
    cy.get('.editor-pane textarea').clear()
    cy.get('.editor-pane textarea').type(
      '```mermaid\nflowchart LR\n  A[Start --> B\n```\n\nStill here',
      {
        delay: 0,
        parseSpecialCharSequences: false,
      },
    )

    cy.get('.rendered-md .mermaid-error', { timeout: 15000 }).should(($error) => {
      expect($error[0]!.innerText).to.match(/^2 \| +A\[Start --> B$/m)
    })
    cy.contains('.rendered-md p', 'Still here').should('be.visible')
  })
})
