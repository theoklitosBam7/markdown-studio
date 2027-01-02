import { createMarkdownStudioApp, registerPwaServiceWorker } from '@markdown-studio/app'

if (import.meta.env.PROD && import.meta.env.VITE_DISABLE_PWA !== 'true') {
  registerPwaServiceWorker()
}

createMarkdownStudioApp().mount('#app')
