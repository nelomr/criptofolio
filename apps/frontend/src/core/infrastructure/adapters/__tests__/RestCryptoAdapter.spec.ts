/**
 * RestCryptoAdapter.getTokenHistory() — anti-corruption boundary.
 *
 * A payload carrying the retired FULL|PARTIAL|EMPTY status vocabulary must fail the parse and
 * notify the errorBus, exactly like any other malformed backend response. This is the scenario
 * task 11.1 asks for: rejection with an observable errorBus emission, not merely a failed
 * safeParse in isolation.
 */
import { describe, it, expect, vi } from 'vitest'
import { RestCryptoAdapter } from '../RestCryptoAdapter'
import { errorBus } from '@/core/infrastructure/errors/errorBus'

vi.mock('../../http/BffClient', () => {
  return {
    bffClient: {
      api: {
        portfolio: {
          summary: {
            $get: vi.fn(),
          },
          token: {
            ':symbol': {
              history: {
                $get: vi.fn(),
              },
            },
          },
        },
      },
    },
  }
})

describe('RestCryptoAdapter.getTokenHistory() — stale status vocabulary', () => {
  it('rejects a lot carrying the retired FULL status and notifies the errorBus', async () => {
    const { bffClient } = await import('../../http/BffClient')
    // @ts-expect-error mocked shape
    bffClient.api.portfolio.token[':symbol'].history.$get.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          lots: [
            {
              id: 'lot-1',
              symbol: 'XRP',
              date: '2024-01-01',
              exchange: 'Kraken',
              original_qty: 100,
              remaining_qty: 100,
              unit_cost: 1.5,
              total_cost: 150,
              status: 'FULL',
            },
          ],
          history: {},
        }),
    })

    const errorListener = vi.fn()
    errorBus.on('validation-error', errorListener)

    const adapter = new RestCryptoAdapter()
    await expect(adapter.getTokenHistory('XRP')).rejects.toThrow()
    expect(errorListener).toHaveBeenCalledTimes(1)

    errorBus.off('validation-error', errorListener)
  })

  it('accepts the canonical OPEN status and preserves a null sale price', async () => {
    const { bffClient } = await import('../../http/BffClient')
    // @ts-expect-error mocked shape
    bffClient.api.portfolio.token[':symbol'].history.$get.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          lots: [
            {
              id: 'lot-1',
              symbol: 'XRP',
              date: '2024-01-01',
              exchange: 'Kraken',
              original_qty: 100,
              remaining_qty: 100,
              unit_cost: 1.5,
              total_cost: 150,
              status: 'OPEN',
            },
          ],
          history: {
            'lot-1': [
              {
                id: 'evt-1',
                disposal_date: '2024-06-01',
                amount_from_lot: 1,
                sale_price: null,
                gain_loss: null,
                is_taxable: false,
                operation_type: 'FEE',
                quality_flag: 'MISSING_PRICE',
              },
            ],
          },
        }),
    })

    const adapter = new RestCryptoAdapter()
    const result = await adapter.getTokenHistory('XRP')

    expect(result.lots[0].status).toBe('OPEN')
    expect(result.history['lot-1'][0].salePrice).toBeNull()
    expect(result.history['lot-1'][0].disposalType).toBe('FEE')
  })
})

