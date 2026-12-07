<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import TaxReportHeader from "./components/TaxReportHeader.vue";
import TaxReportSummaryCards from "./components/TaxReportSummaryCards.vue";
import TaxReportCurrencyStatement from "./components/TaxReportCurrencyStatement.vue";

import TaxReportTab from "./components/TaxReportTab.vue";
import YearFilter from "./components/YearFilter.vue";
import TaxTransactionsTable from "./components/TaxTransactionsTable.vue";
import EditSpotTransactionDialog from "./components/EditSpotTransactionDialog.vue";
import TaxDerivativesTable from "./components/TaxDerivativesTable.vue";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataIngestionWizard } from "@/modules/data-ingestion";
import { BookText, FileText, MessageSquare } from "lucide-vue-next";
import IntegrityCard from "./components/IntegrityCard.vue";
import PendingValuesReview from "./components/PendingValuesReview.vue";
import { useTaxReportPort } from "./composables/useTaxReportPort";
import { useTaxLedgers } from "./composables/useTaxLedgers";
import { useFiscalIntegrityQuery } from "@/composables/queries/useTaxQueries";
import { useSetTransferDestinationMutation } from "@/composables/queries/useTaxMutations";
import { useRebuildMutation } from "@/composables/queries/usePortfolioQueries";
import { useSelectableAccountsQuery } from "@/composables/queries/useSettingsQueries";
import { useI18n } from "@/composables/useI18n";
import type { AccountId, TransactionIdHash } from "@/core/domain/models/BrandedTypes";

type TaxTab = "ledgers" | "report" | "chat";
type MarketTab = "spot" | "futures";

function parseTaxTab(value: unknown): TaxTab {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "report" || raw === "chat" || raw === "ledgers") {
    return raw;
  }
  return "ledgers";
}

function parseMarketTab(value: unknown): MarketTab {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === "futures" ? "futures" : "spot";
}

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const { metrics, syncWeb3, selectedYear, effectiveYear, report } = useTaxReportPort();

// Declarative reads and writes only — no fiscal state is held in a global store.
const {
  data: integrityReport,
  isLoading: integrityLoading,
  refresh: refreshIntegrity,
} = useFiscalIntegrityQuery();
const setDestinationOverride = useSetTransferDestinationMutation();
const rebuild = useRebuildMutation();

const { data: selectableAccounts } = useSelectableAccountsQuery();

// The picker needs a name and an id; the hierarchy fields are irrelevant to a destination choice.
const destinationAccounts = computed(() =>
  (selectableAccounts.value ?? []).map((account) => ({
    id: account.id,
    name: account.name,
  })),
);

const pendingRows = computed(
  () => integrityReport.value?.groups.flatMap((group) => group.rows) ?? [],
);

const isSubmittingOverride = computed(() => setDestinationOverride.isLoading.value);

function declareDestination(payload: {
  idHash: string;
  counterpartyAccountId: string;
}) {
  setDestinationOverride.mutate([
    {
      idHash: payload.idHash as TransactionIdHash,
      counterpartyAccountId: payload.counterpartyAccountId as AccountId,
    },
  ]);
}

async function runRebuild() {
  await rebuild.mutateAsync();
  // The defect counts are derived, so they only become current once the rebuild has finished.
  await refreshIntegrity();
}

const {
  spotLoading,
  derivativesLoading,
  availableYears,
  spotYearFilter,
  derivativesYearFilter,
  filteredSpot,
  filteredDerivatives,
  handleEdit,
  handleEditDerivative,
  handleDelete,
  editingIdHash,
  closeEdit,
} = useTaxLedgers();

const editingTransaction = computed(
  () => filteredSpot.value.find((tx) => tx.idHash === editingIdHash.value) ?? null,
);

/**
 * The one signal `EditSpotTransactionDialog` needs to pre-focus `price_fiat`: a row opened from
 * the pending-review panel is there *because* it has no price, unlike a row opened from the
 * Ledgers pencil.
 */
const editInitialFocusField = ref<'price_fiat' | null>(null);

function openEditFromLedgers(tx: Parameters<typeof handleEdit>[0]) {
  editInitialFocusField.value = null;
  handleEdit(tx);
}

