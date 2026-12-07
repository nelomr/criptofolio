import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import AppSidebar from "../AppSidebar.vue";
import WorkspaceHeader from "../WorkspaceHeader.vue";
import appSidebarSource from "../AppSidebar.vue?raw";
import workspaceHeaderSource from "../WorkspaceHeader.vue?raw";
import { en } from "@/i18n/dictionaries/en";
import { useAdvisorPanel } from "@/composables/useAdvisorPanel";
import { countBrandUses } from "@/__tests__/brand-budget.spec";

vi.mock("@/composables/useI18n", () => ({
  useI18n: () => ({
    t: (key: string) => en[key] ?? key,
  }),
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

async function mountSidebar(initialPath = "/") {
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

  return mount(AppSidebar, {
    global: {
      plugins: [router],
    },
  });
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
  });

  it("renders expanded (w-64) by default with nested quick-jump links", async () => {
    const wrapper = await mountSidebar("/");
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
    const wrapper = await mountSidebar("/");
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
    const wrapper = await mountSidebar("/tax?tab=report");
    const sidebar = wrapper.find('[data-testid="app-sidebar"]');

    expect(sidebar.attributes("data-collapsed")).toBe("true");
    expect(sidebar.classes()).toContain("w-16");
  });

  it("highlights the active nested sub-link matching route query or hash", async () => {
    const taxWrapper = await mountSidebar("/tax?tab=ledgers&market=futures");
    expect(
      taxWrapper.find('[data-testid="subnav-tax-derivatives"]').classes(),
    ).toContain("bg-brand-soft");
    expect(
      taxWrapper.find('[data-testid="subnav-tax-spot"]').classes(),
    ).not.toContain("bg-brand-soft");

    const settingsWrapper = await mountSidebar("/settings#vault-credentials");
    expect(
      settingsWrapper.find('[data-testid="subnav-settings-vault"]').classes(),
    ).toContain("bg-brand-soft");
  });

  it("opens and toggles the AI Advisor panel from the sidebar footer trigger", async () => {
    const wrapper = await mountSidebar("/");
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
