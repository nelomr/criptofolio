<script setup lang="ts">
/**
 * PortfolioView — Variant B Modular SaaS Workspace portfolio view.
 *
 * Keeps all domain state in usePortfolioData() while synchronizing the active
 * Holdings / Metrics tab with `route.query.tab` for sidebar quick-jump links.
 */

import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { usePortfolioData } from "./composables/usePortfolioData";
import { useI18n } from "@/composables/useI18n";
import { RefreshCw } from "lucide-vue-next";

import WorkspaceHeader from "@/components/layout/WorkspaceHeader.vue";
import MetricsDashboard from "./components/metrics/MetricsDashboard.vue";
import PerformanceHistory from "./components/metrics/PerformanceHistory.vue";
import VolatilityHeatmap from "./components/metrics/VolatilityHeatmap.vue";
import AssetAllocation from "./components/metrics/AssetAllocation.vue";
import RiskMetricsCard from "./components/metrics/RiskMetricsCard.vue";
import DrawdownCurve from "./components/metrics/DrawdownCurve.vue";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import LotHierarchyTable from "./components/LotHierarchyTable.vue";
import TokenDetailsModal from "./components/TokenDetailsModal.vue";
// Hidden for now: ConversionNotice not useful as currently shown, revisit later
// import ConversionNotice from "./components/ConversionNotice.vue";

type PortfolioTab = "holdings" | "metrics";

function parsePortfolioTab(value: unknown): PortfolioTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "metrics" ? "metrics" : "holdings";
}

// 1. Data Fetching & State
const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const activeTab = ref<PortfolioTab>(parsePortfolioTab(route?.query?.tab));

watch(
  () => route?.query?.tab,
  (nextQueryTab) => {
    const parsed = parsePortfolioTab(nextQueryTab);
    if (activeTab.value !== parsed) {
      activeTab.value = parsed;
    }
  },
);

function handleTabChange(value: string | number) {
  const nextTab = parsePortfolioTab(value);
  activeTab.value = nextTab;

  if (!router || !route) return;

  const currentTab = parsePortfolioTab(route.query?.tab);
  if (currentTab === nextTab && (nextTab === "metrics" || route.query?.tab === undefined)) {
    return;
  }

  if (nextTab === "holdings") {
    const { tab: _removed, ...rest } = route.query;
    router.replace({ query: rest });
  } else {
    router.replace({ query: { ...route.query, tab: "metrics" } });
  }
}

const {
  isFetching,
  loadError,
  isRebuilding,
  handleRebuild,
  filteredHoldings,

  // Modal & Details State (from Port/Adapter)
  isModalOpen,
  selectedSymbol,
  selectedHolding,
  tokenDetails,
  isFetchingDetails,
  handleExpandSymbol,
  expandedDetailsMap,
  handleRowExpand,
} = usePortfolioData();
</script>

<template>
  <div class="h-full flex flex-col bg-transparent">
    <Tabs
      :model-value="activeTab"
      class="flex-1 min-h-0 flex flex-col"
      @update:model-value="handleTabChange"
    >
      <WorkspaceHeader
        :kicker="t('portfolio.subtitle')"
        :title="t('navbar.portfolio')"
      >
        <template #actions>
          <TabsList class="bg-surface-3 border border-border-soft">
            <TabsTrigger value="holdings" class="cursor-pointer">
              {{ t("portfolio.holdings") }}
            </TabsTrigger>
            <TabsTrigger value="metrics" class="cursor-pointer">
              {{ t("portfolio.metrics") }}
            </TabsTrigger>
          </TabsList>
          <button
            type="button"
            :disabled="isRebuilding"
            class="inline-flex items-center gap-2 h-9 px-3.5 rounded-md border border-border bg-surface text-xs font-medium text-fg shadow-soft hover:bg-surface-3 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            @click="handleRebuild"
          >
            <RefreshCw
              class="w-3.5 h-3.5 text-muted"
              :class="{ 'animate-spin': isRebuilding }"
            />
            {{ isRebuilding ? t("portfolio.syncing") : t("portfolio.sync_btn") }}
          </button>
        </template>
      </WorkspaceHeader>

      <div class="flex-1 min-h-0 px-4 py-5 sm:px-6 sm:py-6 lg:px-7">
        <TabsContent
          value="holdings"
          class="flex flex-col gap-6 mt-0 border-0 p-0 outline-none"
        >
          <!-- Metrics dashboard -->
          <MetricsDashboard />

          <!-- Hidden for now: not useful as currently shown, revisit later -->
          <!-- <ConversionNotice :summary="conversionSummary" /> -->

          <!-- Holdings Table -->
          <LotHierarchyTable
            :data="filteredHoldings"
            :isLoading="isFetching"
            :loadError="loadError"
            :onExpand="handleExpandSymbol"
            :detailsMap="expandedDetailsMap"
            @expandRow="handleRowExpand"
          />
        </TabsContent>

        <TabsContent
          value="metrics"
          class="flex flex-col gap-6 mt-0 border-0 p-0 outline-none"
        >
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div class="lg:col-span-7 min-w-0">
              <PerformanceHistory />
            </div>
            <div class="lg:col-span-5 min-w-0">
              <AssetAllocation />
            </div>
          </div>

          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div class="lg:col-span-6 min-w-0">
              <VolatilityHeatmap />
            </div>
            <div class="lg:col-span-6 min-w-0">
              <DrawdownCurve />
            </div>
          </div>

          <div class="grid grid-cols-1 gap-6 items-start">
            <RiskMetricsCard />
          </div>
        </TabsContent>
      </div>
    </Tabs>

    <!-- Token Details Modal -->
    <TokenDetailsModal
      :isOpen="isModalOpen"
      :symbol="selectedSymbol"
      :holding="selectedHolding"
      :lots="tokenDetails?.lots"
      :history="tokenDetails?.history"
      :loading="isFetchingDetails"
      @close="isModalOpen = false"
    />
  </div>
</template>
