import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { createPinia } from "pinia";
import { PiniaColada, useQueryCache } from "@pinia/colada";
import { toast } from "vue-sonner";
import AppSidebar from "../AppSidebar.vue";
import WorkspaceHeader from "../WorkspaceHeader.vue";
import appSidebarSource from "../AppSidebar.vue?raw";
import workspaceHeaderSource from "../WorkspaceHeader.vue?raw";
import { en } from "@/i18n/dictionaries/en";
import { useAdvisorPanel } from "@/composables/useAdvisorPanel";
import { countBrandUses } from "@/__tests__/brand-budget.spec";
import { DEMO_CONTROL_KEY, type DemoControl } from "@/core/injectionKeys";

vi.mock("@/composables/useI18n", () => ({
  useI18n: () => ({
    t: (key: string) => en[key] ?? key,
  }),
}));

vi.mock("vue-sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const STORAGE_KEY = "criptofolio.sidebar.collapsed";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

let memoryStorage: Storage;

async function mountSidebar(
  initialPath = "/",
  options: {
    demoControl?: DemoControl;
    mobileOpen?: boolean;
    withQueryCache?: boolean;
  } = {},
) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: { template: "<div />" } },
      { path: "/tax", component: { template: "<div />" } },
      { path: "/settings", component: { template: "<div />" } },
    ],
  });

  await router.push(initialPath);
  await router.isReady();

  const pinia = options.withQueryCache ? createPinia() : null;
  const plugins = pinia ? [router, pinia, PiniaColada] : [router];
  const provide = options.demoControl
    ? { [DEMO_CONTROL_KEY as symbol]: options.demoControl }
    : undefined;

  return {
    wrapper: mount(AppSidebar, {
      attachTo: options.mobileOpen ? document.body : undefined,
      props: options.mobileOpen !== undefined ? { mobileOpen: options.mobileOpen } : undefined,
      global: {
        plugins,
        provide,
      },
    }),
    pinia,
  };
}

