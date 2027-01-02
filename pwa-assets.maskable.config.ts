import { defineConfig } from '@vite-pwa/assets-generator/config'

export default defineConfig({
  images: ['apps/web/public/logo-maskable.svg'],
  preset: {
    apple: { padding: 0, sizes: [180] },
    maskable: { padding: 0, sizes: [512] },
    transparent: { sizes: [] },
  },
})
