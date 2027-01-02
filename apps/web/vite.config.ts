import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig, lazyPlugins } from 'vite-plus'
import vueDevTools from 'vite-plugin-vue-devtools'

import { listOfflineFiles } from './build/listOfflineFiles'

const pwaDisabled = process.env.VITE_DISABLE_PWA === 'true'

export default defineConfig({
  build: pwaDisabled
    ? {}
    : {
        rolldownOptions: {
          input: ['index.html', 'worker/service-worker.ts'],
          output: {
            // Existing installations update through /sw.js, so the worker keeps that address.
            entryFileNames: ({ name }) =>
              name === 'service-worker' ? 'sw.js' : 'assets/[name]-[hash].js',
          },
        },
      },
  plugins: lazyPlugins(() => [vue(), vueDevTools(), ...(pwaDisabled ? [] : [listOfflineFiles()])]),
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../../packages/app/src', import.meta.url)),
    },
  },
})
