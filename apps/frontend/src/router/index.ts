import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'portfolio',
      component: () => import('@/views/Portfolio/PortfolioView.vue'),
    },
    {
      path: '/tax',
      name: 'taxReport',
      component: () => import('@/views/TaxReport/TaxReportView.vue'),
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/Settings/SettingsView.vue'),
    },
    {
      // SPA fallback (GitHub Pages serves 404.html = index.html for deep links).
      // Static, in-app target: unknown paths — including protocol-relative
      // ones such as `//evil.com` — land on the portfolio. Explicit empty params
      // avoid leaking `pathMatch` into the named target; query/hash are kept.
      path: '/:pathMatch(.*)*',
      redirect: { name: 'portfolio', params: {} },
    },
  ],
})

export default router
