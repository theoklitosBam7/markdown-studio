import { describe, expect, it } from 'vite-plus/test'

import { mountTracked } from '@/__tests__/testEnvironment'

import EditorFormattingToolbar from '../EditorFormattingToolbar.vue'

describe('EditorFormattingToolbar', () => {
  it('shows accessible controls for common Markdown formatting', () => {
    const wrapper = mountTracked(EditorFormattingToolbar)

    expect(wrapper.get('[aria-label="Editor formatting"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Undo"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Redo"]').isVisible()).toBe(true)
    expect(wrapper.get('select[aria-label="Set heading level"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Bold"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Italic"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Insert link"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Inline code"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="Bulleted list"]').isVisible()).toBe(true)
    expect(wrapper.get('button[aria-label="More formatting"]').isVisible()).toBe(true)

    wrapper.unmount()
  })

  it('reflects active formatting and the current heading level', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar, {
      props: {
        activeStyles: ['bold', 'bullet-list'],
        headingLevel: 2,
      },
    })

    expect(wrapper.get('button[aria-label="Bold"]').attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('button[aria-label="Italic"]').attributes('aria-pressed')).toBe('false')
    expect(wrapper.get('button[aria-label="Bulleted list"]').attributes('aria-pressed')).toBe(
      'true',
    )
    expect(
      (wrapper.get('select[aria-label="Set heading level"]').element as HTMLSelectElement).value,
    ).toBe('2')

    wrapper.unmount()
  })

  it('offers common block formatting inline', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar)
    await wrapper.get('button[title="Numbered list"]').trigger('click')

    expect(wrapper.emitted('format')).toEqual([[{ style: 'numbered-list', type: 'block' }]])
    wrapper.unmount()
  })

  it('reflects active formatting in the More formatting menu', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar, {
      props: { activeStyles: ['blockquote'] },
    })

    await wrapper.get('button[aria-label="More formatting"]').trigger('click')

    const menuButtons = wrapper.findAll('.editor-formatting-toolbar__menu button')
    const blockquote = menuButtons.find((button) => button.text() === 'Blockquote')
    expect(blockquote?.attributes('aria-pressed')).toBe('true')

    wrapper.unmount()
  })

  it('emits formatting commands from toolbar controls', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar)

    await wrapper.get('button[aria-label="Bold"]').trigger('click')
    await wrapper.get('button[aria-label="Undo"]').trigger('click')

    expect(wrapper.emitted('format')).toEqual([
      [{ style: 'bold', type: 'style' }],
      [{ direction: 'undo', type: 'history' }],
    ])

    wrapper.unmount()
  })

  it('emits heading and block formatting commands', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar)

    await wrapper.get('select[aria-label="Set heading level"]').setValue('2')
    await wrapper.get('button[aria-label="More formatting"]').trigger('click')
    expect(wrapper.get('button[aria-label="More formatting"]').attributes('aria-expanded')).toBe(
      'true',
    )
    expect(wrapper.get('.editor-formatting-toolbar__menu').isVisible()).toBe(true)
    expect(
      wrapper
        .get('.editor-formatting-toolbar__more')
        .element.contains(wrapper.get('.editor-formatting-toolbar__menu').element),
    ).toBe(true)
    await wrapper.get('.editor-formatting-toolbar__menu button').trigger('click')

    expect(wrapper.emitted('format')).toEqual([
      [{ level: 2, type: 'heading' }],
      [{ style: 'numbered-list', type: 'block' }],
    ])

    wrapper.unmount()
  })

  it('closes the More formatting menu on Escape and restores focus', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar, { attachTo: document.body })
    const trigger = wrapper.get('button[aria-label="More formatting"]')

    await trigger.trigger('click')
    expect(wrapper.find('.editor-formatting-toolbar__menu').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Escape' }))
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.editor-formatting-toolbar__menu').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)

    wrapper.unmount()
  })

  it('closes the More formatting menu when clicking outside it', async () => {
    const wrapper = mountTracked(EditorFormattingToolbar, { attachTo: document.body })

    await wrapper.get('button[aria-label="More formatting"]').trigger('click')
    expect(wrapper.get('.editor-formatting-toolbar__menu').isVisible()).toBe(true)

    document.body.click()
    await wrapper.vm.$nextTick()

    expect(wrapper.find('.editor-formatting-toolbar__menu').exists()).toBe(false)
    wrapper.unmount()
  })
})
