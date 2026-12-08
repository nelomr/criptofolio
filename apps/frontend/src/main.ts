import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'

import './style.css'
import App from './App.vue'
import router from './router'
import { setupDependencyInjection } from '@/core/infrastructure/di'

// --- Bootstrap ---
async function bootstrap(): Promise<void> {
  const app = createApp(App)
  const pinia = createPinia()

  app.use(pinia)
  app.use(PiniaColada)
  app.use(router)

  // Initialize Composition Root (Dependency Injection).
  // Async because demo builds lazily import their in-memory adapters.
  await setupDependencyInjection(app, pinia)

  app.mount('#app')
}

void bootstrap()
