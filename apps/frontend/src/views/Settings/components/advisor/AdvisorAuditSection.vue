<script setup lang="ts">
import { computed, ref } from 'vue'
import type { AiProviderId } from '@criptofolio/shared-types'
import { Trash2 } from 'lucide-vue-next'
import { toast } from 'vue-sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { usePurgeAdvisorRunsMutation } from '@/composables/queries/useAdvisorMutations'
import { useAdvisorMonthlyUsageQuery } from '@/composables/queries/useAdvisorQueries'
import { useI18n } from '@/composables/useI18n'

const { t } = useI18n()

const usage = useAdvisorMonthlyUsageQuery()
const purgeMutation = usePurgeAdvisorRunsMutation()

const confirmOpen = ref(false)
const purgeError = ref(false)

const rows = computed(() => usage.data.value?.months ?? [])
const isLoading = computed(() => usage.status.value === 'pending' && usage.data.value === undefined)
const hasLoadError = computed(() => usage.status.value === 'error')

const integerFormatter = new Intl.NumberFormat('en-US')

function formatCount(value: number): string {
  return integerFormatter.format(value)
}

function providerLabel(providerId: AiProviderId | null): string {
  if (providerId === null) {
    return t('settings.advisor.audit.provider_unknown')
  }
  return t(`settings.advisor.provider.${providerId}`)
}

async function confirmPurge(): Promise<void> {
  purgeError.value = false
  try {
    const result = await purgeMutation.mutateAsync()
    confirmOpen.value = false
    toast.success(
      t('settings.advisor.audit.purge.success', { count: String(result.deletedCount) }),
    )
  } catch {
    confirmOpen.value = false
    purgeError.value = true
    toast.error(t('settings.advisor.audit.purge.failed'))
  }
}
</script>

<template>
  <section data-testid="advisor-audit" class="space-y-4">
    <div class="space-y-1">
      <h3 class="text-lg font-semibold text-fg">{{ t('settings.advisor.audit.title') }}</h3>
      <p class="text-sm text-muted">{{ t('settings.advisor.audit.description') }}</p>
    </div>

    <div
      v-if="isLoading"
      data-testid="advisor-audit-loading"
      class="space-y-2"
      aria-hidden="true"
    >
      <Skeleton class="h-8 w-full" />
      <Skeleton class="h-10 w-full" />
      <Skeleton class="h-10 w-full" />
    </div>

    <div
      v-else-if="hasLoadError"
      data-testid="advisor-audit-error"
      role="alert"
      class="rounded-lg border border-loss/30 bg-loss-soft p-3 text-sm text-loss"
    >
      {{ t('settings.advisor.audit.load_failed') }}
    </div>

    <div
      v-else-if="rows.length === 0"
      data-testid="advisor-audit-empty"
      class="space-y-1 rounded-lg border border-dashed border-border bg-surface-2 p-4"
    >
      <p class="text-sm font-medium text-fg-2">{{ t('settings.advisor.audit.empty.title') }}</p>
      <p class="text-sm text-muted">{{ t('settings.advisor.audit.empty.body') }}</p>
    </div>

    <div v-else class="rounded-lg border border-border-soft bg-surface">
      <Table data-testid="advisor-audit-table">
        <TableHeader>
          <TableRow class="border-border-soft">
            <TableHead class="text-muted">{{ t('settings.advisor.audit.column.month') }}</TableHead>
            <TableHead class="text-muted">{{ t('settings.advisor.audit.column.provider') }}</TableHead>
            <TableHead class="text-right text-muted">{{ t('settings.advisor.audit.column.runs') }}</TableHead>
            <TableHead class="text-right text-muted">{{ t('settings.advisor.audit.column.input_tokens') }}</TableHead>
            <TableHead class="text-right text-muted">{{ t('settings.advisor.audit.column.output_tokens') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="row in rows"
            :key="`${row.month}-${row.providerId ?? 'none'}`"
            data-testid="advisor-audit-row"
            class="border-border-soft"
          >
            <TableCell data-testid="advisor-audit-num" class="font-mono tabular-nums text-fg">
              {{ row.month }}
            </TableCell>
            <TableCell class="text-fg-2">
              {{ providerLabel(row.providerId) }}
            </TableCell>
            <TableCell data-testid="advisor-audit-num" class="text-right font-mono tabular-nums text-fg">
              {{ formatCount(row.runCount) }}
            </TableCell>
            <TableCell data-testid="advisor-audit-num" class="text-right font-mono tabular-nums text-fg">
              {{ formatCount(row.inputTokens) }}
            </TableCell>
            <TableCell data-testid="advisor-audit-num" class="text-right font-mono tabular-nums text-fg">
              {{ formatCount(row.outputTokens) }}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>

    <div class="flex flex-wrap items-center gap-3">
      <AlertDialog v-model:open="confirmOpen">
        <AlertDialogTrigger as-child>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="advisor-audit-purge-trigger"
            class="border-loss/30 text-loss hover:bg-loss-soft"
            :disabled="purgeMutation.isLoading.value"
          >
            <Trash2 />
            {{ t('settings.advisor.audit.purge.action') }}
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent data-testid="advisor-audit-purge-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{{ t('settings.advisor.audit.purge.confirm_title') }}</AlertDialogTitle>
            <AlertDialogDescription>
              {{ t('settings.advisor.audit.purge.confirm_description') }}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              data-testid="advisor-audit-purge-cancel"
              :disabled="purgeMutation.isLoading.value"
            >
              {{ t('settings.advisor.audit.purge.cancel') }}
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-testid="advisor-audit-purge-confirm"
              :disabled="purgeMutation.isLoading.value"
              @click="confirmPurge"
            >
              {{
                purgeMutation.isLoading.value
                  ? t('settings.advisor.audit.purge.purging')
                  : t('settings.advisor.audit.purge.confirm')
              }}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <p
        v-if="purgeError"
        data-testid="advisor-audit-purge-error"
        role="alert"
        class="text-sm text-loss"
      >
        {{ t('settings.advisor.audit.purge.failed') }}
      </p>
    </div>
  </section>
</template>
