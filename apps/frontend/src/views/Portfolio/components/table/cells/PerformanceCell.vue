<script setup lang="ts">
/**
 * PerformanceCell — Unrealized PnL and ROI badge with in-place HoldingBasisTrust states.
 */

import { computed } from 'vue'
import { Badge } from '@/components/ui/badge'
import { formatCurrency, formatPercent } from '@/composables/useFormatters'
import { useI18n } from '@/composables/useI18n'
import type { CryptoAssetEntity } from '@/core/domain/models/PortfolioEntities'

const props = defineProps<{ row: CryptoAssetEntity }>()

const { t } = useI18n()

const trust = computed(() => props.row.basisTrust)
const pnlRaw = computed<number | null>(() => props.row.unrealizedPnlFiat ?? props.row.pnlFiat ?? null)
const basis = computed<number | null>(() => props.row.costBasisFiat)
const isUntrusted = computed(
  () => trust.value.kind === 'UNTRUSTED' || pnlRaw.value === null || basis.value === null,
)
const pct = computed<number | null>(() => {
  if (isUntrusted.value || pnlRaw.value === null || basis.value === null) return null
  return basis.value > 0 ? (pnlRaw.value / basis.value) * 100 : 0
})

const tClass = computed(() =>
  (pct.value ?? 0) >= 0 ? 'bg-profit/10 text-profit' : 'bg-loss/10 text-loss',
)
</script>

<template>
  <div class="flex flex-col items-end gap-1">
    <template v-if="isUntrusted">
      <span
        data-testid="performance-withheld"
        class="font-mono font-bold text-xs tabular-nums text-muted-foreground"
      >
        —
      </span>
      <span
        data-testid="performance-trust-badge"
        class="inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[9px] font-semibold uppercase tracking-wider tabular-nums"
        :title="
          trust.kind === 'UNTRUSTED'
            ? t('portfolio.basis_trust.untrusted_tooltip', { count: String(trust.excludedLotCount) })
            : undefined
        "
      >
        {{ t('portfolio.basis_trust.untrusted_badge') }}
      </span>
    </template>

    <template v-else>
      <span class="font-mono font-bold text-xs tabular-nums">
        {{ formatCurrency(pnlRaw, props.row.currency) }}
      </span>
      <Badge
        variant="secondary"
        :class="['font-mono text-[9px] font-black tracking-widest border-none px-1.5 py-0 tabular-nums', tClass]"
      >
        {{ formatPercent(pct) }}
      </Badge>
      <span
        v-if="trust.kind === 'PARTIAL'"
        data-testid="performance-trust-badge"
        class="inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[9px] font-semibold tracking-wider tabular-nums"
        :title="t('portfolio.basis_trust.partial_tooltip', { count: String(trust.excludedLotCount) })"
      >
        {{ t('portfolio.basis_trust.partial_badge', { count: String(trust.excludedLotCount) }) }}
      </span>
    </template>
  </div>
</template>

