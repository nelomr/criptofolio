import { describe, it, expect, vi, afterEach } from 'vitest'
import { createRouter, createMemoryHistory, type RouteRecordRaw } from 'vue-router'
import { defineComponent, h } from 'vue'
import viteConfigSource from '../../../vite.config.ts?raw'
import packageJsonSource from '../../../package.json?raw'

const Stub = defineComponent({ render: () => h('div') })

/** Same route table as the app router, with lazy views swapped for a stub. */
async function createTestRouter() {
  const { default: appRouter } = await import('../index')
  const routes = appRouter.options.routes.map((r) =>
    'component' in r && r.component ? { ...r, component: Stub } : r,
  ) as RouteRecordRaw[]
  return createRouter({ history: createMemoryHistory(), routes })
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('router — configurable base path', () => {
  it('initialises HTML5 history from import.meta.env.BASE_URL (root)', async () => {
    const { default: router } = await import('../index')
    // createWebHistory normalises "/" to an empty base.
    expect(router.options.history.base).toBe('')
  })

  it('initialises HTML5 history under a subpath such as /criptofolio/', async () => {
    vi.stubEnv('BASE_URL', '/criptofolio/')
    vi.resetModules()
    const { default: router } = await import('../index')
    expect(router.options.history.base).toBe('/criptofolio')
  })
})

describe('router — SPA 404 fallback & catch-all', () => {
  it('resolves deep links preserving query and hash', async () => {
    const router = await createTestRouter()

    await router.push('/tax?tab=report#vault-credentials')
    expect(router.currentRoute.value.name).toBe('taxReport')
    expect(router.currentRoute.value.query).toEqual({ tab: 'report' })
    expect(router.currentRoute.value.hash).toBe('#vault-credentials')

    await router.push('/settings#vault-credentials')
    expect(router.currentRoute.value.name).toBe('settings')
    expect(router.currentRoute.value.hash).toBe('#vault-credentials')

    await router.push('/?tab=metrics')
    expect(router.currentRoute.value.name).toBe('portfolio')
    expect(router.currentRoute.value.query).toEqual({ tab: 'metrics' })
  })

  it('redirects unknown paths to the portfolio without looping', async () => {
    const router = await createTestRouter()
    const afterEach = vi.fn()
    router.afterEach(afterEach)
    const warn = vi.spyOn(console, 'warn')

    await router.push('/unknown/deep/path')

    expect(router.currentRoute.value.name).toBe('portfolio')
    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.redirectedFrom?.path).toBe('/unknown/deep/path')
    expect(afterEach).toHaveBeenCalledTimes(1)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('keeps protocol-relative paths ("//evil.com") inside the app', async () => {
    const router = await createTestRouter()
    const before = window.location.href

    await router.push('//evil.com')

    expect(router.currentRoute.value.name).toBe('portfolio')
    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.fullPath.startsWith('/')).toBe(true)
    expect(router.currentRoute.value.fullPath).not.toContain('evil.com')
    expect(window.location.href).toBe(before)
  })

  it('keeps the catch-all redirect static (no external/user-controlled target)', async () => {
    const { default: router } = await import('../index')
    const catchAll = router.options.routes.find((r) => r.path === '/:pathMatch(.*)*')
    expect(catchAll).toBeDefined()
    expect(typeof catchAll?.redirect).toBe('object')
    expect(catchAll?.redirect).toMatchObject({ name: 'portfolio' })
  })
})

describe('build — base path & demo 404.html', () => {
  it('reads the Vite base from VITE_BASE_PATH with "/" default', () => {
    expect(viteConfigSource).toMatch(/base:\s*process\.env\.VITE_BASE_PATH\s*\|\|\s*['"]\/['"]/)
  })

  it('copies index.html to 404.html in demo builds only', () => {
    expect(viteConfigSource).toMatch(/closeBundle/)
    expect(viteConfigSource).toMatch(/404\.html/)
    expect(viteConfigSource).toMatch(/process\.env\.VITE_DEMO_MODE\s*===\s*['"]true['"]/)
  })

  it('exposes a build:demo script targeting /criptofolio/', () => {
    const pkg = JSON.parse(packageJsonSource) as { scripts: Record<string, string> }
    expect(pkg.scripts['build:demo']).toMatch(/VITE_DEMO_MODE=true/)
    expect(pkg.scripts['build:demo']).toMatch(/\/criptofolio\//)
    expect(pkg.scripts['build:demo']).toMatch(/vite build/)
  })
})