function openEditFromPendingReview(idHash: string) {
  editInitialFocusField.value = 'price_fiat';
  editingIdHash.value = idHash;
}

function closeEditDialog() {
  editInitialFocusField.value = null;
  closeEdit();
}

// Sync table year filter with global report year state
watch(spotYearFilter, (newYear) => {
  if (newYear) {
    selectedYear.value = Number(newYear);
  } else {
    selectedYear.value = null;
  }
});

// Also keep spotYearFilter synced if effectiveYear is determined automatically
watch(
  () => effectiveYear.value,
  (newYear) => {
    if (newYear && !spotYearFilter.value) {
      spotYearFilter.value = String(newYear);
    }
  },
  { immediate: true },
);

const activeTab = ref<TaxTab>(parseTaxTab(route?.query?.tab));
const activeMarket = ref<MarketTab>(parseMarketTab(route?.query?.market));
const isUploadModalOpen = ref(false);

watch(
  () => [route?.query?.tab, route?.query?.market] as const,
  ([nextTab, nextMarket]) => {
    const parsedTab = parseTaxTab(nextTab);
    if (activeTab.value !== parsedTab) {
      activeTab.value = parsedTab;
    }
    if (nextMarket !== undefined || parsedTab === "ledgers") {
      const parsedMarket = parseMarketTab(nextMarket);
      if (activeMarket.value !== parsedMarket) {
        activeMarket.value = parsedMarket;
      }
    }
  },
);

function handleTabChange(value: string | number) {
  const nextTab = parseTaxTab(value);
  activeTab.value = nextTab;

  if (!router || !route) return;

  if (nextTab === "ledgers") {
    if (route.query?.tab === "ledgers" && route.query?.market === activeMarket.value) return;
    router.replace({
      query: { ...route.query, tab: "ledgers", market: activeMarket.value },
    });
  } else {
    if (route.query?.tab === nextTab && route.query?.market === undefined) return;
    const { market: _removed, ...rest } = route.query;
    router.replace({
      query: { ...rest, tab: nextTab },
    });
  }
}

function handleMarketChange(value: string | number) {
  const nextMarket = parseMarketTab(value);
  activeMarket.value = nextMarket;

  if (!router || !route) return;

  if (route.query?.tab === "ledgers" && route.query?.market === nextMarket) return;
  router.replace({
    query: { ...route.query, tab: "ledgers", market: nextMarket },
  });
}
</script>

