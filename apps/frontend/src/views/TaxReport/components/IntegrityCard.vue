<script setup lang="ts">
/**
 * IntegrityCard — the Fiscal Hospital.
 *
 * Every warning shown here was found by the calculation engine and arrives already grouped, counted
 * and severity-ranked. Nothing is inferred from portfolio data on this side, and no defect blocks
 * access to the portfolio or the report: the user is told the count, never stopped.
 */

import { computed } from "vue";
import { AlertTriangle, CheckCircle2, Hospital, Pencil, RefreshCw } from "lucide-vue-next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/composables/useI18n";
import {
  highestSeverity,
  qualityFlagExplanationKey,
  qualityFlagLabelKey,
  SEVERITY_CLASSES,
  severityDotClass,
} from "@/views/TaxReport/composables/useTaxCalculations";
import type { FlagSeverity } from "@criptofolio/shared-types";
import type {
  FiscalIntegrityDefectEntity,
  FiscalIntegrityGroupEntity,
  FiscalIntegrityReportEntity,
} from "@/core/domain/models/FiscalEntities";

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    report: FiscalIntegrityReportEntity | null;
    isLoading?: boolean;
    isRebuilding?: boolean;
  }>(),
  { isLoading: false, isRebuilding: false },
);

const emit = defineEmits<{
  rebuild: [];
  editRow: [txId: string];
}>();

const SEVERITY_ORDER: Record<FlagSeverity, number> = { high: 0, medium: 1, low: 2 };

/** Worst first: a low-severity group with a large count must not outrank a single untracked inflow. */
const orderedGroups = computed(() =>
  [...(props.report?.groups ?? [])].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  ),
);

function groupActionableCount(group: FiscalIntegrityGroupEntity): number {
  if (group.qualityFlag !== "MISSING_PRICE") {
    return group.pendingReview;
  }
  return group.rows.filter(
    (row) => row.pendingReview && row.backfillStatus?.kind === "failed",
  ).length;
}

const actionablePendingCount = computed(() =>
  (props.report?.groups ?? []).reduce(
    (sum, group) => sum + groupActionableCount(group),
    0,
  ),
);

function backfillKindOf(row: FiscalIntegrityDefectEntity): "pending" | "failed" | "resolved" {
  return row.backfillStatus?.kind ?? "pending";
}

const headlineSeverity = computed(() =>
  highestSeverity(orderedGroups.value.map((group) => group.qualityFlag)),
);

const isHealthy = computed(
  () => !props.isLoading && (props.report?.groups.length ?? 0) === 0,
);

/** Distinct assets behind a group, so the user knows what to look at without expanding it. */
function assetsOf(rows: { assetId: string | null }[]): string[] {
  return [...new Set(rows.map((row) => row.assetId).filter((id): id is string => id !== null))];
}
</script>

