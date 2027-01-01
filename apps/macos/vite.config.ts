import vue from '@vitejs/plugin-vue'
import { createRequire } from 'node:module'
import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite-plus'

const desktopPackage = createRequire(import.meta.url)('./package.json')
const resources = fileURLToPath(new URL('./dist/resources', import.meta.url))
// macOS 15 has at least this WebKit.
const target = 'safari18'

export default defineConfig(({ mode }) =>
  mode === 'bridge'
    ? {
        build: {
          emptyOutDir: false,
          lib: {
            entry: fileURLToPath(new URL('./src/bridge.ts', import.meta.url)),
            fileName: () => 'bridge.js',
            formats: ['iife'],
            name: 'bridge',
          },
          outDir: resources,
          target,
        },
      }
    : {
        base: './',
        build: {
          emptyOutDir: true,
          outDir: `${resources}/renderer`,
          reportCompressedSize: false,
          target,
        },
        define: {
          __APP_VERSION__: JSON.stringify(desktopPackage.version),
        },
        plugins: [vue()],
        resolve: {
          alias: {
            '@': fileURLToPath(new URL('../../packages/app/src', import.meta.url)),
          },
        },
      },
)
