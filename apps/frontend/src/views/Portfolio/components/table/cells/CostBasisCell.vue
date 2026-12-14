<script setup lang="ts">
/**
 * A cost basis and the outcome of expressing it in the display currency.
 *
 * The unconvertible arm shows the real number in the currency it is actually denominated in, marked
 * as such. A blank, a dash or a zero would each be indistinguishable from a genuine figure of that
 * shape — and a zero cost basis reads as a 100% gain.
 *
 * When `basisTrust.kind === 'UNTRUSTED'` (or `costBasis === null`), cost basis is withheld as `—`
 * paired with a compact warning badge. When `PARTIAL`, the matched trusted-lot basis is shown with
 * a compact warning badge noting the excluded flagged lot count.
 */

import { computed } from 'vue'
import { useI18n } from '@/composables/useI18n'
import type { ConvertedAmount, HoldingBasisTrust } from '@criptofolio/shared-types'
import { describeConvertedAmount } from '@/composables/useConvertedAmountDisplay'

const props = defineProps<{
  costBasis: ConvertedAmount | null
  basisTrust?: HoldingBasisTrust
}>()

const { t } = useI18n()

const trust = computed<HoldingBasisTrust>(() => props.basisTrust ?? { kind: 'TRUSTED' })
const isUntrusted = computed(() => trust.value.kind === 'UNTRUSTED' || props.costBasis === null)
const display = computed(() => (props.costBasis ? describeConvertedAmount(props.costBasis) : null))
</script>

<template>
  <div class="flex flex-col items-end gap-0.5">
    <template v-if="isUntrusted">
      <span
        data-testid="cost-basis-withheld"
        class="font-mono text-xs tabular-nums text-muted-foreground"
      >
        —
      </span>
      <span
        data-testid="cost-basis-trust-badge"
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

    <template v-else-if="display">
      <span
        class="font-mono text-xs tabular-nums"
        :class="display.kind === 'UNCONVERTIBLE' ? 'text-warning' : 'text-muted-foreground'"
      >
        {{ display.text }}
      </span>

      <span
        v-if="display.kind === 'UNCONVERTIBLE'"
        data-testid="cost-basis-unconverted"
        class="text-[9px] font-black uppercase tracking-widest text-warning"
      >
        {{ t('portfolio.conversion.unconverted') }}
      </span>

      <span
        v-else-if="display.kind === 'CONVERTED'"
        data-testid="cost-basis-rate"
        class="font-mono text-[9px] tabular-nums text-muted-2"
      >
        {{ display.rate }} · {{ display.rateDate }}
      </span>

      <span
        v-if="trust.kind === 'PARTIAL'"
        data-testid="cost-basis-trust-badge"
        class="inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[9px] font-semibold tracking-wider tabular-nums"
        :title="t('portfolio.basis_trust.partial_tooltip', { count: String(trust.excludedLotCount) })"
      >
        {{ t('portfolio.basis_trust.partial_badge', { count: String(trust.excludedLotCount) }) }}
      </span>
    </template>
  </div>
</template>