describe("AppSidebar", () => {
  beforeEach(() => {
    memoryStorage = createMemoryStorage();
    Object.defineProperty(window, "localStorage", {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    useAdvisorPanel().close();
    memoryStorage.clear();
    vi.clearAllMocks();
  });

  it("renders expanded (w-64) by default with nested quick-jump links", async () => {
    const { wrapper } = await mountSidebar("/");
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.exists()).toBe(true);
    expect(sidebar.attributes("data-collapsed")).toBe("false");
    expect(sidebar.classes()).toContain("w-64");

    // Brand & live ledger badge (preserves original Criptofolio logo sizing)
    const logoImg = sidebar.find('img[alt="Criptofolio"]');
    expect(logoImg.exists()).toBe(true);
    expect(logoImg.classes()).toContain("h-7");
    expect(logoImg.classes()).toContain("w-7");
    expect(sidebar.text()).toContain(en["sidebar.workspace_badge"]);

    // Main nav & nested quick-jump sub-links
    expect(sidebar.find('[data-testid="nav-portfolio"]').exists()).toBe(true);
    expect(sidebar.find('[data-testid="subnav-portfolio-holdings"]').exists()).toBe(true);
    expect(sidebar.find('[data-testid="subnav-portfolio-metrics"]').exists()).toBe(true);

    expect(sidebar.find('[data-testid="nav-tax"]').exists()).toBe(true);
    expect(sidebar.find('[data-testid="subnav-tax-spot"]').attributes("href")).toBe(
      "/tax?tab=ledgers&market=spot",
    );
    expect(sidebar.find('[data-testid="subnav-tax-derivatives"]').attributes("href")).toBe(
      "/tax?tab=ledgers&market=futures",
    );
    expect(sidebar.find('[data-testid="subnav-tax-report"]').attributes("href")).toBe(
      "/tax?tab=report",
    );

    expect(sidebar.find('[data-testid="nav-settings"]').exists()).toBe(true);
    expect(sidebar.find('[data-testid="subnav-settings-locale"]').attributes("href")).toBe(
      "/settings#settings-locale",
    );
    expect(sidebar.find('[data-testid="subnav-settings-vault"]').attributes("href")).toBe(
      "/settings#vault-credentials",
    );
    expect(sidebar.find('[data-testid="subnav-settings-advisor"]').attributes("href")).toBe(
      "/settings#advisor-settings",
    );
  });

  it("toggles between expanded (w-64) and collapsed icon rail (w-16) and persists to localStorage", async () => {
    const { wrapper } = await mountSidebar("/");
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');
    const toggleBtn = wrapper.find('[data-testid="sidebar-collapse-toggle"]');

    expect(toggleBtn.attributes("aria-expanded")).toBe("true");
    await toggleBtn.trigger("click");

    expect(sidebar.attributes("data-collapsed")).toBe("true");
    expect(sidebar.classes()).toContain("w-16");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("true");
    expect(toggleBtn.attributes("aria-expanded")).toBe("false");

    // Nested sub-links hidden cleanly when collapsed; icon links carry titles
    expect(sidebar.find('[data-testid="subnav-tax-spot"]').exists()).toBe(false);
    expect(sidebar.find('[data-testid="nav-portfolio"]').attributes("title")).toBe(
      en["navbar.portfolio"],
    );
    expect(sidebar.find('[data-testid="nav-tax"]').attributes("title")).toBe(en["tax.title"]);
    expect(sidebar.find('[data-testid="nav-settings"]').attributes("title")).toBe(
      en["navbar.settings"],
    );

    // Toggle back to expanded
    await toggleBtn.trigger("click");
    expect(sidebar.attributes("data-collapsed")).toBe("false");
    expect(sidebar.classes()).toContain("w-64");
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe("false");
  });

  it("hydrates collapsed state from localStorage on mount", async () => {
    window.localStorage.setItem(STORAGE_KEY, "true");
    const { wrapper } = await mountSidebar("/tax?tab=report");
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.attributes("data-collapsed")).toBe("true");
    expect(sidebar.classes()).toContain("w-16");
  });

  it("highlights the active nested sub-link matching route query or hash", async () => {
    const { wrapper: taxWrapper } = await mountSidebar("/tax?tab=ledgers&market=futures");
    expect(
      taxWrapper.find('[data-testid="subnav-tax-derivatives"]').classes(),
    ).toContain("bg-brand-soft");
    expect(
      taxWrapper.find('[data-testid="subnav-tax-spot"]').classes(),
    ).not.toContain("bg-brand-soft");

    const { wrapper: settingsWrapper } = await mountSidebar("/settings#vault-credentials");
    expect(
      settingsWrapper.find('[data-testid="subnav-settings-vault"]').classes(),
    ).toContain("bg-brand-soft");
  });

  it("opens and toggles the AI Advisor panel from the sidebar footer trigger", async () => {
    const { wrapper } = await mountSidebar("/");
    const trigger = wrapper.find('[data-testid="advisor-trigger"]');

    expect(trigger.exists()).toBe(true);
    expect(trigger.element.tagName).toBe("BUTTON");
    expect(trigger.attributes("aria-label")).toBe(en["advisor.open"]);
    expect(trigger.attributes("aria-expanded")).toBe("false");

    await trigger.trigger("click");
    expect(useAdvisorPanel().isOpen.value).toBe(true);
    expect(trigger.attributes("aria-expanded")).toBe("true");
  });

  it("spends zero resting saturated brand utilities in layout chrome", () => {
    expect(countBrandUses(appSidebarSource)).toBe(0);
    expect(countBrandUses(workspaceHeaderSource)).toBe(0);
  });

  it("hides demo badge and reset controls when DEMO_CONTROL_KEY is not provided", async () => {
    const { wrapper } = await mountSidebar("/");
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.find('[data-testid="demo-badge"]').exists()).toBe(false);
    expect(sidebar.find('[data-testid="demo-reset-button"]').exists()).toBe(false);
    expect(sidebar.text()).toContain(en["sidebar.live_tag"]);
    expect(sidebar.text()).toContain(en["market.stream.connected"]);
  });

  it("hides Institutional Ledger pill and warning dot while rendering simulated feed text and Reset Demo control in expanded desktop mode", async () => {
    const reset = vi.fn();
    const { wrapper, pinia } = await mountSidebar("/", {
      demoControl: { isDemo: true, reset },
      withQueryCache: true,
    });
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.text()).not.toContain(en["sidebar.workspace_badge"]);
    expect(sidebar.text()).not.toContain(en["sidebar.live_tag"]);
    expect(sidebar.find('[data-testid="demo-badge"]').exists()).toBe(false);
    expect(sidebar.find(".bg-warning").exists()).toBe(false);
    expect(sidebar.text()).toContain(en["demo.status.simulatedFeed"]);

    const resetBtn = sidebar.find('[data-testid="demo-reset-button"]');
    expect(resetBtn.exists()).toBe(true);
    expect(resetBtn.text()).toContain(en["demo.actions.reset"]);
    expect(resetBtn.attributes("aria-label")).toBe(en["demo.actions.resetTitle"]);

    const queryCache = useQueryCache(pinia!);
    const invalidateSpy = vi.spyOn(queryCache, "invalidateQueries");

    await resetBtn.trigger("click");

    expect(reset).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(en["demo.notice.resetComplete"]);
  });

  it("renders semantic DEMO badge and accessible Reset Demo icon button without warning dot in collapsed desktop rail (w-16)", async () => {
    window.localStorage.setItem(STORAGE_KEY, "true");
    const reset = vi.fn();
    const { wrapper, pinia } = await mountSidebar("/", {
      demoControl: { isDemo: true, reset },
      withQueryCache: true,
    });
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.attributes("data-collapsed")).toBe("true");
    expect(sidebar.find(".bg-warning").exists()).toBe(false);

    const demoBadge = sidebar.find('[data-testid="demo-badge"]');
    expect(demoBadge.exists()).toBe(true);
    expect(demoBadge.text()).toBe(en["demo.badge"]);
    expect(demoBadge.classes()).toContain("bg-warning-soft");
    expect(demoBadge.classes()).toContain("text-warning");

    const resetBtn = sidebar.find('[data-testid="demo-reset-button"]');
    expect(resetBtn.exists()).toBe(true);
    expect(resetBtn.attributes("title")).toBe(en["demo.actions.resetTitle"]);
    expect(resetBtn.attributes("aria-label")).toBe(en["demo.actions.resetTitle"]);

    const queryCache = useQueryCache(pinia!);
    const invalidateSpy = vi.spyOn(queryCache, "invalidateQueries");

    await resetBtn.trigger("click");

    expect(reset).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith(en["demo.notice.resetComplete"]);
  });

  it("renders DEMO badge, simulated feed text without warning dot, and Reset Demo button inside the mobile sheet drawer", async () => {
    const reset = vi.fn();
    const { wrapper, pinia } = await mountSidebar("/", {
      demoControl: { isDemo: true, reset },
      mobileOpen: true,
      withQueryCache: true,
    });

    try {
      const mobileBadge = document.body.querySelector('[data-testid="mobile-demo-badge"]');
      const mobileResetBtn = document.body.querySelector<HTMLButtonElement>(
        '[data-testid="mobile-demo-reset-button"]',
      );

      expect(mobileBadge).not.toBeNull();
      expect(mobileBadge?.textContent?.trim()).toBe(en["demo.badge"]);
      expect(mobileBadge?.classList.contains("bg-warning-soft")).toBe(true);
      expect(mobileBadge?.classList.contains("text-warning")).toBe(true);
      expect(document.body.textContent).toContain(en["demo.status.simulatedFeed"]);
      expect(document.body.querySelector(".bg-warning")).toBeNull();

      expect(mobileResetBtn).not.toBeNull();
      expect(mobileResetBtn?.getAttribute("aria-label")).toBe(en["demo.actions.resetTitle"]);

      const queryCache = useQueryCache(pinia!);
      const invalidateSpy = vi.spyOn(queryCache, "invalidateQueries");

      mobileResetBtn?.click();

      expect(reset).toHaveBeenCalledTimes(1);
      expect(invalidateSpy).toHaveBeenCalledTimes(1);
      expect(toast.info).toHaveBeenCalledWith(en["demo.notice.resetComplete"]);
    } finally {
      wrapper.unmount();
    }
  });
});

describe("WorkspaceHeader", () => {
  it("renders mono kicker, bold title, optional subtitle, and actions slot", () => {
    const wrapper = mount(WorkspaceHeader, {
      props: {
        kicker: "PORTFOLIO · LIVE VALUATION",
        title: "Portfolio",
        subtitle: "Holdings and risk analytics",
      },
      slots: {
        actions: '<button data-testid="ctx-action">Sync</button>',
      },
    });

    expect(wrapper.text()).toContain("PORTFOLIO · LIVE VALUATION");
    expect(wrapper.find("h1").text()).toBe("Portfolio");
    expect(wrapper.text()).toContain("Holdings and risk analytics");
    expect(wrapper.find('[data-testid="ctx-action"]').exists()).toBe(true);
  });
});
