import type { App } from "vue";
import { inject } from "vue";
import type { Pinia } from "pinia";

// --- Hexagonal Architecture: Dependency Injection Setup ---
import {
  PORTFOLIO_PORT_KEY,
  TAX_PORT_KEY,
  I18N_PORT_KEY,
  WALLET_PORT_KEY,
  CRYPTO_METRICS_PORT_KEY,
  SETTINGS_PORT_KEY,
  VAULT_PORT_KEY,
  ADVISOR_PORT_KEY,
  MARKET_DATA_PORT_KEY,
  DEMO_CONTROL_KEY,
} from "@/core/injectionKeys";
import type { ICryptoPortfolioPort } from "@/core/domain/ports/ICryptoPortfolioPort";
import type { ITaxPort } from "@/core/domain/ports/ITaxPort";
import type { IWalletPort } from "@/core/domain/ports/IWalletPort";
import type { ICryptoMetricsPort } from "@/core/domain/ports/ICryptoMetricsPort";
import type { ISettingsPort } from "@/core/domain/ports/ISettingsPort";
import type { IVaultPort } from "@/core/domain/ports/IVaultPort";
import type { IAdvisorPort } from "@/core/domain/ports/IAdvisorPort";
import type { IMarketDataPort } from "@/core/domain/ports/IMarketDataPort";
import { RestCryptoAdapter } from "@/core/infrastructure/adapters/RestCryptoAdapter";
import { RestTaxAdapter } from "@/core/infrastructure/adapters/RestTaxAdapter";
import { RestWalletAdapter } from "@/core/infrastructure/adapters/RestWalletAdapter";
import { RestCryptoMetricsAdapter } from "@/core/infrastructure/adapters/RestCryptoMetricsAdapter";
import { RestSettingsAdapter } from "@/core/infrastructure/adapters/RestSettingsAdapter";
import { RestVaultAdapter } from "@/core/infrastructure/adapters/RestVaultAdapter";
import { RestAdvisorAdapter } from "@/core/infrastructure/adapters/RestAdvisorAdapter";
import { BffMarketDataAdapter } from "@/core/infrastructure/adapters/BffMarketDataAdapter";
import { ReactiveI18nAdapter } from "@/core/infrastructure/i18n/ReactiveI18nAdapter";

/**
 * setupDependencyInjection
 *
 * Configures the Application's Composition Root.
 * Instantiates the HTTP Rest Adapters and wires them into Vue and Pinia.
 * Note: Mocks are now managed exclusively at the BFF layer.
 *
 * Static demo mode: when `import.meta.env.VITE_DEMO_MODE === 'true'` the
 * in-memory demo adapters are lazily loaded via dynamic `import()`. The guard
 * is replaced statically at build time, so non-demo builds dead-code-eliminate
 * the branch and ship zero demo adapter bytes.
 */
export async function setupDependencyInjection(
  app: App,
  pinia: Pinia,
): Promise<void> {
  const lang = import.meta.env.VITE_APP_LANG || "en";
  const i18nAdapter = new ReactiveI18nAdapter(lang);

  // 1. Instantiate infrastructure
  let portfolioPort: ICryptoPortfolioPort;
  let taxPort: ITaxPort;
  let walletPort: IWalletPort;
  let cryptoMetricsPort: ICryptoMetricsPort;
  let settingsPort: ISettingsPort;
  let vaultPort: IVaultPort;
  let advisorPort: IAdvisorPort;
  let marketDataPort: IMarketDataPort;

  if (import.meta.env.VITE_DEMO_MODE === "true") {
    const { createDemoPorts } = await import(
      "@/core/infrastructure/adapters/demo/index"
    );
    const demo = createDemoPorts(i18nAdapter);
    portfolioPort = demo.portfolioPort;
    taxPort = demo.taxPort;
    walletPort = demo.walletPort;
    cryptoMetricsPort = demo.cryptoMetricsPort;
    settingsPort = demo.settingsPort;
    vaultPort = demo.vaultPort;
    advisorPort = demo.advisorPort;
    marketDataPort = demo.marketDataPort;
    app.provide(DEMO_CONTROL_KEY, demo.demoControl);
  } else {
    portfolioPort = new RestCryptoAdapter();
    taxPort = new RestTaxAdapter();
    walletPort = new RestWalletAdapter();
    cryptoMetricsPort = new RestCryptoMetricsAdapter();
    settingsPort = new RestSettingsAdapter();
    vaultPort = new RestVaultAdapter();
    advisorPort = new RestAdvisorAdapter();
    marketDataPort = new BffMarketDataAdapter();
  }

  // 2. Provide ports globally to Vue components via Symbol keys
  app.provide(PORTFOLIO_PORT_KEY, portfolioPort);
  app.provide(TAX_PORT_KEY, taxPort);
  app.provide(I18N_PORT_KEY, i18nAdapter);
  app.provide(WALLET_PORT_KEY, walletPort);
  app.provide(CRYPTO_METRICS_PORT_KEY, cryptoMetricsPort);
  app.provide(SETTINGS_PORT_KEY, settingsPort);
  app.provide(VAULT_PORT_KEY, vaultPort);
  app.provide(ADVISOR_PORT_KEY, advisorPort);
  app.provide(MARKET_DATA_PORT_KEY, marketDataPort);

  // 3. Inject ports directly into Pinia stores
  // This solves the "[Vue warn]: inject() can only be used inside setup()"
  // when stores need to fetch dependencies asynchronously.
  pinia.use(({ app: piniaApp }) => {
    return {
      $portfolioPort: piniaApp.runWithContext(() => {
        const port = inject(PORTFOLIO_PORT_KEY);
        if (!port)
          throw new Error(
            "[DI] PORTFOLIO_PORT_KEY not provided to Vue app context",
          );
        return port;
      }),
      $taxPort: piniaApp.runWithContext(() => {
        const port = inject(TAX_PORT_KEY);
        if (!port)
          throw new Error("[DI] TAX_PORT_KEY not provided to Vue app context");
        return port;
      }),
      $walletPort: piniaApp.runWithContext(() => {
        const port = inject(WALLET_PORT_KEY);
        if (!port)
          throw new Error(
            "[DI] WALLET_PORT_KEY not provided to Vue app context",
          );
        return port;
      }),
      $cryptoMetricsPort: piniaApp.runWithContext(() => {
        const port = inject(CRYPTO_METRICS_PORT_KEY);
        if (!port)
          throw new Error(
            "[DI] CRYPTO_METRICS_PORT_KEY not provided to Vue app context",
          );
        return port;
      }),
    };
  });
}
