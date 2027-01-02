import { describe, expect, it } from 'vite-plus/test'

import { mountTracked } from '@/__tests__/testEnvironment'

import ClearDocumentDialog from '../ClearDocumentDialog.vue'

describe('ClearDocumentDialog', () => {
  it('emits cancel and confirm from its actions', async () => {
    const wrapper = mountTracked(ClearDocumentDialog, {
      attachTo: document.body,
      props: { isOpen: true },
    })

    await wrapper.get('button[aria-label="Cancel clear"]').trigger('click')
    await wrapper.get('button[aria-label="Confirm clear"]').trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toHaveLength(1)

    wrapper.unmount()
    document.body.innerHTML = ''
  })
})
