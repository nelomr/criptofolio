<script setup lang="ts">
import { nextTick, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import WorkspaceHeader from '@/components/layout/WorkspaceHeader.vue';
import VaultSettings from './components/VaultSettings.vue';
import LanguageSettings from './components/LanguageSettings.vue';
import CurrencySettings from './components/CurrencySettings.vue';
import AdvisorSettings from './components/advisor/AdvisorSettings.vue';
import { useI18n } from '@/composables/useI18n';

const { t } = useI18n();
const route = useRoute();

function scrollToHash(hash: string | undefined) {
  if (!hash) return;
  const targetId = hash.replace(/^#/, '');
  if (!targetId) return;

  nextTick(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const section = el.closest('[data-settings-section]') ?? el;
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

onMounted(() => {
  scrollToHash(route?.hash);
});

watch(
  () => route?.hash,
  (newHash) => {
    scrollToHash(newHash);
  },
);
</script>

<template>
  <div class="flex flex-col w-full">
    <WorkspaceHeader
      :kicker="t('sidebar.group.configuration')"
      :title="t('settings.title')"
      :subtitle="t('settings.description')"
    />

    <div class="px-4 py-5 sm:px-6 sm:py-6 lg:px-7">
      <div class="max-w-5xl divide-y divide-border/40">
        <!-- Section 1: Currency & Locale -->
        <section
          id="settings-locale"
          data-settings-section
          class="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-8 border-b border-border/40 pt-1 pb-7 scroll-mt-6 items-start"
        >
          <div class="space-y-1.5">
            <span
              class="block font-mono tabular-nums text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
            >
              01
            </span>
            <h2 class="text-[15px] font-bold tracking-tight text-fg">
              {{ t('sidebar.nav.currency_locale') }}
            </h2>
            <p class="text-[13px] leading-relaxed text-muted">
              {{ t('settings.currency.description') }}
            </p>
          </div>

          <div class="space-y-4 min-w-0">
            <LanguageSettings />
            <CurrencySettings />
          </div>
        </section>

        <!-- Section 2: Local Secrets Vault (anchor #vault-credentials lives on VaultSettings root) -->
        <section
          data-settings-section
          class="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-8 border-b border-border/40 py-7 scroll-mt-6 items-start"
        >
          <div class="space-y-1.5">
            <span
              class="block font-mono tabular-nums text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
            >
              02
            </span>
            <h2 class="text-[15px] font-bold tracking-tight text-fg">
              {{ t('vault.title') }}
            </h2>
            <p class="text-[13px] leading-relaxed text-muted">
              {{ t('vault.subtitle') }}
            </p>
          </div>

          <div class="space-y-4 min-w-0">
            <VaultSettings />
          </div>
        </section>

        <!-- Section 3: AI Advisor (anchor #advisor-settings lives on AdvisorSettings root) -->
        <section
          data-settings-section
          class="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-8 pt-7 pb-2 scroll-mt-6 items-start"
        >
          <div class="space-y-1.5">
            <span
              class="block font-mono tabular-nums text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
            >
              03
            </span>
            <h2 class="text-[15px] font-bold tracking-tight text-fg">
              {{ t('settings.advisor.title') }}
            </h2>
            <p class="text-[13px] leading-relaxed text-muted">
              {{ t('settings.advisor.description') }}
            </p>
          </div>

          <div class="space-y-4 min-w-0">
            <AdvisorSettings />
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

