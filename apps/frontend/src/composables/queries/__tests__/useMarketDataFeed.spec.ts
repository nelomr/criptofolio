import { describe, it, expect, vi, afterEach } from 'vitest'
import { createApp, effectScope, type EffectScope } from 'vue'
import { createPinia } from 'pinia'
import { PiniaColada } from '@pinia/colada'
import type { AssetPrice, GlobalMarketMetrics } from '@criptofolio/shared-types'
import { MARKET_DATA_PORT_KEY } from '@/core/injectionKeys'
import type { IMarketDataPort } from '@/core/domain/ports/IMarketDataPort'
import { useMarketDataFeed } from '../useMarketDataFeed'
import feedSource from '../useMarketDataFeed.ts?raw'

const globalMetrics = { totalMarketCap: 1 } as unknown as GlobalMarketMetrics

function createPort() {
  let emit: ((price: AssetPrice) => void) | undefined
  const unsubscribe = vi.fn()
  const subscribeToStream = vi
    .fn<IMarketDataPort['subscribeToStream']>()
    .mockImplementation((onPrice) => {
      emit = onPrice
      return unsubscribe
    })
  const getGlobalMetrics = vi
    .fn<IMarketDataPort['getGlobalMetrics']>()
    .mockResolvedValue(globalMetrics)
  const port: IMarketDataPort = { subscribeToStream, getGlobalMetrics }
  return { port, subscribeToStream, getGlobalMetrics, unsubscribe, emit: (p: AssetPrice) => emit?.(p) }
}

function setup(provide = true) {
  const app = createApp({})
  app.use(createPinia())
  app.use(PiniaColada)
  const mocks = createPort()
  if (provide) app.provide(MARKET_DATA_PORT_KEY, mocks.port)
  return { app, ...mocks }
}

const scopes: EffectScope[] = []

function run(app: ReturnType<typeof createApp>) {
  const scope = effectScope()
  scopes.push(scope)
  let feed: ReturnType<typeof useMarketDataFeed> | undefined
  app.runWithContext(() => {
    scope.run(() => {
      feed = useMarketDataFeed()
    })
  })
  return { scope, feed: feed! }
}

afterEach(() => {
  // Dispose any leftover scopes so the module-level ref-count returns to 0.
  while (scopes.length) scopes.pop()!.stop()
})

describe('useMarketDataFeed — MARKET_DATA_PORT_KEY injection', () => {
  it('does not instantiate BffMarketDataAdapter directly', () => {
    expect(feedSource).not.toMatch(/new\s+BffMarketDataAdapter/)
    expect(feedSource).not.toMatch(/import\s+\{[^}]*BffMarketDataAdapter/)
  })

  it('subscribes to the stream and reads global metrics through the injected port', async () => {
    const { app, subscribeToStream, getGlobalMetrics, emit } = setup()

    const { feed } = run(app)

    expect(subscribeToStream).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(feed.globalMetrics.value).toEqual(globalMetrics))
    expect(getGlobalMetrics).toHaveBeenCalledTimes(1)

    const price = { symbol: 'BTC', price: '100' } as unknown as AssetPrice
    emit(price)
    expect(feed.latestPrices.value.get('BTC')).toEqual(price)
  })

  it('shares a single subscription and cleans it up when the last consumer disposes', () => {
    const { app, subscribeToStream, unsubscribe } = setup()

    const a = run(app)
    const b = run(app)
    expect(subscribeToStream).toHaveBeenCalledTimes(1)

    a.scope.stop()
    expect(unsubscribe).not.toHaveBeenCalled()
    b.scope.stop()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('throws a descriptive error naming MARKET_DATA_PORT_KEY when the port is missing', () => {
    const { app, subscribeToStream } = setup(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(() => run(app)).toThrowError(/MARKET_DATA_PORT_KEY/)
    expect(subscribeToStream).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
