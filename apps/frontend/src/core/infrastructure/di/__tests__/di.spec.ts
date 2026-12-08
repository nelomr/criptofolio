import { describe, it, expect, vi, afterEach } from 'vitest'
import { createApp, inject, type InjectionKey } from 'vue'
import { createPinia, type PiniaPlugin } from 'pinia'
import {
  PORTFOLIO_PORT_KEY,
  TAX_PORT_KEY,
  I18N_PORT_KEY,
  WALLET_PORT_KEY,
  CRYPTO_METRICS_PORT_KEY,
  SETTINGS_PORT_KEY,
  VAULT_PORT_KEY,
  ADVISOR_PORT_KEY,
  MARKET_DATA_PORT_KEY,
  DEMO_CONTROL_KEY,
} from '@/core/injectionKeys'
import { RestCryptoAdapter } from '@/core/infrastructure/adapters/RestCryptoAdapter'
import { RestTaxAdapter } from '@/core/infrastructure/adapters/RestTaxAdapter'
import { RestWalletAdapter } from '@/core/infrastructure/adapters/RestWalletAdapter'
import { RestCryptoMetricsAdapter } from '@/core/infrastructure/adapters/RestCryptoMetricsAdapter'
import { RestSettingsAdapter } from '@/core/infrastructure/adapters/RestSettingsAdapter'
import { RestVaultAdapter } from '@/core/infrastructure/adapters/RestVaultAdapter'
import { RestAdvisorAdapter } from '@/core/infrastructure/adapters/RestAdvisorAdapter'
import { BffMarketDataAdapter } from '@/core/infrastructure/adapters/BffMarketDataAdapter'
import { ReactiveI18nAdapter } from '@/core/infrastructure/i18n/ReactiveI18nAdapter'
import { setupDependencyInjection } from '../index'
import diSource from '../index.ts?raw'

// The demo barrel is lazily imported only when VITE_DEMO_MODE === 'true'.
const { demoPorts, createDemoPorts } = vi.hoisted(() => {
  const demoPorts = {
    portfolioPort: { tag: 'demo-portfolio' },
    taxPort: { tag: 'demo-tax' },
    walletPort: { tag: 'demo-wallet' },
    cryptoMetricsPort: { tag: 'demo-metrics' },
    settingsPort: { tag: 'demo-settings' },
    vaultPort: { tag: 'demo-vault' },
    advisorPort: { tag: 'demo-advisor' },
    marketDataPort: { tag: 'demo-market' },
    demoControl: { isDemo: true as const, reset: vi.fn() },
  }
  return { demoPorts, createDemoPorts: vi.fn((_i18n: unknown) => demoPorts) }
})
vi.mock('@/core/infrastructure/adapters/demo/index', () => ({ createDemoPorts }))

function setup() {
  const app = createApp({})
  const pinia = createPinia()
  app.use(pinia)
  const use = vi.spyOn(pinia, 'use')
  return { app, pinia, use }
}

function resolve<T>(app: ReturnType<typeof createApp>, key: InjectionKey<T>): T | undefined {
  return app.runWithContext(() => inject(key, undefined))
}

afterEach(() => {
  vi.unstubAllEnvs()
  createDemoPorts.mockClear()
})

describe('setupDependencyInjection — production mode (VITE_DEMO_MODE !== "true")', () => {
  it('is async and resolves to undefined', async () => {
    const { app, pinia } = setup()
    const result = setupDependencyInjection(app, pinia)
    expect(result).toBeInstanceOf(Promise)
    await expect(result).resolves.toBeUndefined()
  })

  it('provides the REST/BFF adapters for every port, including MARKET_DATA_PORT_KEY', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'false')
    const { app, pinia } = setup()
    await setupDependencyInjection(app, pinia)

    expect(resolve(app, PORTFOLIO_PORT_KEY)).toBeInstanceOf(RestCryptoAdapter)
    expect(resolve(app, TAX_PORT_KEY)).toBeInstanceOf(RestTaxAdapter)
    expect(resolve(app, WALLET_PORT_KEY)).toBeInstanceOf(RestWalletAdapter)
    expect(resolve(app, CRYPTO_METRICS_PORT_KEY)).toBeInstanceOf(RestCryptoMetricsAdapter)
    expect(resolve(app, SETTINGS_PORT_KEY)).toBeInstanceOf(RestSettingsAdapter)
    expect(resolve(app, VAULT_PORT_KEY)).toBeInstanceOf(RestVaultAdapter)
    expect(resolve(app, ADVISOR_PORT_KEY)).toBeInstanceOf(RestAdvisorAdapter)
    expect(resolve(app, MARKET_DATA_PORT_KEY)).toBeInstanceOf(BffMarketDataAdapter)
    expect(resolve(app, I18N_PORT_KEY)).toBeInstanceOf(ReactiveI18nAdapter)
  })

  it('does not provide DEMO_CONTROL_KEY nor load the demo barrel', async () => {
    const { app, pinia } = setup()
    await setupDependencyInjection(app, pinia)

    expect(resolve(app, DEMO_CONTROL_KEY)).toBeUndefined()
    expect(createDemoPorts).not.toHaveBeenCalled()
  })

  it('binds the injected ports into Pinia stores', async () => {
    const { app, pinia, use } = setup()
    await setupDependencyInjection(app, pinia)

    expect(use).toHaveBeenCalledTimes(1)
    const plugin = use.mock.calls[0][0] as PiniaPlugin
    const props = plugin({ app, pinia } as unknown as Parameters<PiniaPlugin>[0]) as Record<
      string,
      unknown
    >
    expect(props.$portfolioPort).toBe(resolve(app, PORTFOLIO_PORT_KEY))
    expect(props.$taxPort).toBe(resolve(app, TAX_PORT_KEY))
    expect(props.$walletPort).toBe(resolve(app, WALLET_PORT_KEY))
    expect(props.$cryptoMetricsPort).toBe(resolve(app, CRYPTO_METRICS_PORT_KEY))
  })
})

