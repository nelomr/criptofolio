<script setup lang="ts">
/**
 * TokenSummaryCards — Summary KPI cards inside the Asset Details Modal.
 * Mirrors Level 1 HoldingBasisTrust states in-place on Cost Basis and Unrealized PnL cards.
 */

import { computed } from "vue";
import { Wallet, Coins, TrendingDown, TrendingUp } from "lucide-vue-next";
import { formatCurrency, formatNumber } from "@/composables/useFormatters";
import type { CryptoAssetEntity } from "@/core/domain/models/PortfolioEntities";
import { useI18n } from "@/composables/useI18n";

const { t } = useI18n();

const props = defineProps<{
  holding: CryptoAssetEntity;
}>();

const isCostBasisWithheld = computed(
  () => props.holding.basisTrust.kind === "UNTRUSTED" || props.holding.costBasisFiat === null,
);

const isPnlWithheld = computed(
  () => props.holding.basisTrust.kind === "UNTRUSTED" || props.holding.unrealizedPnlFiat === null,
);

const pnlValueClass = computed(() => {
  if (isPnlWithheld.value || props.holding.unrealizedPnlFiat === null) {
    return "text-muted-foreground";
  }
  return props.holding.unrealizedPnlFiat >= 0 ? "text-profit" : "text-loss";
});

const pnlGlowClass = computed(() => {
  if (isPnlWithheld.value || props.holding.unrealizedPnlFiat === null) return "";
  return props.holding.unrealizedPnlFiat >= 0 ? "bg-profit" : "bg-loss";
});
</script>

<template>
  <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
    <!-- Balance -->
    <div class="bg-card border border-border/20 shadow-soft rounded-xl p-4 hover:shadow-card transition-all duration-300">
      <div class="flex items-center gap-2 mb-2">
        <Wallet class="w-4 h-4 text-muted-foreground" />
        <span class="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{{ t('token.balance') }}</span>
      </div>
      <div class="text-2xl font-mono tabular-nums text-foreground">{{ formatNumber(holding.amount) }}</div>
    </div>

    <!-- Valor Actual (full equity across all open lots) -->
    <div class="bg-card border border-border/20 shadow-soft rounded-xl p-4 hover:shadow-card transition-all duration-300">
      <div class="flex items-center gap-2 mb-2">
        <Coins class="w-4 h-4 text-muted-foreground" />
        <span class="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{{ t('token.current_value') }}</span>
      </div>
      <div class="text-2xl font-mono tabular-nums text-foreground">{{ formatCurrency(holding.currentValueFiat, holding.currency) }}</div>
    </div>

    <!-- Coste de Adquisición -->
    <div class="bg-card border border-border/20 shadow-soft rounded-xl p-4 hover:shadow-card transition-all duration-300">
      <div class="flex items-center gap-2 mb-2">
        <TrendingDown class="w-4 h-4 text-muted-foreground" />
        <span class="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{{ t('token.base_cost') }}</span>
      </div>
      <div
        data-testid="summary-cost-basis-value"
        class="text-2xl font-mono tabular-nums"
        :class="isCostBasisWithheld ? 'text-muted-foreground' : 'text-foreground'"
      >
        {{ isCostBasisWithheld ? '—' : formatCurrency(holding.costBasisFiat, holding.currency) }}
      </div>
      <span
        v-if="holding.basisTrust.kind === 'PARTIAL'"
        data-testid="summary-cost-basis-trust-badge"
        class="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[10px] font-semibold tabular-nums"
        :title="t('portfolio.basis_trust.partial_tooltip', { count: String(holding.basisTrust.excludedLotCount) })"
      >
        {{ t('portfolio.basis_trust.partial_badge', { count: String(holding.basisTrust.excludedLotCount) }) }}
      </span>
      <span
        v-else-if="holding.basisTrust.kind === 'UNTRUSTED'"
        data-testid="summary-cost-basis-trust-badge"
        class="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[10px] font-semibold uppercase tracking-wider tabular-nums"
        :title="t('portfolio.basis_trust.untrusted_tooltip', { count: String(holding.basisTrust.excludedLotCount) })"
      >
        {{ t('portfolio.basis_trust.untrusted_badge') }}
      </span>
    </div>

    <!-- PnL Latente -->
    <div class="bg-card border border-border/20 shadow-soft rounded-xl p-4 relative overflow-hidden group hover:shadow-card transition-all duration-300">
      <!-- Glow effect (only when PnL is trusted/known) -->
      <div
        v-if="pnlGlowClass"
        class="absolute inset-0 opacity-5 transition-opacity duration-500 group-hover:opacity-10"
        :class="pnlGlowClass"
      ></div>

      <div class="relative z-10">
        <div class="flex items-center gap-2 mb-2">
          <TrendingUp class="w-4 h-4 text-muted-foreground" />
          <span class="text-xs font-semibold text-muted-foreground uppercase tracking-widest">{{ t('token.unrealized_pnl') }}</span>
        </div>
        <div
          data-testid="summary-pnl-value"
          class="text-2xl font-mono font-bold tabular-nums"
          :class="pnlValueClass"
        >
          {{ isPnlWithheld ? '—' : formatCurrency(holding.unrealizedPnlFiat, holding.currency) }}
        </div>
        <span
          v-if="holding.basisTrust.kind === 'PARTIAL'"
          data-testid="summary-pnl-trust-badge"
          class="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[10px] font-semibold tabular-nums"
          :title="t('portfolio.basis_trust.partial_tooltip', { count: String(holding.basisTrust.excludedLotCount) })"
        >
          {{ t('portfolio.basis_trust.partial_badge', { count: String(holding.basisTrust.excludedLotCount) }) }}
        </span>
        <span
          v-else-if="holding.basisTrust.kind === 'UNTRUSTED'"
          data-testid="summary-pnl-trust-badge"
          class="mt-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-warning-soft text-warning font-mono text-[10px] font-semibold uppercase tracking-wider tabular-nums"
          :title="t('portfolio.basis_trust.untrusted_tooltip', { count: String(holding.basisTrust.excludedLotCount) })"
        >
          {{ t('portfolio.basis_trust.untrusted_badge') }}
        </span>
      </div>
    </div>
  </div>
</template>

