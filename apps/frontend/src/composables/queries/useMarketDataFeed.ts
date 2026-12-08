import { ref, inject, onScopeDispose } from 'vue';
import { useQuery } from '@pinia/colada';
import type { AssetPrice, GlobalMarketMetrics } from '@criptofolio/shared-types';
import { MARKET_DATA_PORT_KEY } from '@/core/injectionKeys';
import { GetMarketDataUseCase } from '@/core/application/use-cases/GetMarketDataUseCase';

// ── Global Singleton State ───────────────────────────────────────────────
// We keep a single SSE connection active across the app to prevent opening
// multiple connections if multiple components call this composable.
const latestPrices = ref<Map<string, AssetPrice>>(new Map());
let activeSubscribers = 0;
let globalUnsubscribe: (() => void) | null = null;

const onPrice = (price: AssetPrice) => {
  latestPrices.value = new Map(latestPrices.value).set(price.symbol, price);
};

/**
 * useMarketDataFeed — Composable for real-time market data consumption.
 *
 * Architectural rules followed:
 *  - Port via DI: `IMarketDataPort` is resolved through `MARKET_DATA_PORT_KEY`
 *    (provided by the Composition Root); no concrete adapter is instantiated here.
 *  - Shared singleton state: `latestPrices` is a global ref to share SSE data.
 *  - Ref-counting: connection is closed only when 0 components are using it.
 *  - Server state: globalMetrics are handled via Pinia Colada (useQuery).
 */
export function useMarketDataFeed() {
  // Resolve the port before touching the ref-count so a missing provider fails
  // loudly without leaking a phantom subscriber.
  const marketDataPort = inject(MARKET_DATA_PORT_KEY, undefined);
  if (!marketDataPort) {
    throw new Error('[DI] MARKET_DATA_PORT_KEY not provided to Vue app context');
  }
  const useCase = new GetMarketDataUseCase(marketDataPort);

  activeSubscribers++;

  if (activeSubscribers === 1 && !globalUnsubscribe) {
    globalUnsubscribe = useCase.subscribeToStream(onPrice);
  }

  // Clean up the SSE connection when the last component is destroyed
  onScopeDispose(() => {
    activeSubscribers--;
    if (activeSubscribers === 0 && globalUnsubscribe) {
      globalUnsubscribe();
      globalUnsubscribe = null;
    }
  });

  // ── Pinia Colada query for GlobalMarketMetrics ─────────────────────────
  // useQuery handles: caching, background refetch, loading/error states.
  // staleTime: 60 s — mirrors the CoinGecko polling interval on the backend.
  const {
    data: globalMetrics,
    isLoading: isGlobalLoading,
    error: globalError,
  } = useQuery<GlobalMarketMetrics>({
    key: ['market', 'global'],
    query: () => useCase.getGlobalMetrics(),
    staleTime: 60_000,
  });

  return {
    /** Map of symbol → latest AssetPrice from the SSE stream */
    latestPrices,
    /** Global market metrics (total market cap, Fear & Greed index, top assets) */
    globalMetrics,
    /** True while the global metrics query is loading */
    isGlobalLoading,
    /** Error from the global metrics query, if any */
    globalError,
  };
}
