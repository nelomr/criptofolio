import type { FiatCurrency } from '@criptofolio/core-domain'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type { ISettingsPort } from '@/core/domain/ports/ISettingsPort'
import type { SelectableAccountEntity } from '@/core/domain/models/AccountEntities'
import type { DemoSessionState } from './DemoSessionState'

const BASELINE_USD_TO_EUR_DISPLAY = '0.92'
const BASELINE_EUR_TO_USD_DISPLAY = '1.087'

export class DemoSettingsAdapter implements ISettingsPort {
  private readonly state: DemoSessionState
  private readonly i18nPort: I18nPort

  constructor(state: DemoSessionState, i18nPort: I18nPort) {
    this.state = state
    this.i18nPort = i18nPort
  }

  async getLanguage(): Promise<string> {
    return this.state.language
  }

  async setLanguage(language: string): Promise<void> {
    this.state.setLanguage(language)
    this.i18nPort.setLocale(this.state.language)
  }

  async getActiveMarketProvider(): Promise<string | null> {
    return this.state.activeMarketProvider
  }

  async setActiveMarketProvider(providerId: string): Promise<void> {
    this.state.setActiveMarketProvider(providerId)
  }

  async getBaseCurrency(): Promise<FiatCurrency> {
    return this.state.baseCurrency
  }

  async setBaseCurrency(currency: FiatCurrency): Promise<void> {
    this.state.setBaseCurrency(currency)
  }

  async getExchangeRate(
    from: FiatCurrency,
    to: FiatCurrency,
  ): Promise<{ rate: string | null; date: string | null }> {
    return this.state.getExchangeRate(from, to)
  }

  async setExchangeRate(from: FiatCurrency, to: FiatCurrency, value: string): Promise<void> {
    this.state.setExchangeRate(from, to, value)
  }

  async syncExchangeRates(): Promise<void> {
    this.state.setExchangeRate('USD', 'EUR', BASELINE_USD_TO_EUR_DISPLAY)
    this.state.setExchangeRate('EUR', 'USD', BASELINE_EUR_TO_USD_DISPLAY)
  }

  async getSelectableAccounts(): Promise<SelectableAccountEntity[]> {
    return this.state.getSelectableAccounts()
  }

  async setSupportedAccounts(accounts: { value: string; label: string }[]): Promise<void> {
    this.state.setSupportedAccounts(accounts)
  }
}
