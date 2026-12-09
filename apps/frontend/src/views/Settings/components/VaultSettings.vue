<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "@/composables/useI18n";
import {
  useVaultStatusQuery,
  useVaultProvidersQuery,
} from "@/composables/queries/useVaultQueries";
import { useToggleVaultProviderMutation } from "@/composables/queries/useVaultMutations";
import { useVaultForm } from "./composables/useVaultForm";
import { useActiveMarketProviderQuery } from "@/composables/queries/useSettingsQueries";
import { useToggleActiveMarketProviderMutation } from "@/composables/queries/useSettingsMutations";
import type { VaultProvider } from "@/core/domain/models/VaultEntities";

import VaultLockedState from "./VaultLockedState.vue";
import VaultProviderCard from "./VaultProviderCard.vue";

// UI Components
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Lock, LockIcon, UnlockIcon } from "lucide-vue-next";

const { t } = useI18n();

// Queries
const { data: status } = useVaultStatusQuery();
const { data: providers } = useVaultProvidersQuery();

// Form & State
const isUnlocked = computed(() => status.value?.isUnlocked ?? false);
const rememberStatus = computed(() => status.value?.rememberOnDevice);
const isRemembered = computed(
  () => rememberStatus.value?.kind === "remembered",
);
const isRememberUnavailable = computed(
  () => rememberStatus.value?.kind === "unavailable",
);
const unavailableReasonKey = computed(() => {
  if (rememberStatus.value?.kind !== "unavailable") return null;
  return rememberStatus.value.reason === "demo_mode"
    ? "vault.remember.unavailable.demo_mode"
    : "vault.remember.unavailable.keyring_unavailable";
});

const {
  password,
  rememberOnDevice,
  formData,
  errors,
  isUnlocking,
  isLocking,
  isUpdatingRemember,
  isSaving,
  sanitizeInput,
  handleUnlock,
  handleLock,
  handleToggleRemember,
  handleSaveProvider,
} = useVaultForm(providers);

const { mutate: toggleProvider, isLoading: isToggling } =
  useToggleVaultProviderMutation();

const handleToggle = (providerId: string, enabled?: boolean) => {
  toggleProvider({ service: providerId, enabled: enabled ?? false });
};

const isProviderConfigured = (providerId: string): boolean => {
  return status.value?.configuredServices?.includes(providerId) ?? false;
};

const isProviderEnabled = (providerId: string): boolean => {
  return status.value?.enabledServices?.includes(providerId) ?? false;
};

const { data: activeMarketProvider } = useActiveMarketProviderQuery();
const {
  mutate: setActiveMarketProvider,
  isLoading: isSettingActiveProvider,
} = useToggleActiveMarketProviderMutation();

const handleToggleActiveProvider = (providerId: string, enabled: boolean) => {
  if (enabled) setActiveMarketProvider(providerId);
};

const PROVIDER_CATEGORY_ORDER = [
  "exchange",
  "market-data",
  "ai-model",
] as const;

const providerGroups = computed(() => {
  const byCategory = new Map<string, VaultProvider[]>();
  for (const provider of providers.value ?? []) {
    const bucket = byCategory.get(provider.category.kind) ?? [];
    bucket.push(provider);
    byCategory.set(provider.category.kind, bucket);
  }
  return PROVIDER_CATEGORY_ORDER.map((kind) => ({
    kind,
    providers: byCategory.get(kind) ?? [],
  })).filter((group) => group.providers.length > 0);
});
</script>

