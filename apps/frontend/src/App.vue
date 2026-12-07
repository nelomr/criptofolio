<script setup lang="ts">
/**
 * App — Root Inset Modular SaaS Workspace Shell (Variant B).
 *
 * Hosts the collapsible left AppSidebar on --surface-2 and the inset rounded --surface
 * workspace sheet, while preserving global error listeners, language init, market SSE stream,
 * AdvisorPanel, and Sonner toaster verbatim.
 */

import { onMounted, onUnmounted, ref } from "vue";
import { Menu, Sparkles } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { errorBus } from "@/core/infrastructure/errors/errorBus";
import type { ValidationErrorPayload, OperationErrorPayload } from "@/core/infrastructure/errors/errorBus";
import appLogo from "@/assets/favicon.svg";
import AppSidebar from "@/components/layout/AppSidebar.vue";
import AdvisorPanel from "@/components/advisor/AdvisorPanel.vue";
import AppToaster from "@/components/layout/AppToaster.vue";
import { useI18n } from "@/composables/useI18n";
import { useAdvisorPanel } from "@/composables/useAdvisorPanel";
import { useInitializeLanguageQuery } from "@/composables/queries/useSettingsQueries";
import { useMarketDataFeed } from "@/composables/queries/useMarketDataFeed";

// ---------------------------------------------------------------------------
// Global error handling — listens to the errorBus and shows Sonner toasts
// when Zod safeParse fails in any adapter.
// @see openspec/specs/global-error-handling/spec.md
// ---------------------------------------------------------------------------

const { t } = useI18n();
const { isOpen: isAdvisorOpen, toggle: toggleAdvisor } = useAdvisorPanel();
const isMobileSidebarOpen = ref(false);
const mobileAdvisorTrigger = ref<HTMLButtonElement>();

// Initialize language from backend
useInitializeLanguageQuery();

// Initialize global market data SSE stream
useMarketDataFeed();

function handleValidationError(payload: ValidationErrorPayload) {
  const stringParams = payload.params
    ? Object.fromEntries(Object.entries(payload.params).map(([k, v]) => [k, String(v)]))
    : undefined;

  // Use a predictable ID based on the message so duplicate errors are merged/replaced
  // rather than stacking infinitely on the screen.
  const toastId = `err-${payload.message}`;

  toast.error(t("errors.validation.title") || "Data Validation Error", {
    id: toastId,
    description: t(payload.message, stringParams) || payload.message,
    duration: 6000,
  });
}

// Distinct from `validation-error`: a connectivity transition (e.g. the market SSE stream going
// down/recovering) isn't malformed data, so it gets its own id-namespaced toast (warning while
// down, brief success on recovery) instead of the "Data Validation Error" title.
function handleOperationError(payload: OperationErrorPayload) {
  // Same id for the "down" and "recovered" toasts of the same connection (they share a prefix,
  // not the raw code) so the recovery toast replaces the persistent warning instead of stacking
  // a second one beside it.
  const toastId = `op-market-stream`;
  if (payload.code === "MARKET_STREAM_RECOVERED") {
    toast.success(t(payload.message) || payload.message, { id: toastId, duration: 3000 });
    return;
  }
  toast.warning(t(payload.message) || payload.message, { id: toastId, duration: Infinity });
}

onMounted(() => {
  errorBus.on("validation-error", handleValidationError);
  errorBus.on("operation-error", handleOperationError);
});

onUnmounted(() => {
  errorBus.off("validation-error", handleValidationError);
  errorBus.off("operation-error", handleOperationError);
});
</script>

<template>
  <div
    class="min-h-screen flex flex-col lg:flex-row bg-surface-2 text-foreground font-sans selection:bg-primary/30"
  >
    <!-- Compact Mobile Header (< 1024px) -->
    <header
      class="flex lg:hidden sticky top-0 z-40 h-14 items-center justify-between border-b border-border-soft bg-surface-2/95 px-3 backdrop-blur-md"
    >
      <div class="flex items-center gap-2.5">
        <button
          type="button"
          data-testid="mobile-menu-trigger"
          :aria-label="t('sidebar.open_menu')"
          :aria-expanded="isMobileSidebarOpen"
          class="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-fg shadow-soft transition-colors hover:bg-surface-3 cursor-pointer"
          @click="isMobileSidebarOpen = true"
        >
          <Menu class="h-4 w-4" />
        </button>
        <RouterLink to="/" class="flex items-center gap-2.5">
          <img :src="appLogo" alt="Criptofolio" class="h-7 w-7 shrink-0 object-contain" />
          <span class="font-sans text-[15px] font-semibold tracking-tight text-fg">
            {{ t("dashboard.title") }}
          </span>
        </RouterLink>
      </div>

      <button
        ref="mobileAdvisorTrigger"
        type="button"
        :title="t('advisor.open')"
        :aria-label="t('advisor.open')"
        :aria-expanded="isAdvisorOpen"
        class="flex h-8 w-8 items-center justify-center rounded-md border border-border-soft bg-surface text-muted shadow-soft hover:text-fg hover:bg-surface-3 cursor-pointer"
        @click="toggleAdvisor(mobileAdvisorTrigger)"
      >
        <Sparkles class="h-4 w-4" />
      </button>
    </header>

    <!-- Persistent Collapsible Left Sidebar (desktop) + Mobile Sheet Drawer -->
    <AppSidebar v-model:mobile-open="isMobileSidebarOpen" />

    <!-- Inset Framed Workspace Sheet -->
    <div class="flex flex-1 min-w-0 p-2 md:p-3 lg:pl-0">
      <main
        class="flex-1 min-w-0 w-full overflow-x-clip rounded-2xl border border-border/40 bg-surface shadow-soft p-0"
      >
        <RouterView v-slot="{ Component }">
          <transition name="page" mode="out-in">
            <component :is="Component" />
          </transition>
        </RouterView>
      </main>
    </div>

    <AdvisorPanel />

    <!-- Global Toast Notifications (shadcn-vue Sonner) -->
    <AppToaster />
  </div>
</template>

<style>
/* 
  Ultra-fluid page transitions mimicking native app navigation.
  Fast ease-in for leaving, and a luxurious spring-like bezier for entering.
*/
.page-enter-active {
  transition: opacity 0.4s ease-out, transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), filter 0.4s ease-out;
}

.page-leave-active {
  transition: opacity 0.15s ease-in, transform 0.15s ease-in, filter 0.15s ease-in;
}

.page-enter-from {
  opacity: 0;
  transform: translateY(8px) scale(0.99);
  filter: blur(2px);
}

.page-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.99);
  filter: blur(2px);
}
</style>
