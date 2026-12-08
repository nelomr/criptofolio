<script setup lang="ts">
/**
 * AppSidebar — Variant B ("Modular SaaS Workspace") collapsible left navigation rail.
 *
 * Desktop (lg+): persistent sidebar on --surface-2 that toggles between 256px (w-64) expanded
 * mode with nested quick-jump sub-links and 64px (w-16) icon rail mode, persisted in localStorage.
 * Mobile (< 1024px): slides out via Shadcn-Vue <Sheet side="left">.
 *
 * Brand budget: spends 0 resting saturated --brand utilities (uses neutral --surface/--surface-3
 * for active main items and exempt --brand-soft for active nested sub-links).
 */

import { computed, inject, ref } from "vue";
import { useRoute } from "vue-router";
import { useQueryCache } from "@pinia/colada";
import { toast } from "vue-sonner";
import {
  Coins,
  Landmark,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  RotateCcw,
  Settings,
  Sparkles,
  X,
} from "lucide-vue-next";
import appLogo from "@/assets/favicon.svg";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useI18n } from "@/composables/useI18n";
import { useAdvisorPanel } from "@/composables/useAdvisorPanel";
import { useBaseCurrencyQuery } from "@/composables/queries/useSettingsQueries";
import { DEMO_CONTROL_KEY, SETTINGS_PORT_KEY } from "@/core/injectionKeys";

const STORAGE_KEY = "criptofolio.sidebar.collapsed";

const mobileOpen = defineModel<boolean>("mobileOpen", { default: false });

const { t } = useI18n();
const route = useRoute();
const { isOpen: isAdvisorOpen, toggle: toggleAdvisor } = useAdvisorPanel();

const advisorTrigger = ref<HTMLButtonElement>();

function readInitialCollapsed(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof window.localStorage?.getItem === "function" &&
      window.localStorage.getItem(STORAGE_KEY) === "true"
    );
  } catch {
    return false;
  }
}

const isCollapsed = ref<boolean>(readInitialCollapsed());

