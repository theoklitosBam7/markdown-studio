import { describe, expect, it } from 'vite-plus/test'

import { mountTracked } from '@/__tests__/testEnvironment'

import OutlineSidebar from '../OutlineSidebar.vue'

describe('OutlineSidebar', () => {
  it('shows heading hierarchy and emits the selected source offset', async () => {
    const wrapper = mountTracked(OutlineSidebar, {
      props: {
        activeHeadingId: 'block-1',
        headings: [
          { depth: 1, id: 'block-0', start: 0, text: 'Title' },
          { depth: 3, id: 'block-1', start: 18, text: 'Details' },
        ],
      },
    })

    const links = wrapper.findAll('.outline-sidebar__heading')
    expect(links.map((link) => link.text())).toEqual(['Title', 'Details'])
    expect(links[0]?.attributes('style')).toContain('--heading-depth: 0')
    expect(links[1]?.attributes('style')).toContain('--heading-depth: 2')
    expect(links[1]?.attributes('aria-current')).toBe('location')

    await links[1]?.trigger('click')

    expect(wrapper.emitted('navigate')).toEqual([[18]])
  })

  it('hides the folder tab when the folder browser is unavailable', () => {
    const wrapper = mountTracked(OutlineSidebar, {
      props: { headings: [] },
    })

    expect(wrapper.find('.sidebar-tabs').exists()).toBe(false)
    expect(wrapper.find('.outline-sidebar__header').text()).toBe('Outline')
  })

  it('switches to the folder tab when the folder browser is available', async () => {
    const wrapper = mountTracked(OutlineSidebar, {
      props: { folderTabAvailable: true, headings: [] },
    })

    await wrapper.findAll('.sidebar-tabs__tab')[1]?.trigger('click')

    expect(wrapper.emitted('changeTab')).toEqual([['folders']])
  })
})
