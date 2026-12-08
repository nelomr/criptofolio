import { toast } from 'vue-sonner'
import { Money } from '@criptofolio/core-domain'
import {
  nativeAmountOf,
  type SourceProfileId,
  type SpotTransactionEditInput,
  type TransactionRow,
} from '@criptofolio/shared-types'
import type { I18nPort } from '@/core/domain/ports/I18nPort'
import type { ITaxPort, TransferDestinationInput } from '@/core/domain/ports/ITaxPort'
import type { TransactionId, TransactionIdHash } from '@/core/domain/models/BrandedTypes'
import type {
  FiscalIntegrityReportEntity,
  FuturesTransactionType,
  IngestionOutcomeEntity,
  IngestionRejectionEntity,
  OverrideOutcomeEntity,
  SpotOverrideOutcomeEntity,
  TaxDerivativeEntity,
  TaxReportEntity,
  TaxTransactionEntity,
  TaxTransactionType,
} from '@/core/domain/models/FiscalEntities'
import type { DemoSessionState } from './DemoSessionState'

const VALID_SPOT_TYPES: ReadonlySet<string> = new Set<TaxTransactionType>([
  'BUY',
  'SELL',
  'DEPOSIT',
  'WITHDRAWAL',
  'FEE',
  'TRANSFER_IN',
  'TRANSFER_OUT',
  'AIRDROP',
  'REWARD',
  'SWAP',
  'MIGRATION_SWAP',
  'FUTURES_TRADE',
  'FUTURES_FUNDING',
  'UNKNOWN',
])

const VALID_FUTURES_TYPES: ReadonlySet<string> = new Set<FuturesTransactionType>([
  'FUTURES_TRADE',
  'FUTURES_FUNDING',
  'FUTURES_SETTLEMENT',
  'FUTURES_LIQUIDATION',
  'UNKNOWN',
])

function toMoneyOrNull(value: string | null | undefined): Money | null {
  if (value === null || value === undefined) return null
  const trimmed = value.trim()
  if (trimmed === '' || Number.isNaN(Number(trimmed))) return null
  return new Money(trimmed)
}

function toSpotType(raw: string | null | undefined): TaxTransactionType {
  const normalized = (raw ?? '').trim().toUpperCase()
  return VALID_SPOT_TYPES.has(normalized) ? (normalized as TaxTransactionType) : 'UNKNOWN'
}