describe('RestCryptoAdapter.getSummary() — cost-basis trust & ROI without equity-minus-PnL math', () => {
  it('computes ROI directly from backend totalCostBasisFiat on a partial portfolio instead of totalEquity - unrealizedPnl', async () => {
    const { bffClient } = await import('../../http/BffClient')
    // 1 clean BTC @ 50,000 + 1 MISSING_PRICE BTC at live price 60,000 ->
    // totalEquity = 120,000, trusted cost basis = 50,000, trusted unrealized PnL = 10,000 -> ROI = 20%
    // (Broken totalEquity - pnl would yield 110,000 basis and 9.09% ROI.)
    // @ts-expect-error mocked shape
    bffClient.api.portfolio.summary.$get.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          metrics: {
            total_equity_fiat: '120000.00',
            total_cost_basis_fiat: '50000.00',
            total_realized_pnl_fiat: '0.00',
            total_unrealized_pnl_fiat: '10000.00',
            total_pnl_fiat: '10000.00',
            excluded_flagged_lots: 1,
            currency: 'EUR',
            rates_incomplete: false,
            prices_incomplete: false,
          },
          holdings: [
            {
              id: 'asset-btc',
              symbol: 'BTC',
              amount: '2',
              trusted_amount: '1',
              trusted_value_fiat: '60000.00',
              avg_price_fiat: '50000.00',
              current_value_fiat: '120000.00',
              cost_basis_fiat: '50000.00',
              unrealized_pnl_fiat: '10000.00',
              currency: 'EUR',
              portfolio_locations: ['Kraken'],
              cost_basis: { kind: 'NATIVE', amount: '50000.00', currency: 'EUR' },
              basis_trust: {
                kind: 'PARTIAL',
                excludedLotCount: 1,
                flags: ['MISSING_PRICE'],
              },
            },
          ],
        }),
    })

    const adapter = new RestCryptoAdapter()
    const summary = await adapter.getSummary('EUR')

    expect(summary.metrics.totalEquityFiat).toBe(120000)
    expect(summary.metrics.totalCostBasisFiat).toBe(50000)
    expect(summary.metrics.totalUnrealizedPnlFiat).toBe(10000)
    expect(summary.metrics.roiPercentage).toBeCloseTo(20, 4)
    expect(summary.metrics.excludedFlaggedLots).toBe(1)
    expect(summary.holdings[0].basisTrust).toEqual({
      kind: 'PARTIAL',
      excludedLotCount: 1,
      flags: ['MISSING_PRICE'],
    })
  })

  it('withholds ROI as null and preserves null basis/PnL when all open lots are untrusted', async () => {
    const { bffClient } = await import('../../http/BffClient')
    // @ts-expect-error mocked shape
    bffClient.api.portfolio.summary.$get.mockResolvedValueOnce({
      ok: true,
      json: () =>
        Promise.resolve({
          metrics: {
            total_equity_fiat: '250.00',
            total_cost_basis_fiat: null,
            total_realized_pnl_fiat: '0.00',
            total_unrealized_pnl_fiat: null,
            total_pnl_fiat: null,
            excluded_flagged_lots: 1,
            currency: 'EUR',
            rates_incomplete: false,
            prices_incomplete: false,
          },
          holdings: [
            {
              id: 'asset-hbar',
              symbol: 'HBAR',
              amount: '1250',
              trusted_amount: '0',
              trusted_value_fiat: null,
              avg_price_fiat: null,
              current_value_fiat: '250.00',
              cost_basis_fiat: null,
              unrealized_pnl_fiat: null,
              currency: 'EUR',
              portfolio_locations: ['Ledger'],
              cost_basis: null,
              basis_trust: {
                kind: 'UNTRUSTED',
                excludedLotCount: 1,
                flags: ['MISSING_PRICE'],
              },
            },
          ],
        }),
    })

    const adapter = new RestCryptoAdapter()
    const summary = await adapter.getSummary('EUR')

    expect(summary.metrics.totalEquityFiat).toBe(250)
    expect(summary.metrics.totalCostBasisFiat).toBeNull()
    expect(summary.metrics.totalUnrealizedPnlFiat).toBeNull()
    expect(summary.metrics.totalPnlFiat).toBeNull()
    expect(summary.metrics.roiPercentage).toBeNull()
    expect(summary.metrics.isBullish).toBe(false)
    expect(summary.metrics.excludedFlaggedLots).toBe(1)
    expect(summary.holdings[0].costBasis).toBeNull()
    expect(summary.holdings[0].basisTrust.kind).toBe('UNTRUSTED')
  })
})
