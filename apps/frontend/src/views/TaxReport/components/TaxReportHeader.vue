<script setup lang="ts">
import WorkspaceHeader from '@/components/layout/WorkspaceHeader.vue';
import WalletSelector from './WalletSelector.vue';
import WalletUploader from './WalletUploader.vue';
import TaxReportActions from './TaxReportActions.vue';
import { useI18n } from '@/composables/useI18n';

const { t } = useI18n();

const emit = defineEmits<{
  (e: 'sync'): void;
  (e: 'upload'): void;
  (e: 'walletChange', wallet: string): void;
}>();
</script>

<template>
  <WorkspaceHeader
    :kicker="t('tax.header.badge')"
    :title="t('tax.title')"
    :subtitle="t('tax.subtitle')"
  >
    <template #actions>
      <div class="flex flex-wrap items-center gap-2">
        <!-- TODO: remove this when we have a way to select wallets -->
        <WalletSelector
          v-if="false"
          @wallet-change="(w) => emit('walletChange', w)"
        />

        <WalletUploader />
        <TaxReportActions @sync="emit('sync')" @upload="emit('upload')" />
      </div>
    </template>
  </WorkspaceHeader>
</template>