function toFuturesType(raw: string | null | undefined): FuturesTransactionType {
  const normalized = (raw ?? '').trim().toUpperCase()
  return VALID_FUTURES_TYPES.has(normalized) ? (normalized as FuturesTransactionType) : 'UNKNOWN'
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

function csvLine(cells: readonly string[]): string {
  return cells.map(escapeCsvCell).join(',')
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = []
  let current = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        current += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      cells.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  cells.push(current.trim())
  return cells
}

function makeDemoHash(sequence: number): string {
  return `fa4ef1c7${sequence.toString(16).padStart(56, '0')}`
}

export class DemoTaxAdapter implements ITaxPort {
  private readonly state: DemoSessionState
  private readonly i18nPort: I18nPort
  private importSeq: number

  constructor(state: DemoSessionState, i18nPort: I18nPort) {
    this.state = state
    this.i18nPort = i18nPort
    this.importSeq = 1000
  }

  async getSpotTransactions(): Promise<TaxTransactionEntity[]> {
    return this.state.getSpotTransactions()
  }

  async getFuturesTransactions(): Promise<TaxTransactionEntity[]> {
    return this.state.getFuturesTransactions()
  }

  async getFuturesDerivatives(): Promise<TaxDerivativeEntity[]> {
    return this.state.getFuturesDerivatives()
  }

  async getInvalidTransactions(): Promise<TaxTransactionEntity[]> {
    return this.state.getInvalidTransactions()
  }

  async getReport(year: number, method: string): Promise<TaxReportEntity> {
    return this.state.getTaxReport(year, method)
  }

  async getAvailableYears(): Promise<number[]> {
    return this.state.getAvailableTaxYears()
  }

  async validateTransaction(payload: Partial<TaxTransactionEntity>): Promise<void> {
    this.state.validateTransaction(payload)
  }

  async uploadTaxFile(file: File, market: 'spot' | 'futures'): Promise<void> {
    const text = await file.text()
    const rawLines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)

    if (rawLines.length < 2) {
      return
    }

    const headers = parseCsvRow(rawLines[0]).map((h) => h.toLowerCase())
    const columnIndex = (candidates: readonly string[]): number =>
      headers.findIndex((h) => candidates.includes(h))

    const idxTimestamp = columnIndex(['timestamp', 'date', 'time'])
    const idxType = columnIndex(['type', 'tx_type', 'operation'])
    const idxSymbol = columnIndex(['symbol', 'asset', 'asset_in', 'currency'])
    const idxAmount = columnIndex(['amount', 'qty', 'quantity', 'amount_in'])
    const idxPrice = columnIndex(['price_eur', 'price', 'price_fiat'])
    const idxTotal = columnIndex(['total_eur', 'total', 'total_fiat', 'realized_pnl'])
    const idxFee = columnIndex(['fee_eur', 'fee', 'fee_amount'])
    const idxExchange = columnIndex(['exchange', 'account', 'venue'])

    const spotToAppend: TaxTransactionEntity[] = []
    const futuresToAppend: TaxTransactionEntity[] = []
    const derivativesToAppend: TaxDerivativeEntity[] = []

    for (let i = 1; i < rawLines.length; i += 1) {
      const cells = parseCsvRow(rawLines[i])
      this.importSeq += 1
      const id = `tx-demo-upload-${this.importSeq}` as TransactionId
      const rawDate = idxTimestamp >= 0 ? cells[idxTimestamp] : undefined
      const parsedDate = rawDate ? new Date(rawDate) : new Date()
      const timestamp = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate
      const symbol = (idxSymbol >= 0 && cells[idxSymbol] ? cells[idxSymbol] : 'BTC').toUpperCase()
      const amount = toMoneyOrNull(idxAmount >= 0 ? cells[idxAmount] : null)
      const price = toMoneyOrNull(idxPrice >= 0 ? cells[idxPrice] : null)
      const total = toMoneyOrNull(idxTotal >= 0 ? cells[idxTotal] : null)
      const fee = toMoneyOrNull(idxFee >= 0 ? cells[idxFee] : null)
      const exchange = (idxExchange >= 0 && cells[idxExchange] ? cells[idxExchange] : 'Demo CSV')

      if (market === 'spot') {
        spotToAppend.push({
          id,
          type: toSpotType(idxType >= 0 ? cells[idxType] : 'BUY'),
          symbol,
          amount,
          totalEur: total,
          priceEur: price,
          feeEur: fee,
          timestamp,
          exchange,
          refId: `DEMO-CSV-${this.importSeq}`,
          idHash: makeDemoHash(this.importSeq),
          fiatCurrency: this.state.baseCurrency,
          override: { kind: 'NONE' },
        })
      } else {
        const futuresType = toFuturesType(idxType >= 0 ? cells[idxType] : 'FUTURES_TRADE')
        futuresToAppend.push({
          id,
          type: futuresType === 'FUTURES_FUNDING' ? 'FUTURES_FUNDING' : 'FUTURES_TRADE',
          symbol,
          amount,
          totalEur: total,
          priceEur: price,
          feeEur: fee,
          timestamp,
          exchange,
          refId: `DEMO-CSV-${this.importSeq}`,
        })
        derivativesToAppend.push({
          id,
          type: futuresType,
          contractSymbol: `pf_${symbol.toLowerCase()}usd`,
          underlyingAsset: symbol,
          amount,
          tradePrice: price,
          realizedPnl: total,
          fees: fee,
          funding: null,
          timestamp,
          exchange,
          refId: `DEMO-CSV-${this.importSeq}`,
          status: 'CLOSED',
        })
      }
    }

    if (spotToAppend.length > 0) {
      this.state.appendSpotTransactions(spotToAppend)
    }
    if (futuresToAppend.length > 0 || derivativesToAppend.length > 0) {
      this.state.appendFuturesTransactions(futuresToAppend, derivativesToAppend)
    }
    this.state.markRebuilt()
  }

  async importTransactions(
    rows: TransactionRow[],
    market: 'spot' | 'futures',
    _timezone: string,
    _sourceProfileId: SourceProfileId,
  ): Promise<IngestionOutcomeEntity> {
    const rejected: IngestionRejectionEntity[] = []
    const spotRows: TaxTransactionEntity[] = []
    const futuresRows: TaxTransactionEntity[] = []
    const derivativeRows: TaxDerivativeEntity[] = []
    let unresolvedFiat = 0

    for (const row of rows) {
      if (row.hasError) {
        this.importSeq += 1
        rejected.push({
          idHash: row.id_hash ?? makeDemoHash(this.importSeq),
          timestamp: row.mappedData.timestamp ?? row.mappedData.date ?? new Date().toISOString(),
          txType: row.mappedData.tx_type ?? null,
          reason: row.errors[0] ?? 'ingestion.errors.invalid_row',
        })
        continue
      }

      this.importSeq += 1
      const mapped = row.mappedData
      const id = `tx-demo-import-${this.importSeq}` as TransactionId
      const rawTs = mapped.timestamp ?? mapped.date ?? new Date().toISOString()
      const parsedDate = new Date(rawTs)
      const timestamp = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate
      const symbol = (
        mapped.asset_in ||
        mapped.asset_out ||
        mapped.asset ||
        mapped.symbol ||
        'BTC'
      ).toUpperCase()
      const amount = toMoneyOrNull(mapped.amount_in ?? mapped.amount_out ?? mapped.amount)
      const priceEur = toMoneyOrNull(mapped.price_fiat)
      const totalEur = toMoneyOrNull(mapped.total_fiat ?? mapped.realized_pnl)
      const feeEur = toMoneyOrNull(mapped.fee_amount)

      if (totalEur === null && priceEur === null) {
        unresolvedFiat += 1
      }

      if (market === 'spot') {
        const amountIn = toMoneyOrNull(mapped.amount_in)
        const amountOut = toMoneyOrNull(mapped.amount_out)
        spotRows.push({
          id,
          type: toSpotType(mapped.tx_type),
          symbol,
          amount,
          totalEur,
          priceEur,
          feeEur,
          timestamp,
          assetIn: mapped.asset_in ?? undefined,
          assetOut: mapped.asset_out ?? undefined,
          amountIn: amountIn ?? undefined,
          amountOut: amountOut ?? undefined,
          exchange: mapped.exchange ?? 'Demo Import',
          refId: mapped.tx_id ?? `DEMO-IMP-${this.importSeq}`,
          idHash: row.id_hash ?? makeDemoHash(this.importSeq),
          fiatCurrency: mapped.fiat_currency ?? this.state.baseCurrency,
          override: { kind: 'NONE' },
        })
      } else {
        const futuresType = toFuturesType(mapped.tx_type)
        const realizedPnl = toMoneyOrNull(mapped.realized_pnl ?? mapped.total_fiat)
        const funding = toMoneyOrNull(mapped.funding_amount)
        futuresRows.push({
          id,
          type: futuresType === 'FUTURES_FUNDING' ? 'FUTURES_FUNDING' : 'FUTURES_TRADE',
          symbol,
          amount,
          totalEur: realizedPnl,
          priceEur,
          feeEur,
          timestamp,
          exchange: mapped.exchange ?? 'Demo Import',
          refId: mapped.tx_id ?? `DEMO-IMP-${this.importSeq}`,
        })
        derivativeRows.push({
          id,
          type: futuresType,
          contractSymbol: mapped.symbol ?? `pf_${symbol.toLowerCase()}usd`,
          underlyingAsset: symbol,
          amount,
          tradePrice: priceEur,
          realizedPnl,
          fees: feeEur,
          funding,
          timestamp,
          exchange: mapped.exchange ?? 'Demo Import',
          refId: mapped.tx_id ?? `DEMO-IMP-${this.importSeq}`,
          status: mapped.status ?? 'CLOSED',
        })
      }
    }

    if (spotRows.length > 0) {
      this.state.appendSpotTransactions(spotRows)
    }
    if (futuresRows.length > 0 || derivativeRows.length > 0) {
      this.state.appendFuturesTransactions(futuresRows, derivativeRows)
    }

    const processedCount = market === 'spot' ? spotRows.length : futuresRows.length
    this.state.markRebuilt()
    const pendingReview = this.state.fiscalIntegrity.pendingReview

    return {
      status: 'success',
      processedCount,
      message: `Imported ${processedCount} ${market} transaction(s) in demo session`,
      rejected,
      unresolvedFiat,
      pendingFeeReview: [],
      materialized: true,
      materialization: {
        taxLots: { inserted: processedCount, updated: 0, retired: 0, reactivated: 0 },
        lotHistoryEvents: { inserted: processedCount, updated: 0, retired: 0, reactivated: 0 },
        custodyEntries: { inserted: processedCount, updated: 0, retired: 0, reactivated: 0 },
        flagged: pendingReview,
        pendingReview,
      },
      materializationError: null,
      pendingReview,
    }
  }

  async deleteAllTransactions(market: 'spot' | 'futures'): Promise<void> {
    this.state.clearTransactions(market)
  }

  async importWallet(_chain: string, _address: string): Promise<void> {
    toast.info(this.i18nPort.translate('demo.notice.externalSync'))
  }

  async syncWeb3(): Promise<void> {
    toast.info(this.i18nPort.translate('demo.notice.externalSync'))
  }

  async downloadReport(year: number, _format: 'csv'): Promise<Blob> {
    const report = this.state.getTaxReport(year, 'FIFO')
    const spotForYear = this.state
      .getSpotTransactions()
      .filter((tx) => tx.timestamp.getUTCFullYear() === year)

    const lines: string[] = [
      csvLine([
        'record_type',
        'year',
        'date',
        'id',
        'operation',
        'asset',
        'quantity',
        'unit_price',
        'total_or_gain_loss',
        'fee',
        'currency',
        'exchange',
        'override_status',
      ]),
      csvLine([
        'SUMMARY',
        String(report.year),
        `${report.year}-12-31`,
        `summary-${report.year}`,
        report.method,
        'PORTFOLIO',
        '',
        '',
        report.summary.netPatrimonialResult,
        report.summary.estimatedIrpf,
        report.currency,
        'AEAT_IRPF',
        'NONE',
      ]),
    ]

    for (const event of report.auditTrail) {
      const salePrice = event.salePrice ? nativeAmountOf(event.salePrice).amount : ''
      const gainLoss = event.gainLoss ? nativeAmountOf(event.gainLoss).amount : ''
      const currency = event.gainLoss
        ? nativeAmountOf(event.gainLoss).currency
        : report.currency

      lines.push(
        csvLine([
          'AUDIT_TRAIL',
          String(report.year),
          event.disposalDate.toISOString(),
          event.id,
          event.operationType ?? event.disposalType,
          event.assetSymbol ?? '',
          event.amountFromLot.toString(),
          salePrice,
          gainLoss,
          event.saleFeeEur ? event.saleFeeEur.toString() : '',
          currency,
          event.exchangeName ?? '',
          event.valueProvenance ?? 'MARKET',
        ]),
      )
    }

    for (const tx of spotForYear) {
      const overrideLabel =
        tx.override?.kind === 'ACTIVE'
          ? `ACTIVE(${tx.override.editedFields.join(';')})`
          : 'NONE'
      lines.push(
        csvLine([
          'SPOT_LEDGER',
          String(year),
          tx.timestamp.toISOString(),
          tx.id,
          tx.type,
          tx.symbol,
          tx.amount ? tx.amount.toString() : '',
          tx.priceEur ? tx.priceEur.toString() : '',
          tx.totalEur ? tx.totalEur.toString() : '',
          tx.feeEur ? tx.feeEur.toString() : '',
          tx.fiatCurrency ?? report.currency,
          tx.exchange ?? '',
          overrideLabel,
        ]),
      )
    }

    return new Blob([`${lines.join('\n')}\n`], { type: 'text/csv;charset=utf-8' })
  }

  async getFiscalIntegrity(accountId?: string): Promise<FiscalIntegrityReportEntity> {
    return this.state.getFiscalIntegrity(accountId)
  }

  async setTransferDestinations(
    overrides: TransferDestinationInput[],
  ): Promise<OverrideOutcomeEntity> {
    return this.state.setTransferDestinations(overrides)
  }

  async removeTransferDestinations(
    idHashes: TransactionIdHash[],
  ): Promise<OverrideOutcomeEntity> {
    return this.state.removeTransferDestinations(idHashes)
  }

  async setSpotTransactionOverride(
    idHash: TransactionIdHash,
    payload: SpotTransactionEditInput,
  ): Promise<SpotOverrideOutcomeEntity> {
    return this.state.setSpotTransactionOverride(idHash, payload)
  }

  async removeSpotTransactionOverride(
    idHash: TransactionIdHash,
  ): Promise<SpotOverrideOutcomeEntity> {
    return this.state.removeSpotTransactionOverride(idHash)
  }
}
