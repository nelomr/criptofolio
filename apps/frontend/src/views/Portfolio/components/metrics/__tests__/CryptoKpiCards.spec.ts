import { describe, it, expect, vi, beforeEach } from "vitest";
import { mount } from "@vue/test-utils";
import CryptoKpiCards from "@/views/Portfolio/components/metrics/CryptoKpiCards.vue";
import { ref } from "vue";
import { CRYPTO_METRICS_PORT_KEY, I18N_PORT_KEY } from "@/core/injectionKeys";

const mockKpiData = ref<Record<string, unknown>>({});

vi.mock("@pinia/colada", () => {
  return {
    useQuery: vi.fn(() => {
      return {
        data: mockKpiData,
        isLoading: ref(false),
        error: ref(null),
      };
    }),
  };
});

function createDefaultKpis(): Record<string, unknown> {
  return {
    totalEquityFiat: 10000,
    totalCostBasisFiat: 8500,
    totalUnrealizedPnlFiat: 1500,
    totalRealizedPnlFiat: 0,
    totalRoiPercent: 15.5,
    totalRoiFiat: 1500,
    delta24hFiat: 100,
    investedFiat: 8500,
    excludedFlaggedLots: 0,
    maxDrawdownPercent: -5.2,
    maxDrawdownFiat: -500,
    recoveredFiat: 100,
    winRatePercent: 65,
    winningTrades: 13,
    losingTrades: 7,
    totalTrades: 20,
    averageR: 1.5,
    portfolioDispersion: 12.3,
    bestAsset: {
      symbol: "BTC",
      name: "Bitcoin",
      allocationPercent: 50,
      roiPercent: 25.5,
    },
    worstAsset: {
      symbol: "XRP",
      name: "Ripple",
      allocationPercent: 10,
      roiPercent: -15.5,
    },
  };
}

describe("CryptoKpiCards.vue", () => {
  beforeEach(() => {
    mockKpiData.value = createDefaultKpis();
  });

  const globalMocks = {
    provide: {
      [CRYPTO_METRICS_PORT_KEY as symbol]: {
        getKpis: vi.fn(),
      },
      [I18N_PORT_KEY as symbol]: {
        translate: (key: string, params?: Record<string, string>) =>
          params ? `${key}:${JSON.stringify(params)}` : key,
        setLanguage: vi.fn(),
        getCurrentLanguage: vi.fn().mockReturnValue("en"),
      },
    },
  };

  it("renders correctly with colada data and no excluded-lots caveat when excludedFlaggedLots is 0", () => {
    const wrapper = mount(CryptoKpiCards, { global: globalMocks });

    expect(wrapper.text()).toContain("BTC");
    expect(wrapper.text()).toContain("XRP");
    expect(wrapper.text()).toContain("+15.50%");
    expect(wrapper.find('[data-testid="kpi-excluded-lots-caveat"]').exists()).toBe(false);
  });

  it("renders em-dash for withheld ROI and a text-warning caveat when excludedFlaggedLots > 0 and ROI is null", () => {
    mockKpiData.value = {
      ...createDefaultKpis(),
      totalCostBasisFiat: null,
      totalUnrealizedPnlFiat: null,
      totalRoiFiat: null,
      totalRoiPercent: null,
      investedFiat: null,
      excludedFlaggedLots: 3,
    };

    const wrapper = mount(CryptoKpiCards, { global: globalMocks });
    const caveat = wrapper.find('[data-testid="kpi-excluded-lots-caveat"]');

    expect(caveat.exists()).toBe(true);
    expect(caveat.classes()).toContain("text-warning");
    expect(caveat.text()).toContain("3");
    expect(wrapper.text()).toContain("—");
    expect(wrapper.text()).not.toContain("+0.00%");
    expect(/\p{Extended_Pictographic}/u.test(wrapper.text())).toBe(false);
  });

  it("renders trusted-lot ROI paired with the text-warning caveat on a partial portfolio", () => {
    mockKpiData.value = {
      ...createDefaultKpis(),
      totalCostBasisFiat: 50000,
      totalUnrealizedPnlFiat: 10000,
      totalRoiFiat: 10000,
      totalRoiPercent: 20,
      investedFiat: 50000,
      excludedFlaggedLots: 2,
    };

    const wrapper = mount(CryptoKpiCards, { global: globalMocks });
    const caveat = wrapper.find('[data-testid="kpi-excluded-lots-caveat"]');

    expect(caveat.exists()).toBe(true);
    expect(caveat.classes()).toContain("text-warning");
    expect(caveat.text()).toContain("2");
    expect(wrapper.text()).toContain("+20.00%");
  });

  it("throws an error if ICryptoMetricsPort is not provided", () => {
    const consoleErrorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    expect(() => {
      mount(CryptoKpiCards, {
        global: {
          provide: {
            [I18N_PORT_KEY as symbol]:
              globalMocks.provide[I18N_PORT_KEY as symbol],
          },
        },
      });
    }).toThrow("ICryptoMetricsPort not provided");

    consoleErrorSpy.mockRestore();
  });
});