<template>
  <Card>
    <CardHeader class="flex flex-row items-center justify-between gap-2 pb-3">
      <div class="flex items-center gap-2">
        <Hospital class="h-5 w-5 text-muted-foreground" />
        <CardTitle class="text-lg">{{ t("tax.integrity.title") }}</CardTitle>
        <span
          v-if="headlineSeverity"
          data-testid="integrity-headline-severity"
          class="text-[10px] font-black uppercase tracking-widest"
          :class="SEVERITY_CLASSES[headlineSeverity]"
          >{{ headlineSeverity }}</span
        >
      </div>

      <!-- An explicit retry, available even on a clean ledger: the user may have changed inputs. -->
      <Button
        data-testid="rebuild-action"
        variant="outline"
        size="sm"
        :disabled="isRebuilding"
        @click="emit('rebuild')"
      >
        <RefreshCw :class="isRebuilding && 'animate-spin'" />
        {{ isRebuilding ? t("tax.audit.recalculating") : t("tax.audit.recalculate") }}
      </Button>
    </CardHeader>

    <CardContent class="space-y-3">
      <template v-if="isLoading">
        <Skeleton class="h-5 w-48 rounded-md" />
        <Skeleton v-for="n in 2" :key="n" class="h-16 w-full rounded-lg" />
      </template>

      <template v-else>
        <div
          v-if="report?.needsRecalculation"
          data-testid="needs-recalculation"
          class="flex items-center gap-2 rounded-lg border border-warning/40 bg-warning-soft p-3"
        >
          <AlertTriangle class="h-4 w-4 text-warning" />
          <span class="text-sm text-warning">{{
            t("tax.integrity.needs_recalculation")
          }}</span>
        </div>

        <div
          v-if="isHealthy"
          class="flex items-center gap-2 text-profit"
        >
          <CheckCircle2 class="h-5 w-5" />
          <span class="text-sm font-medium">{{ t("tax.integrity.healthy") }}</span>
        </div>

        <template v-else>
          <p
            v-if="report"
            data-testid="integrity-pending-count"
            class="text-sm text-muted-foreground"
          >
            <span class="font-mono tabular-nums">{{ actionablePendingCount }}</span>
            {{ t("tax.integrity.pending_review") }}
          </p>

          <div
            v-for="group in orderedGroups"
            :key="group.qualityFlag"
            data-testid="integrity-group"
            :data-severity="group.severity"
            class="flex flex-col gap-1.5 rounded-lg border border-border/40 bg-surface-2 p-3"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="w-1.5 h-1.5 rounded-full block"
                :class="severityDotClass(group.severity)"
              ></span>
              <span
                class="text-[10px] font-black uppercase tracking-widest"
                :class="SEVERITY_CLASSES[group.severity]"
                >{{ t(qualityFlagLabelKey(group.qualityFlag)) }}</span
              >
              <span class="font-mono text-xs tabular-nums text-muted-foreground">{{
                group.count
              }}</span>
              <Badge
                v-for="asset in assetsOf(group.rows)"
                :key="asset"
                variant="outline"
                class="font-mono text-[10px] tabular-nums"
                >{{ asset }}</Badge
              >
            </div>
            <p class="text-xs text-muted-foreground">
              {{ t(qualityFlagExplanationKey(group.qualityFlag)) }}
            </p>

            <div
              v-if="group.qualityFlag === 'MISSING_PRICE' && group.rows.length > 0"
              class="mt-1.5 space-y-2 border-t border-border/40 pt-2"
            >
              <div
                v-for="(row, index) in group.rows"
                :key="row.txId ?? `${row.assetId ?? 'row'}-${index}`"
                data-testid="missing-price-row"
                :data-backfill-status="backfillKindOf(row)"
                class="flex flex-col gap-1.5 rounded-md border border-border/40 bg-surface p-2.5"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <Badge
                      v-if="row.assetId"
                      variant="outline"
                      class="font-mono text-[10px] tabular-nums"
                      >{{ row.assetId }}</Badge
                    >
                    <span
                      v-if="row.occurredAt"
                      class="font-mono text-[10px] tabular-nums text-muted-foreground"
                      >{{ row.occurredAt.slice(0, 10) }}</span
                    >
                    <span
                      v-if="row.backfillStatus?.kind === 'failed'"
                      data-testid="backfill-status-badge"
                      class="inline-flex items-center rounded-md bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning"
                      >{{ t("tax.integrity.backfill_failed_badge") }}</span
                    >
                    <span
                      v-else-if="row.backfillStatus?.kind === 'resolved'"
                      data-testid="backfill-status-badge"
                      class="inline-flex items-center rounded-md bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info"
                      >{{ t("tax.integrity.backfill_resolved_badge") }}</span
                    >
                    <span
                      v-else
                      data-testid="backfill-status-badge"
                      class="inline-flex items-center rounded-md bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info"
                      >{{ t("tax.integrity.backfill_pending_badge") }}</span
                    >
                  </div>

                  <Button
                    v-if="row.backfillStatus?.kind === 'failed' && row.txId"
                    data-testid="missing-price-override-cta"
                    variant="outline"
                    size="sm"
                    @click="emit('editRow', row.txId)"
                  >
                    <Pencil class="h-3.5 w-3.5" />
                    {{ t("tax.pending.declare_price") }}
                  </Button>
                </div>

                <template v-if="row.backfillStatus?.kind === 'failed'">
                  <p class="text-xs text-muted-foreground">
                    {{ t("tax.integrity.backfill_failed_desc") }}
                  </p>
                  <p class="text-[11px] text-muted-foreground">
                    {{ t("tax.integrity.backfill_attempts_label") }}:
                    <span
                      data-testid="backfill-attempts"
                      class="font-mono tabular-nums text-foreground"
                      >{{ row.backfillStatus.attempts }}</span
                    >
                    ·
                    {{ t("tax.integrity.backfill_last_attempt_label") }}:
                    <span
                      data-testid="backfill-last-attempt"
                      class="font-mono tabular-nums text-foreground"
                      >{{ row.backfillStatus.lastAttemptAt }}</span
                    >
                  </p>
                </template>

                <p
                  v-else-if="row.backfillStatus?.kind === 'resolved'"
                  class="text-xs text-muted-foreground"
                >
                  {{ t("tax.integrity.backfill_resolved_desc") }}
                  <span
                    data-testid="backfill-last-attempt"
                    class="font-mono tabular-nums text-foreground"
                    >{{ row.backfillStatus.lastAttemptAt }}</span
                  >
                </p>

                <p v-else class="text-xs text-muted-foreground">
                  {{ t("tax.integrity.backfill_pending_desc") }}
                </p>
              </div>
            </div>
          </div>
        </template>
      </template>
    </CardContent>
  </Card>
</template>
