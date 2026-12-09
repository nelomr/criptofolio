<script setup lang="ts">
import { computed } from "vue";
import type { VaultRememberStatus } from "@criptofolio/shared-types";
import { useI18n } from "@/composables/useI18n";
import Input from "@/components/ui/input/Input.vue";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

const { t } = useI18n();

const password = defineModel<string>({ required: true });
const rememberOnDevice = defineModel<boolean>("rememberOnDevice", {
  default: false,
});

const props = defineProps<{
  isUnlocking: boolean;
  rememberStatus?: VaultRememberStatus;
}>();

const emit = defineEmits<{
  (e: "unlock"): void;
}>();

const isRememberUnavailable = computed(
  () => props.rememberStatus?.kind === "unavailable",
);

const unavailableReasonKey = computed(() => {
  if (props.rememberStatus?.kind !== "unavailable") return null;
  return props.rememberStatus.reason === "demo_mode"
    ? "vault.remember.unavailable.demo_mode"
    : "vault.remember.unavailable.keyring_unavailable";
});
</script>

<template>
  <div class="space-y-4">
    <p class="text-sm text-muted-foreground">
      {{ t("vault.locked.desc") }}
    </p>
    <div class="flex gap-2 max-w-sm">
      <Input
        v-model="password"
        type="password"
        :placeholder="t('vault.locked.password_placeholder')"
        @keyup.enter="emit('unlock')"
      />
      <Button :disabled="isUnlocking || !password" @click="emit('unlock')">
        {{ t("vault.locked.unlock_btn") }}
      </Button>
    </div>

    <div
      data-testid="vault-remember-panel"
      class="rounded-lg border border-border/60 bg-surface-2 p-4 space-y-2"
    >
      <div class="flex items-start justify-between gap-4">
        <div class="space-y-1">
          <label
            for="vault-remember-locked-switch"
            class="text-sm font-medium text-fg cursor-pointer"
          >
            {{ t("vault.remember.label") }}
          </label>
          <p class="text-xs text-muted-foreground">
            {{ t("vault.remember.description") }}
          </p>
        </div>
        <Switch
          id="vault-remember-locked-switch"
          data-testid="vault-remember-switch"
          :model-value="isRememberUnavailable ? false : rememberOnDevice"
          :disabled="isUnlocking || isRememberUnavailable"
          class="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-input shadow-none"
          @update:model-value="rememberOnDevice = Boolean($event)"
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
  </div>
</template>
