import { afterEach, describe, expect, it } from 'vite-plus/test'
import { nextTick } from 'vue'

import { mountTracked } from '@/__tests__/testEnvironment'

import StatusBar from '../StatusBar.vue'

function mountStatusBar(overrides: Record<string, unknown> = {}) {
  return mountTracked(StatusBar, {
    props: {
      chars: 7932,
      diagrams: 2,
      lines: 148,
      status: 'Opened draft.md',
      words: 1284,
      ...overrides,
    },
  })
}

describe('StatusBar', () => {
  afterEach(async () => {
    await nextTick()
    document.body.innerHTML = ''
  })

  it('shows all document statistics in one place', () => {
    const wrapper = mountStatusBar()

    expect(wrapper.text()).toContain('1,284 words')
    expect(wrapper.text()).toContain('7,932 chars')
    expect(wrapper.text()).toContain('148 lines')
    expect(wrapper.text()).toContain('2 diagrams')
    expect(wrapper.text()).toContain('Opened draft.md')
  })

  it('does not repeat document state or show a decorative status dot', () => {
    const wrapper = mountStatusBar()

    expect(wrapper.find('.status-dot').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Unsaved')
    expect(wrapper.text()).not.toContain('•')
  })

  it('labels each statistic so narrow layouts can choose what to show', () => {
    const wrapper = mountStatusBar()

    expect(wrapper.get('.status-item__stat--words').text()).toBe('1,284 words')
    expect(wrapper.get('.status-item__stat--chars').text()).toBe('7,932 chars')
    expect(wrapper.get('.status-item__stat--lines').text()).toBe('148 lines')
    expect(wrapper.get('.status-item__stat--diagrams').text()).toBe('2 diagrams')
    wrapper.unmount()
  })

  it('uses the singular form for a single diagram', () => {
    const wrapper = mountStatusBar({ diagrams: 1 })

    expect(wrapper.text()).toContain('1 diagram')
    expect(wrapper.text()).not.toContain('1 diagrams')
  })
})
