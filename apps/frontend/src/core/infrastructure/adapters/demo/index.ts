import type { ICryptoPortfolioPort } from '@/core/domain/ports/ICryptoPortfolioPort'
import type { ITaxPort } from '@/core/domain/ports/ITaxPort'
import type { IWalletPort } from '@/core/domain/ports/IWalletPort'
import type { ICryptoMetricsPort } from '@/core/domain/ports/ICryptoMetricsPort'
import type { ISettingsPort } from '@/core/domain/ports/ISettingsPort'
import type { IVaultPort } from '@/core/domain/ports/IVaultPort'
import type { IAdvisorPort } from '@/core/domain/ports/IAdvisorPort'
import type { IMarketDataPort } from '@/core/domain/ports/IMarketDataPort'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type { DemoControl } from '@/core/injectionKeys'
import { DemoSessionState } from './DemoSessionState'
import { DemoPortfolioAdapter } from './DemoPortfolioAdapter'
import { DemoCryptoMetricsAdapter } from './DemoCryptoMetricsAdapter'
import { DemoMarketDataAdapter } from './DemoMarketDataAdapter'
import { DemoWalletAdapter } from './DemoWalletAdapter'
import { DemoTaxAdapter } from './DemoTaxAdapter'
import { DemoSettingsAdapter } from './DemoSettingsAdapter'
import { DemoVaultAdapter } from './DemoVaultAdapter'
import { DemoAdvisorAdapter } from './DemoAdvisorAdapter'

export interface DemoPortsBundle {
  readonly portfolioPort: ICryptoPortfolioPort
  readonly taxPort: ITaxPort
  readonly walletPort: IWalletPort
  readonly cryptoMetricsPort: ICryptoMetricsPort
  readonly settingsPort: ISettingsPort
  readonly vaultPort: IVaultPort
  readonly advisorPort: IAdvisorPort
  readonly marketDataPort: IMarketDataPort
  readonly demoControl: DemoControl
}

export function createDemoPorts(i18nPort: I18nPort): DemoPortsBundle {
  const state = new DemoSessionState()

  const portfolioPort = new DemoPortfolioAdapter(state)
  const taxPort = new DemoTaxAdapter(state, i18nPort)
  const walletPort = new DemoWalletAdapter(state)
  const cryptoMetricsPort = new DemoCryptoMetricsAdapter(state)
  const settingsPort = new DemoSettingsAdapter(state, i18nPort)
  const vaultPort = new DemoVaultAdapter(state, i18nPort)
  const advisorPort = new DemoAdvisorAdapter(state, i18nPort)
  const marketDataPort = new DemoMarketDataAdapter(state)

  const demoControl: DemoControl = {
    isDemo: true,
    reset: () => {
      state.reset()
      i18nPort.setLocale(state.language)
    },
  }

  return {
    portfolioPort,
    taxPort,
    walletPort,
    cryptoMetricsPort,
    settingsPort,
    vaultPort,
    advisorPort,
    marketDataPort,
    demoControl,
  }
}

export { DemoSessionState } from './DemoSessionState'
export { DemoPortfolioAdapter } from './DemoPortfolioAdapter'
export { DemoCryptoMetricsAdapter } from './DemoCryptoMetricsAdapter'
export { DemoMarketDataAdapter } from './DemoMarketDataAdapter'
export { DemoWalletAdapter } from './DemoWalletAdapter'
export { DemoTaxAdapter } from './DemoTaxAdapter'
export { DemoSettingsAdapter } from './DemoSettingsAdapter'
export { DemoVaultAdapter } from './DemoVaultAdapter'
export { DemoAdvisorAdapter } from './DemoAdvisorAdapter'
