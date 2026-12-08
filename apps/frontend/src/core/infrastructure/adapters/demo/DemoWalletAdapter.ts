import type {
  LogicalWalletEntity,
  WalletType,
} from '@/core/domain/models/PortfolioEntities'
import type { IWalletPort } from '@/core/domain/ports/IWalletPort'
import type { DemoSessionState } from './DemoSessionState'

function stripQuotes(cell: string): string {
  const trimmed = cell.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function normalizeWalletType(raw: string): WalletType {
  const upper = raw.trim().toUpperCase()
  return upper === 'HOT_WALLET' ? 'HOT_WALLET' : 'COLD_WALLET'
}

function parseWalletsFromCsv(text: string): LogicalWalletEntity[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  if (lines.length === 0) {
    return []
  }

  const delimiter = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ','
  const firstCells = lines[0].split(delimiter).map((cell) => stripQuotes(cell).toLowerCase())
  const hasHeader =
    firstCells.includes('wallet_name') ||
    firstCells.includes('blockchain') ||
    firstCells.includes('address')

  const nameIdx = hasHeader ? Math.max(0, firstCells.indexOf('wallet_name')) : 0
  const typeIdx = hasHeader ? (firstCells.indexOf('wallet_type') >= 0 ? firstCells.indexOf('wallet_type') : 1) : 1
  const chainIdx = hasHeader ? (firstCells.indexOf('blockchain') >= 0 ? firstCells.indexOf('blockchain') : 2) : 2
  const addressIdx = hasHeader ? (firstCells.indexOf('address') >= 0 ? firstCells.indexOf('address') : 3) : 3

  const dataLines = hasHeader ? lines.slice(1) : lines
  const grouped = new Map<string, LogicalWalletEntity>()

  for (const line of dataLines) {
    const cells = line.split(delimiter).map(stripQuotes)
    const name = cells[nameIdx] ?? ''
    const blockchain = cells[chainIdx] ?? ''
    const address = cells[addressIdx] ?? ''

    if (!name || !blockchain || !address) {
      continue
    }

    const type = normalizeWalletType(cells[typeIdx] ?? 'COLD_WALLET')
    const key = `${name.toLowerCase()}::${type}`
    const existing = grouped.get(key)
    if (existing) {
      existing.chainAddresses.push({ blockchain, address })
    } else {
      grouped.set(key, {
        name,
        type,
        chainAddresses: [{ blockchain, address }],
      })
    }
  }

  return [...grouped.values()]
}

function buildSyntheticAddress(index: number): string {
  const suffix = (0x80 + index).toString(16).padStart(4, '0')
  return `0xfa4ef1c70000000000000000000000000000${suffix}`
}

function deriveWalletNameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '').trim()
  return base.length > 0 ? base : 'Imported Demo Wallet'
}

export class DemoWalletAdapter implements IWalletPort {
  private readonly state: DemoSessionState

  constructor(state: DemoSessionState) {
    this.state = state
  }

  async getWallets(): Promise<LogicalWalletEntity[]> {
    return this.state.getWallets()
  }

  async uploadWalletCsv(file: File): Promise<LogicalWalletEntity[]> {
    let text = ''
    try {
      if (typeof file.text === 'function') {
        text = await file.text()
      }
    } catch {
      text = ''
    }

    const parsedWallets = parseWalletsFromCsv(text)

    if (parsedWallets.length > 0) {
      for (const wallet of parsedWallets) {
        this.state.addWallet(wallet)
      }
      return this.state.getWallets()
    }

    const nextIndex = this.state.getWallets().length + 1
    return this.state.addWallet({
      name: deriveWalletNameFromFile(file.name),
      type: 'COLD_WALLET',
      chainAddresses: [
        {
          blockchain: 'Ethereum',
          address: buildSyntheticAddress(nextIndex),
        },
      ],
    })
  }
}