function toggleCollapsed(): void {
  isCollapsed.value = !isCollapsed.value;
  try {
    if (typeof window !== "undefined" && typeof window.localStorage?.setItem === "function") {
      window.localStorage.setItem(STORAGE_KEY, String(isCollapsed.value));
    }
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

// Safely consume the base currency query when the DI settings port is mounted
const hasSettingsPort = Boolean(inject(SETTINGS_PORT_KEY, null));
const baseCurrencyQuery = hasSettingsPort ? useBaseCurrencyQuery() : null;
const displayCurrency = computed(() => baseCurrencyQuery?.data.value ?? "EUR");

// Optional demo control — only provided when VITE_DEMO_MODE === 'true'
const demoControl = inject(DEMO_CONTROL_KEY, null);
const isDemoMode = computed(() => Boolean(demoControl?.isDemo));
let queryCache: ReturnType<typeof useQueryCache> | null = null;
if (demoControl?.isDemo) {
  try {
    queryCache = useQueryCache();
  } catch {
    queryCache = null;
  }
}

function handleResetDemo(closeDrawer = false): void {
  if (!demoControl?.isDemo) return;
  demoControl.reset();
  void queryCache?.invalidateQueries();
  toast.info(t("demo.notice.resetComplete"));
  if (closeDrawer) {
    closeMobile();
  }
}

// Active route & nested sub-link matching
const isPortfolioActive = computed(() => route.path === "/");
const isPortfolioHoldingsActive = computed(
  () => isPortfolioActive.value && route.query.tab !== "metrics",
);
const isPortfolioMetricsActive = computed(
  () => isPortfolioActive.value && route.query.tab === "metrics",
);

const isTaxActive = computed(() => route.path.startsWith("/tax"));
const isTaxSpotActive = computed(
  () =>
    isTaxActive.value &&
    route.query.tab !== "report" &&
    route.query.market !== "futures",
);
const isTaxDerivativesActive = computed(
  () =>
    isTaxActive.value &&
    route.query.tab !== "report" &&
    route.query.market === "futures",
);
const isTaxReportActive = computed(
  () => isTaxActive.value && route.query.tab === "report",
);

const isSettingsActive = computed(() => route.path.startsWith("/settings"));
const isSettingsLocaleActive = computed(
  () =>
    isSettingsActive.value &&
    (!route.hash || route.hash === "#settings-locale"),
);
const isSettingsVaultActive = computed(
  () => isSettingsActive.value && route.hash === "#vault-credentials",
);
const isSettingsAdvisorActive = computed(
  () => isSettingsActive.value && route.hash === "#advisor-settings",
);

function closeMobile(): void {
  mobileOpen.value = false;
}

function openAdvisorFromMobile(event: Event): void {
  closeMobile();
  const target = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
  toggleAdvisor(target);
}
</script>

<template>
  <!-- Desktop Persistent Collapsible Sidebar (lg+) -->
  <aside
    data-testid="app-sidebar"
    :data-collapsed="String(isCollapsed)"
    :aria-label="t('sidebar.navigation_label')"
    :class="[
      'hidden lg:flex lg:flex-col shrink-0 h-screen sticky top-0 bg-surface-2 transition-[width] duration-200 ease-out overflow-y-auto overflow-x-hidden select-none',
      isCollapsed ? 'w-16 px-2 py-3.5 items-center' : 'w-64 px-3 py-4',
    ]"
  >
    <!-- Brand Lockup + Collapse Toggle -->
    <div
      :class="[
        'w-full shrink-0',
        isCollapsed ? 'flex flex-col items-center gap-2.5 pb-3' : 'px-1.5 pb-3.5',
      ]"
    >
      <div
        :class="[
          'flex items-center w-full',
          isCollapsed ? 'flex-col gap-2' : 'justify-between gap-2',
        ]"
      >
        <RouterLink
          to="/"
          :title="isCollapsed ? t('dashboard.title') : undefined"
          class="flex items-center gap-2.5 min-w-0 transition-opacity hover:opacity-90 cursor-pointer"
        >
          <img
            :src="appLogo"
            alt="Criptofolio"
            class="h-7 w-7 shrink-0 object-contain"
          />
          <span
            v-if="!isCollapsed"
            class="truncate font-sans text-[15px] font-semibold tracking-tight text-fg"
          >
            {{ t("dashboard.title") }}
          </span>
        </RouterLink>

        <button
          type="button"
          data-testid="sidebar-collapse-toggle"
          :aria-label="isCollapsed ? t('sidebar.expand') : t('sidebar.collapse')"
          :title="isCollapsed ? t('sidebar.expand') : t('sidebar.collapse')"
          :aria-expanded="!isCollapsed"
          class="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-surface-3 hover:text-fg transition-colors cursor-pointer"
          @click="toggleCollapsed"
        >
          <PanelLeftOpen v-if="isCollapsed" class="h-4 w-4" />
          <PanelLeftClose v-else class="h-4 w-4" />
        </button>
      </div>

      <!-- Institutional Ledger Live / Demo Pill (Expanded only) -->
      <div
        v-if="!isCollapsed"
        class="mt-2.5 flex items-center justify-between gap-2 rounded-sm border border-border-soft bg-surface px-2.5 py-1.5 shadow-soft"
      >
        <div class="flex min-w-0 items-center gap-2">
          <span
            v-if="isDemoMode"
            class="h-2 w-2 shrink-0 rounded-full bg-warning"
            aria-hidden="true"
          />
          <span
            v-else
            class="h-2 w-2 shrink-0 rounded-full bg-profit shadow-[0_0_0_3px_var(--color-profit-soft)] motion-safe:animate-pulse"
            aria-hidden="true"
          />
          <span
            class="truncate font-mono text-[9.5px] font-semibold uppercase tracking-[0.14em] text-fg-2"
          >
            {{ t("sidebar.workspace_badge") }}
          </span>
        </div>
        <span
          v-if="isDemoMode"
          data-testid="demo-badge"
          class="shrink-0 rounded-sm bg-warning-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-warning"
        >
          {{ t("demo.badge") }}
        </span>
        <span
          v-else
          class="shrink-0 font-mono text-[9px] font-semibold uppercase tracking-wider text-profit"
        >
          {{ t("sidebar.live_tag") }}
        </span>
      </div>
    </div>

    <!-- Main Navigation Tree -->
    <nav class="flex-1 w-full flex flex-col gap-4 py-1 min-h-0">
      <!-- WORKSPACE GROUP -->
      <div class="w-full">
        <div
          v-if="!isCollapsed"
          class="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
        >
          {{ t("sidebar.group.workspace") }}
        </div>
        <ul :class="['flex flex-col gap-1', isCollapsed && 'items-center']">
          <!-- Portfolio -->
          <li class="w-full flex flex-col">
            <RouterLink
              to="/"
              data-testid="nav-portfolio"
              :title="isCollapsed ? t('navbar.portfolio') : undefined"
              :aria-label="t('navbar.portfolio')"
              :class="[
                'flex items-center rounded-md border text-[13px] transition-colors cursor-pointer',
                isCollapsed
                  ? 'h-9 w-9 mx-auto justify-center'
                  : 'gap-2.5 px-2.5 py-2',
                isPortfolioActive
                  ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                  : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
              ]"
            >
              <PieChart class="h-4 w-4 shrink-0" />
              <span v-if="!isCollapsed" class="truncate">{{
                t("navbar.portfolio")
              }}</span>
            </RouterLink>

            <ul
              v-if="!isCollapsed"
              class="ml-4 mt-1 mb-1.5 flex flex-col gap-0.5 border-l border-border pl-2.5"
            >
              <li>
                <RouterLink
                  to="/"
                  data-testid="subnav-portfolio-holdings"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isPortfolioHoldingsActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.holdings_lots") }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/?tab=metrics"
                  data-testid="subnav-portfolio-metrics"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isPortfolioMetricsActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.analytics_risk") }}
                </RouterLink>
              </li>
            </ul>
          </li>

          <!-- Tax Report -->
          <li class="w-full flex flex-col">
            <RouterLink
              to="/tax"
              data-testid="nav-tax"
              :title="isCollapsed ? t('tax.title') : undefined"
              :aria-label="t('tax.title')"
              :class="[
                'flex items-center rounded-md border text-[13px] transition-colors cursor-pointer',
                isCollapsed
                  ? 'h-9 w-9 mx-auto justify-center'
                  : 'gap-2.5 px-2.5 py-2',
                isTaxActive
                  ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                  : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
              ]"
            >
              <Landmark class="h-4 w-4 shrink-0" />
              <span v-if="!isCollapsed" class="truncate">{{
                t("tax.title")
              }}</span>
            </RouterLink>

            <ul
              v-if="!isCollapsed"
              class="ml-4 mt-1 mb-1.5 flex flex-col gap-0.5 border-l border-border pl-2.5"
            >
              <li>
                <RouterLink
                  to="/tax?tab=ledgers&market=spot"
                  data-testid="subnav-tax-spot"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isTaxSpotActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.spot_ledger") }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/tax?tab=ledgers&market=futures"
                  data-testid="subnav-tax-derivatives"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isTaxDerivativesActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.derivatives") }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/tax?tab=report"
                  data-testid="subnav-tax-report"
                  :class="[
                    'flex items-center justify-between rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isTaxReportActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  <span>{{ t("sidebar.nav.fiscal_report") }}</span>
                  <span class="font-mono text-[10px] text-muted-2">FIFO</span>
                </RouterLink>
              </li>
            </ul>
          </li>
        </ul>
      </div>

      <!-- CONFIGURATION GROUP -->
      <div class="w-full">
        <div
          v-if="!isCollapsed"
          class="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
        >
          {{ t("sidebar.group.configuration") }}
        </div>
        <div
          v-else
          class="mx-auto mb-2 h-px w-6 bg-border"
          aria-hidden="true"
        />
        <ul :class="['flex flex-col gap-1', isCollapsed && 'items-center']">
          <li class="w-full flex flex-col">
            <RouterLink
              to="/settings"
              data-testid="nav-settings"
              :title="isCollapsed ? t('navbar.settings') : undefined"
              :aria-label="t('navbar.settings')"
              :class="[
                'flex items-center rounded-md border text-[13px] transition-colors cursor-pointer',
                isCollapsed
                  ? 'h-9 w-9 mx-auto justify-center'
                  : 'gap-2.5 px-2.5 py-2',
                isSettingsActive
                  ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                  : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
              ]"
            >
              <Settings class="h-4 w-4 shrink-0" />
              <span v-if="!isCollapsed" class="truncate">{{
                t("navbar.settings")
              }}</span>
            </RouterLink>

            <ul
              v-if="!isCollapsed"
              class="ml-4 mt-1 flex flex-col gap-0.5 border-l border-border pl-2.5"
            >
              <li>
                <RouterLink
                  to="/settings#settings-locale"
                  data-testid="subnav-settings-locale"
                  :class="[
                    'flex items-center justify-between rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isSettingsLocaleActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  <span>{{ t("sidebar.nav.currency_locale") }}</span>
                  <span class="font-mono text-[10px] tabular-nums text-muted-2">
                    {{ displayCurrency }}
                  </span>
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/settings#vault-credentials"
                  data-testid="subnav-settings-vault"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isSettingsVaultActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.vault") }}
                </RouterLink>
              </li>
              <li>
                <RouterLink
                  to="/settings#advisor-settings"
                  data-testid="subnav-settings-advisor"
                  :class="[
                    'flex items-center rounded-sm px-2.5 py-1.5 text-[12.5px] transition-colors',
                    isSettingsAdvisorActive
                      ? 'bg-brand-soft text-fg font-semibold'
                      : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                >
                  {{ t("sidebar.nav.ai_advisor") }}
                </RouterLink>
              </li>
            </ul>
          </li>
        </ul>
      </div>
    </nav>

    <!-- Footer: AI Advisor Quick-Launch Card + Currency / Stream Status -->
    <div
      :class="[
        'mt-auto w-full shrink-0 pt-3 flex flex-col gap-2',
        isCollapsed && 'items-center',
      ]"
    >
      <!-- Expanded AI Advisor Launch Card -->
      <button
        v-if="!isCollapsed"
        ref="advisorTrigger"
        type="button"
        data-testid="advisor-trigger"
        :title="t('advisor.open')"
        :aria-label="t('advisor.open')"
        :aria-expanded="isAdvisorOpen"
        :class="[
          'w-full flex items-center justify-between gap-2.5 rounded-lg border px-2.5 py-2.5 text-left transition-all cursor-pointer shadow-soft',
          isAdvisorOpen
            ? 'bg-brand-soft border-brand-medium'
            : 'bg-surface border-border-soft hover:border-border-medium hover:shadow-card',
        ]"
        @click="toggleAdvisor(advisorTrigger)"
      >
        <div class="flex items-center gap-2.5 min-w-0">
          <span
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border-soft bg-surface-3 text-fg"
          >
            <Sparkles class="h-3.5 w-3.5" />
          </span>
          <div class="min-w-0">
            <div class="truncate text-xs font-semibold text-fg leading-tight">
              {{ t("sidebar.nav.ai_advisor") }}
            </div>
            <div class="truncate text-[11px] text-muted leading-tight mt-0.5">
              {{ t("sidebar.advisor.subtitle") }}
            </div>
          </div>
        </div>
        <kbd
          class="shrink-0 rounded border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted"
        >
          ⌘/
        </kbd>
      </button>

      <!-- Collapsed AI Advisor Rail Icon -->
      <button
        v-else
        ref="advisorTrigger"
        type="button"
        data-testid="advisor-trigger"
        :title="t('advisor.open')"
        :aria-label="t('advisor.open')"
        :aria-expanded="isAdvisorOpen"
        :class="[
          'flex h-9 w-9 items-center justify-center rounded-md border transition-colors cursor-pointer shadow-soft',
          isAdvisorOpen
            ? 'bg-brand-soft border-brand-medium text-fg'
            : 'bg-surface border-border-soft text-muted hover:text-fg hover:border-border-medium',
        ]"
        @click="toggleAdvisor(advisorTrigger)"
      >
        <Sparkles class="h-4 w-4" />
      </button>

      <!-- Demo Reset Control (only in demo mode) -->
      <button
        v-if="isDemoMode && !isCollapsed"
        type="button"
        data-testid="demo-reset-button"
        :title="t('demo.actions.resetTitle')"
        :aria-label="t('demo.actions.resetTitle')"
        class="w-full flex items-center justify-center gap-2 rounded-md border border-border-soft bg-surface px-2.5 py-1.5 text-xs font-medium text-fg-2 hover:bg-surface-3 hover:text-fg transition-colors cursor-pointer"
        @click="handleResetDemo()"
      >
        <RotateCcw class="h-3.5 w-3.5 shrink-0" />
        <span class="truncate">{{ t("demo.actions.reset") }}</span>
      </button>

      <div
        v-else-if="isDemoMode && isCollapsed"
        class="flex flex-col items-center gap-1.5"
      >
        <span
          data-testid="demo-badge"
          :title="t('demo.status.simulatedFeed')"
          class="rounded-sm bg-warning-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-warning"
        >
          {{ t("demo.badge") }}
        </span>
        <button
          type="button"
          data-testid="demo-reset-button"
          :title="t('demo.actions.resetTitle')"
          :aria-label="t('demo.actions.resetTitle')"
          class="flex h-9 w-9 items-center justify-center rounded-md border border-border-soft bg-surface text-muted hover:bg-surface-3 hover:text-fg transition-colors cursor-pointer"
          @click="handleResetDemo()"
        >
          <RotateCcw class="h-4 w-4" />
        </button>
      </div>

      <!-- Currency & Market Stream Status Strip -->
      <div
        v-if="!isCollapsed"
        class="flex items-center justify-between gap-2 border-t border-border-soft px-2 pt-2 text-[11px] text-muted"
      >
        <RouterLink
          to="/settings#settings-locale"
          class="inline-flex items-center gap-1.5 rounded px-1 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-fg-2 hover:bg-surface-3 transition-colors"
          :title="t('settings.currency.title')"
        >
          <Coins class="h-3.5 w-3.5 text-muted" />
          <span>{{ displayCurrency }}</span>
        </RouterLink>
        <span
          class="inline-flex items-center gap-1.5 font-mono text-[10px] text-muted"
          :title="isDemoMode ? t('demo.status.simulatedFeed') : t('sidebar.stream.label')"
        >
          <span
            :class="[
              'h-1.5 w-1.5 rounded-full',
              isDemoMode ? 'bg-warning' : 'bg-profit',
            ]"
            aria-hidden="true"
          />
          <span>{{
            isDemoMode
              ? t("demo.status.simulatedFeed")
              : t("market.stream.connected")
          }}</span>
        </span>
      </div>

      <!-- Collapsed Status Dot + Currency -->
      <RouterLink
        v-else
        to="/settings#settings-locale"
        :title="`${t('settings.currency.title')}: ${displayCurrency} · ${isDemoMode ? t('demo.status.simulatedFeed') : t('market.stream.connected')}`"
        class="flex flex-col items-center gap-1 rounded-sm px-1.5 py-1 hover:bg-surface-3 transition-colors"
      >
        <span
          :class="[
            'h-1.5 w-1.5 rounded-full',
            isDemoMode ? 'bg-warning' : 'bg-profit',
          ]"
          aria-hidden="true"
        />
        <span class="font-mono text-[9.5px] font-semibold tabular-nums text-muted">
          {{ displayCurrency }}
        </span>
      </RouterLink>
    </div>
  </aside>

  <!-- Mobile Slide-Over Navigation Sheet (< 1024px) -->
  <Sheet :open="mobileOpen" @update:open="(val) => (mobileOpen = val)">
    <SheetContent
      side="left"
      hide-close
      class="flex w-64 max-w-[85vw] flex-col gap-0 border-r border-border-soft bg-surface-2 p-0 shadow-modal"
    >
      <SheetTitle class="sr-only">{{ t("sidebar.navigation_label") }}</SheetTitle>
      <SheetDescription class="sr-only">{{
        t("sidebar.workspace_badge")
      }}</SheetDescription>

      <div class="flex h-full flex-col overflow-y-auto px-3 py-4">
        <div class="flex items-center justify-between px-1.5 pb-3.5">
          <RouterLink
            to="/"
            class="flex items-center gap-2.5"
            @click="closeMobile"
          >
            <img
              :src="appLogo"
              alt="Criptofolio"
              class="h-7 w-7 shrink-0 object-contain"
            />
            <span class="font-sans text-[15px] font-semibold tracking-tight text-fg">
              {{ t("dashboard.title") }}
            </span>
            <span
              v-if="isDemoMode"
              data-testid="mobile-demo-badge"
              class="rounded-sm bg-warning-soft px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-widest text-warning"
            >
              {{ t("demo.badge") }}
            </span>
          </RouterLink>
          <button
            type="button"
            :aria-label="t('sidebar.close_menu')"
            class="flex h-7 w-7 items-center justify-center rounded-sm text-muted hover:bg-surface-3 hover:text-fg"
            @click="closeMobile"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <nav class="flex-1 flex flex-col gap-4 py-1">
          <div>
            <div
              class="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
            >
              {{ t("sidebar.group.workspace") }}
            </div>
            <ul class="flex flex-col gap-1">
              <li>
                <RouterLink
                  to="/"
                  :class="[
                    'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px]',
                    isPortfolioActive
                      ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                      : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                  @click="closeMobile"
                >
                  <PieChart class="h-4 w-4 shrink-0" />
                  <span>{{ t("navbar.portfolio") }}</span>
                </RouterLink>
                <ul class="ml-4 mt-1 mb-1.5 flex flex-col gap-0.5 border-l border-border pl-2.5">
                  <li>
                    <RouterLink
                      to="/"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isPortfolioHoldingsActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.holdings_lots") }}
                    </RouterLink>
                  </li>
                  <li>
                    <RouterLink
                      to="/?tab=metrics"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isPortfolioMetricsActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.analytics_risk") }}
                    </RouterLink>
                  </li>
                </ul>
              </li>

              <li>
                <RouterLink
                  to="/tax"
                  :class="[
                    'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px]',
                    isTaxActive
                      ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                      : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                  @click="closeMobile"
                >
                  <Landmark class="h-4 w-4 shrink-0" />
                  <span>{{ t("tax.title") }}</span>
                </RouterLink>
                <ul class="ml-4 mt-1 mb-1.5 flex flex-col gap-0.5 border-l border-border pl-2.5">
                  <li>
                    <RouterLink
                      to="/tax?tab=ledgers&market=spot"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isTaxSpotActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.spot_ledger") }}
                    </RouterLink>
                  </li>
                  <li>
                    <RouterLink
                      to="/tax?tab=ledgers&market=futures"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isTaxDerivativesActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.derivatives") }}
                    </RouterLink>
                  </li>
                  <li>
                    <RouterLink
                      to="/tax?tab=report"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isTaxReportActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.fiscal_report") }}
                    </RouterLink>
                  </li>
                </ul>
              </li>
            </ul>
          </div>

          <div>
            <div
              class="px-2.5 pb-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-2"
            >
              {{ t("sidebar.group.configuration") }}
            </div>
            <ul class="flex flex-col gap-1">
              <li>
                <RouterLink
                  to="/settings"
                  :class="[
                    'flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-[13px]',
                    isSettingsActive
                      ? 'bg-surface text-fg border-border-soft shadow-soft font-semibold'
                      : 'border-transparent text-muted hover:bg-surface-3 hover:text-fg font-medium',
                  ]"
                  @click="closeMobile"
                >
                  <Settings class="h-4 w-4 shrink-0" />
                  <span>{{ t("navbar.settings") }}</span>
                </RouterLink>
                <ul class="ml-4 mt-1 flex flex-col gap-0.5 border-l border-border pl-2.5">
                  <li>
                    <RouterLink
                      to="/settings#settings-locale"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isSettingsLocaleActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.currency_locale") }}
                    </RouterLink>
                  </li>
                  <li>
                    <RouterLink
                      to="/settings#vault-credentials"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isSettingsVaultActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.vault") }}
                    </RouterLink>
                  </li>
                  <li>
                    <RouterLink
                      to="/settings#advisor-settings"
                      :class="[
                        'block rounded-sm px-2.5 py-1.5 text-[12.5px]',
                        isSettingsAdvisorActive
                          ? 'bg-brand-soft text-fg font-semibold'
                          : 'text-muted hover:bg-surface-3 hover:text-fg font-medium',
                      ]"
                      @click="closeMobile"
                    >
                      {{ t("sidebar.nav.ai_advisor") }}
                    </RouterLink>
                  </li>
                </ul>
              </li>
            </ul>
          </div>
        </nav>

        <div class="mt-auto pt-3 flex flex-col gap-2">
          <button
            type="button"
            data-testid="mobile-advisor-trigger"
            class="w-full flex items-center gap-2.5 rounded-lg border border-border-soft bg-surface px-2.5 py-2.5 text-left shadow-soft"
            @click="openAdvisorFromMobile"
          >
            <span
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border-soft bg-surface-3 text-fg"
            >
              <Sparkles class="h-3.5 w-3.5" />
            </span>
            <div class="min-w-0">
              <div class="truncate text-xs font-semibold text-fg leading-tight">
                {{ t("sidebar.nav.ai_advisor") }}
              </div>
              <div class="truncate text-[11px] text-muted leading-tight mt-0.5">
                {{ t("sidebar.advisor.subtitle") }}
              </div>
            </div>
          </button>

          <button
            v-if="isDemoMode"
            type="button"
            data-testid="mobile-demo-reset-button"
            :title="t('demo.actions.resetTitle')"
            :aria-label="t('demo.actions.resetTitle')"
            class="w-full flex items-center justify-center gap-2 rounded-md border border-border-soft bg-surface px-2.5 py-1.5 text-xs font-medium text-fg-2 hover:bg-surface-3 hover:text-fg transition-colors cursor-pointer"
            @click="handleResetDemo(true)"
          >
            <RotateCcw class="h-3.5 w-3.5 shrink-0" />
            <span class="truncate">{{ t("demo.actions.reset") }}</span>
          </button>

          <div
            class="flex items-center justify-between border-t border-border-soft px-2 pt-2 text-[11px] text-muted"
          >
            <span class="font-mono font-semibold tabular-nums text-fg-2">{{
              displayCurrency
            }}</span>
            <span class="inline-flex items-center gap-1.5 font-mono text-[10px]">
              <span
                :class="[
                  'h-1.5 w-1.5 rounded-full',
                  isDemoMode ? 'bg-warning' : 'bg-profit',
                ]"
                aria-hidden="true"
              />
              <span>{{
                isDemoMode
                  ? t("demo.status.simulatedFeed")
                  : t("market.stream.connected")
              }}</span>
            </span>
          </div>
        </div>
      </div>
    </SheetContent>
  </Sheet>
</template>