describe('setupDependencyInjection — demo mode (VITE_DEMO_MODE === "true")', () => {
  it('lazily loads the demo barrel and provides demo ports for every key', async () => {
    vi.stubEnv('VITE_DEMO_MODE', 'true')
    const eventSource = vi.fn()
    vi.stubGlobal('EventSource', eventSource)
    const { app, pinia } = setup()

    await setupDependencyInjection(app, pinia)

    expect(createDemoPorts).toHaveBeenCalledTimes(1)
    const [i18nArg] = createDemoPorts.mock.calls[0] as unknown as [unknown]
    expect(i18nArg).toBeInstanceOf(ReactiveI18nAdapter)
    expect(resolve(app, I18N_PORT_KEY)).toBe(i18nArg)

    expect(resolve(app, PORTFOLIO_PORT_KEY)).toBe(demoPorts.portfolioPort)
    expect(resolve(app, TAX_PORT_KEY)).toBe(demoPorts.taxPort)
    expect(resolve(app, WALLET_PORT_KEY)).toBe(demoPorts.walletPort)
    expect(resolve(app, CRYPTO_METRICS_PORT_KEY)).toBe(demoPorts.cryptoMetricsPort)
    expect(resolve(app, SETTINGS_PORT_KEY)).toBe(demoPorts.settingsPort)
    expect(resolve(app, VAULT_PORT_KEY)).toBe(demoPorts.vaultPort)
    expect(resolve(app, ADVISOR_PORT_KEY)).toBe(demoPorts.advisorPort)
    expect(resolve(app, MARKET_DATA_PORT_KEY)).toBe(demoPorts.marketDataPort)
    expect(resolve(app, DEMO_CONTROL_KEY)).toBe(demoPorts.demoControl)

    // No backend adapter was instantiated (no SSE connection opened).
    expect(eventSource).not.toHaveBeenCalled()
    vi.unstubAllGlobals()
  })
})

describe('setupDependencyInjection — runtime injection validation', () => {
  const missingPortCases = [
    {
      name: 'PORTFOLIO_PORT_KEY',
      provideKeys: [] as InjectionKey<unknown>[],
      expectedError: '[DI] PORTFOLIO_PORT_KEY not provided to Vue app context',
    },
    {
      name: 'TAX_PORT_KEY',
      provideKeys: [PORTFOLIO_PORT_KEY] as InjectionKey<unknown>[],
      expectedError: '[DI] TAX_PORT_KEY not provided to Vue app context',
    },
    {
      name: 'WALLET_PORT_KEY',
      provideKeys: [PORTFOLIO_PORT_KEY, TAX_PORT_KEY] as InjectionKey<unknown>[],
      expectedError: '[DI] WALLET_PORT_KEY not provided to Vue app context',
    },
    {
      name: 'CRYPTO_METRICS_PORT_KEY',
      provideKeys: [
        PORTFOLIO_PORT_KEY,
        TAX_PORT_KEY,
        WALLET_PORT_KEY,
      ] as InjectionKey<unknown>[],
      expectedError: '[DI] CRYPTO_METRICS_PORT_KEY not provided to Vue app context',
    },
  ]

  it.each(missingPortCases)(
    'throws an explicit Error when $name is missing from Vue app context during Pinia binding',
    async ({ provideKeys, expectedError }) => {
      const { app, pinia, use } = setup()
      await setupDependencyInjection(app, pinia)

      const plugin = use.mock.calls[0][0] as PiniaPlugin
      const incompleteApp = createApp({})
      incompleteApp.config.warnHandler = () => {}

      for (const key of provideKeys) {
        incompleteApp.provide(key, { stub: true })
      }

      expect(() =>
        plugin({ app: incompleteApp, pinia } as unknown as Parameters<PiniaPlugin>[0]),
      ).toThrowError(expectedError)
    },
  )
})

describe('setupDependencyInjection — bundle isolation (source)', () => {
  it('never statically imports the demo adapters', () => {
    expect(diSource).not.toMatch(/^\s*import\s[^(]*adapters\/demo/m)
  })

  it('gates the dynamic demo import behind the static VITE_DEMO_MODE check', () => {
    expect(diSource).toMatch(/import\.meta\.env\.VITE_DEMO_MODE\s*===\s*["']true["']/)
    expect(diSource).toMatch(/await\s+import\(\s*["'][^"']*adapters\/demo/)
  })
})
