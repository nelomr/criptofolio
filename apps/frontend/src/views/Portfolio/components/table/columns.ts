import { h } from 'vue'
import { ChevronDown, ChevronRight } from 'lucide-vue-next'
import { formatCurrency } from '@/composables/useFormatters'
import type { CellContext } from '@tanstack/vue-table'
import type { HoldingEntity } from '@/core/domain/models/PortfolioEntities'

import AssetCell from './cells/AssetCell.vue'
import CostBasisCell from './cells/CostBasisCell.vue'
import PerformanceCell from './cells/PerformanceCell.vue'
import LocationsCell from './cells/LocationsCell.vue'

export const createColumns = (
  onExpand: (symbol: string) => void,
  isLoading: boolean,
  t: (key: string, params?: Record<string, string>) => string
) => [
  {
    id: 'expander',
    header: () => null,
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => {
      return h('button', {
        onClick: (e: Event) => {
          e.stopPropagation()
          row.toggleExpanded()
        },
        class: "p-2 rounded-md transition-colors w-full h-full flex justify-center items-center group"
      }, [
        row.getIsExpanded() 
          ? h(ChevronDown, { class: "w-4 h-4 text-primary" })
          : h(ChevronRight, { class: "w-4 h-4 text-muted-foreground/30 group-hover:text-primary transition-colors" })
      ])
    },
    size: 48,
  },
  {
    accessorKey: 'symbol',
    header: t('table.asset'),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => h(AssetCell, { 
      symbol: row.original.symbol, 
      onExpand 
    }),
    size: 200,
  },
  {
    id: 'balance',
    header: () => h('div', { class: "text-right" }, t('table.balance')),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => {
       const amount = row.original.amount || 0
       return h('div', { class: "text-right font-mono font-bold text-xs" }, amount.toFixed(4))
    }
  },
  {
    id: 'avg_cost',
    header: () => h('div', { class: "text-right" }, t('table.avg_cost')),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => {
      const trust = row.original.basisTrust
      const avg = row.original.avgPriceFiat
      if (trust.kind === 'UNTRUSTED' || avg === null) {
        return h('div', { class: 'flex flex-col items-end gap-0.5' }, [
          h(
            'span',
            {
              'data-testid': 'avg-cost-withheld',
              class: 'font-mono text-muted-foreground text-xs tabular-nums',
            },
            '—',
          ),
          h(
            'span',
            {
              'data-testid': 'avg-cost-trust-badge',
              class:
                'inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[9px] font-semibold uppercase tracking-wider tabular-nums',
              title:
                trust.kind === 'UNTRUSTED'
                  ? t('portfolio.basis_trust.untrusted_tooltip', {
                      count: String(trust.excludedLotCount),
                    })
                  : undefined,
            },
            t('portfolio.basis_trust.untrusted_badge'),
          ),
        ])
      }

      const cost = formatCurrency(avg, row.original.currency)
      if (trust.kind === 'PARTIAL') {
        const count = String(trust.excludedLotCount)
        return h('div', { class: 'flex flex-col items-end gap-0.5' }, [
          h('span', { class: 'font-mono text-muted-foreground text-xs tabular-nums' }, cost),
          h(
            'span',
            {
              'data-testid': 'avg-cost-trust-badge',
              class:
                'inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[9px] font-semibold tracking-wider tabular-nums',
              title: t('portfolio.basis_trust.partial_tooltip', { count }),
            },
            t('portfolio.basis_trust.partial_badge', { count }),
          ),
        ])
      }

      return h('div', { class: 'text-right font-mono text-muted-foreground text-xs tabular-nums' }, cost)
    }
  },
  {
    id: 'cost_basis',
    header: () => h('div', { class: "text-right" }, t('table.cost_basis')),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) =>
      h(CostBasisCell, { costBasis: row.original.costBasis, basisTrust: row.original.basisTrust })
  },
  {
    accessorKey: 'currentValueFiat',
    header: () => h('div', { class: "text-right" }, t('table.market_value')),
    cell: ({ getValue, row }: CellContext<HoldingEntity, unknown>) => {
        const val = (getValue() as number) || 0
        return h('div', { class: "text-right font-mono font-black text-sm tracking-tighter tabular-nums" }, formatCurrency(val, row.original.currency))
    },
  },
  {
    id: 'performance',
    header: () => h('div', { class: "text-right" }, t('table.performance')),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => h(PerformanceCell, { row: row.original })
  },
  {
    id: 'locations',
    header: () => h('div', { class: "text-right" }, t('table.locations')),
    cell: ({ row }: CellContext<HoldingEntity, unknown>) => h(LocationsCell, { row: row.original, isLoading })
  }
]