<template>
  <div id="vault-credentials" class="space-y-6 scroll-mt-6">
    <Card>
      <CardHeader>
        <div class="flex items-center justify-between gap-4">
          <div class="space-y-1">
            <CardTitle class="flex items-center gap-2">
              <LockIcon v-if="!isUnlocked" class="w-5 h-5 text-destructive" />
              <UnlockIcon v-else class="w-5 h-5 text-emerald-500" />
              {{ t("vault.title") }}
            </CardTitle>
            <CardDescription>{{ t("vault.subtitle") }}</CardDescription>
          </div>
          <div class="flex items-center gap-2">
            <Button
              v-if="isUnlocked"
              variant="outline"
              size="sm"
              data-testid="vault-lock-button"
              :disabled="isLocking"
              @click="handleLock"
            >
              <Lock class="w-4 h-4 mr-1.5" />
              {{ t("vault.actions.lock") }}
            </Button>
            <Badge
              :variant="isUnlocked ? 'default' : 'destructive'"
              :class="{
                'bg-emerald-500 hover:bg-emerald-500 text-white': isUnlocked,
                'hover:bg-destructive': !isUnlocked,
              }"
            >
              {{
                isUnlocked
                  ? t("vault.unlocked.title")
                  : t("vault.locked.title")
              }}
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <!-- Locked State -->
        <VaultLockedState
          v-if="!isUnlocked"
          v-model="password"
          v-model:remember-on-device="rememberOnDevice"
          :is-unlocking="isUnlocking"
          :remember-status="rememberStatus"
          @unlock="handleUnlock"
        />

        <!-- Unlocked State -->
        <div v-else class="space-y-6">
          <p class="text-sm text-muted-foreground">
            {{ t("vault.unlocked.desc") }}
          </p>

          <div
            data-testid="vault-remember-panel"
            class="rounded-lg border border-border/60 bg-surface-2 p-4 space-y-2"
          >
            <div class="flex items-start justify-between gap-4">
              <div class="space-y-1">
                <label
                  for="vault-remember-unlocked-switch"
                  class="text-sm font-medium text-fg cursor-pointer"
                >
                  {{ t("vault.remember.label") }}
                </label>
                <p class="text-xs text-muted-foreground">
                  {{ t("vault.remember.description") }}
                </p>
              </div>
              <Switch
                id="vault-remember-unlocked-switch"
                data-testid="vault-remember-switch"
                :model-value="isRemembered"
                :disabled="isUpdatingRemember || isRememberUnavailable"
                class="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-input shadow-none"
                @update:model-value="handleToggleRemember(Boolean($event))"
              />
            </div>

            <p
              v-if="unavailableReasonKey"
              data-testid="vault-remember-unavailable-reason"
              class="text-xs text-warning bg-warning-soft rounded-md px-3 py-2"
            >
              {{ t(unavailableReasonKey) }}
            </p>

            <p
              data-testid="vault-remember-tradeoff"
              class="text-xs leading-relaxed text-muted-foreground"
            >
              {{ t("vault.remember.tradeoff") }}
            </p>
          </div>

          <div
            v-for="group in providerGroups"
            :key="group.kind"
            class="space-y-3"
          >
            <h3 class="text-sm font-medium text-muted-foreground">
              {{ t(`vault.category.${group.kind}`) }}
            </h3>
            <div class="grid gap-4 md:grid-cols-2">
              <VaultProviderCard
                v-for="provider in group.providers"
                :key="provider.id"
                :provider="provider"
                :is-configured="isProviderConfigured(provider.id)"
                :is-enabled="isProviderEnabled(provider.id)"
                :is-toggling="isToggling"
                :is-saving="isSaving"
                :form-data="formData[provider.id] || {}"
                :errors="errors[provider.id] || {}"
                :is-active-market-provider="
                  activeMarketProvider === provider.id
                "
                :is-setting-active-provider="isSettingActiveProvider"
                @toggle="handleToggle(provider.id, $event)"
                @toggle-active-market-provider="
                  handleToggleActiveProvider(provider.id, $event)
                "
                @sanitize="sanitizeInput(provider.id, $event)"
                @save="handleSaveProvider(provider.id)"
                @update:form-field="
                  (key, value) => (formData[provider.id][key] = value)
                "
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  </div>
</template>