<template>
  <div class="flex flex-col w-full">
    <!-- Adapter orchestrating Dumb components -->
    <TaxReportHeader @sync="syncWeb3" @upload="isUploadModalOpen = true" />

    <div class="px-4 py-5 sm:px-6 sm:py-6 lg:px-7 space-y-6">
      <div
        v-if="report"
        class="rounded-xl border border-border-soft bg-surface-2 px-4 py-3 [&>section]:mb-0"
      >
        <TaxReportCurrencyStatement
          :currency="report.currency"
          :conversion="report.conversion"
          :unconvertible-events="report.unconvertibleEvents"
        />
      </div>

      <TaxReportSummaryCards :metrics="metrics" />

      <Tabs
        :model-value="activeTab"
        class="space-y-5"
        @update:model-value="handleTabChange"
      >
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-border-soft pb-3">
          <TabsList class="bg-surface-3 border border-border-soft">
            <TabsTrigger value="ledgers" class="cursor-pointer">
              <div class="flex items-center gap-2">
                <BookText class="w-4 h-4" />
                {{ t("tax.tabs.ledgers") }}
              </div>
            </TabsTrigger>
            <TabsTrigger value="report" class="cursor-pointer">
              <div class="flex items-center gap-2">
                <FileText class="w-4 h-4" />
                {{ t("tax.tabs.report") }}
              </div>
            </TabsTrigger>
            <TabsTrigger value="chat" class="cursor-pointer">
              <div class="flex items-center gap-2">
                <MessageSquare class="w-4 h-4" />
                {{ t("tax.tabs.chat") }}
              </div>
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="ledgers" class="space-y-6 mt-0">
          <!-- 12-column responsive integrity & pending values band -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div class="lg:col-span-5 min-w-0">
              <IntegrityCard
                :report="integrityReport ?? null"
                :isLoading="integrityLoading"
                :isRebuilding="rebuild.isLoading.value"
                @rebuild="runRebuild"
              />
            </div>

            <div class="lg:col-span-7 min-w-0">
              <PendingValuesReview
                :rows="pendingRows"
                :accounts="destinationAccounts"
                :isLoading="integrityLoading"
                :isSubmitting="isSubmittingOverride"
                @editRow="openEditFromPendingReview"
                @assignDestination="declareDestination"
              />
            </div>
          </div>

          <!-- Operations Ledgers Sub-Tabs -->
          <Tabs
            :model-value="activeMarket"
            class="space-y-4"
            @update:model-value="handleMarketChange"
          >
            <div
              class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-soft bg-surface-2 px-4 py-2.5"
            >
              <TabsList class="bg-surface border border-border-soft shadow-soft">
                <TabsTrigger value="spot" class="cursor-pointer">
                  {{ t("tax.tabs.spot") }}
                </TabsTrigger>
                <TabsTrigger value="futures" class="cursor-pointer">
                  {{ t("tax.tabs.futures") }}
                </TabsTrigger>
              </TabsList>

              <YearFilter
                v-if="activeMarket === 'spot'"
                :available-years="availableYears"
                v-model="spotYearFilter"
              />
              <YearFilter
                v-else
                :available-years="availableYears"
                v-model="derivativesYearFilter"
              />
            </div>

            <TabsContent value="spot" class="mt-0">
              <TaxTransactionsTable
                :transactions="filteredSpot"
                :isLoading="spotLoading"
                @edit="openEditFromLedgers"
                @delete="handleDelete"
              />
            </TabsContent>
            <TabsContent value="futures" class="mt-0">
              <TaxDerivativesTable
                :transactions="filteredDerivatives"
                :isLoading="derivativesLoading"
                @edit="handleEditDerivative"
                @delete="handleDelete"
              />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="report" class="space-y-4 mt-0">
          <!-- Fiscal audit controls + FIFO traceability table -->
          <TaxReportTab />
        </TabsContent>

        <TabsContent value="chat" class="space-y-4 mt-0">
          <!-- Placeholder for chat -->
          <div
            class="h-64 rounded-xl border border-border-soft bg-surface-2 flex items-center justify-center text-muted"
          >
            {{ t("tax.tabs.chat_dev") }}
          </div>
        </TabsContent>
      </Tabs>
    </div>

    <Teleport to="body">
      <Transition name="modal">
        <div
          v-if="isUploadModalOpen"
          id="tax-upload-modal"
          class="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto"
        >
          <div
            class="fixed inset-0 transition-opacity"
            aria-hidden="true"
            @click="isUploadModalOpen = false"
          ></div>

          <div
            class="modal-panel relative z-10 flex flex-col bg-background rounded-2xl text-left shadow-2xl w-full max-w-5xl border border-border max-h-[90vh] overflow-hidden"
            role="dialog"
            aria-modal="true"
          >
            <DataIngestionWizard @close="isUploadModalOpen = false" />
          </div>
        </div>
      </Transition>
    </Teleport>

    <EditSpotTransactionDialog
      :open="editingIdHash !== null"
      :transaction="editingTransaction"
      :initial-focus-field="editInitialFocusField"
      @update:open="(value) => { if (!value) closeEditDialog(); }"
    />
  </div>
</template>

<style scoped>
/* Modern CSS way to lock scroll globally while modal is mounted */
:global(body:has(#tax-upload-modal)) {
  overflow: hidden;
}

/* Base transition for the container (opacity only) */
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.3s ease;
}

.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

/* Specific transition for the panel (smooth transform and scale) */
.modal-enter-active .modal-panel {
  transition: transform 0.4s cubic-bezier(0.16, 1, 0.3, 1);
}

.modal-leave-active .modal-panel {
  transition: transform 0.3s cubic-bezier(0.5, 0, 0, 1);
}

.modal-enter-from .modal-panel {
  transform: scale(0.95) translateY(15px);
}

.modal-leave-to .modal-panel {
  transform: scale(0.97) translateY(5px);
}
</style>
