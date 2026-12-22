import {
  defaultExecutionProfiles,
  type AdvisorMonthlyUsageRow,
  type AdvisorToolName,
  type ExecutionProfiles,
  type ModelChain,
} from '@criptofolio/shared-types'
import type { AdvisorConfig } from '@/core/domain/models/AdvisorEntities'

export type DemoLocale = 'en' | 'es'

export type AdvisorIntentId =
  | 'taxes_review'
  | 'taxes_warnings'
  | 'portfolio_allocation'
  | 'portfolio_risk'
  | 'pnl_performance'
  | 'fallback'

export interface DemoAdvisorScript {
  readonly id: AdvisorIntentId
  readonly keywords: readonly string[]
  readonly tools: readonly AdvisorToolName[]
  readonly disclaimer: boolean
  readonly figuresIncomplete: boolean
  readonly content: Record<DemoLocale, string>
}

export interface MatchedAdvisorScript {
  readonly id: AdvisorIntentId
  readonly tools: readonly AdvisorToolName[]
  readonly markdown: string
  readonly disclaimer: boolean
  readonly figuresIncomplete: boolean
}

export const DEMO_DEFAULT_MODEL_CHAIN: ModelChain = [
  { providerId: 'anthropic', modelId: 'claude-sonnet-4-5' },
  { providerId: 'openai', modelId: 'gpt-4.1' },
]

export function createInitialAdvisorConfig(
  vaultUnlocked = false,
  configuredServices: readonly string[] = ['anthropic', 'openai', 'kraken', 'coingecko'],
): AdvisorConfig {
  const configured = new Set(configuredServices)
  const credentialFor = (id: string) => {
    if (id === 'ollama') return { kind: 'present' as const }
    if (!configured.has(id)) return { kind: 'absent' as const }
    return vaultUnlocked ? { kind: 'present' as const } : { kind: 'locked' as const }
  }

  return {
    chain: structuredClone(DEMO_DEFAULT_MODEL_CHAIN),
    providers: [
      { id: 'openai', credential: credentialFor('openai') },
      { id: 'anthropic', credential: credentialFor('anthropic') },
      { id: 'google', credential: credentialFor('google') },
      { id: 'opencode', credential: credentialFor('opencode') },
      { id: 'ollama', credential: credentialFor('ollama') },
      { id: 'ollama-cloud', credential: credentialFor('ollama-cloud') },
    ],
  }
}

export function createInitialExecutionProfiles(): ExecutionProfiles {
  return structuredClone(defaultExecutionProfiles())
}

export function createInitialAdvisorMonthlyUsage(): AdvisorMonthlyUsageRow[] {
  return [
    {
      month: '2026-12',
      providerId: 'anthropic',
      runCount: 14,
      inputTokens: 48200,
      outputTokens: 12950,
    },
    {
      month: '2026-12',
      providerId: 'openai',
      runCount: 6,
      inputTokens: 19400,
      outputTokens: 5120,
    },
    {
      month: '2026-11',
      providerId: 'anthropic',
      runCount: 11,
      inputTokens: 36800,
      outputTokens: 9640,
    },
    {
      month: '2026-11',
      providerId: 'ollama',
      runCount: 9,
      inputTokens: 24100,
      outputTokens: 6830,
    },
  ]
}

export const DEMO_ADVISOR_SCRIPTS: readonly DemoAdvisorScript[] = [
  {
    id: 'taxes_warnings',
    keywords: [
      'warning',
      'warnings',
      'quality',
      'defect',
      'integrity',
      'hospital',
      'calidad',
      'advertencia',
      'advertencias',
      'integridad',
      'pendiente',
      'disposal',
      'disposals',
    ],
    tools: ['fiscal_integrity', 'fiscal_integrity_rows', 'spanish_tax_report'],
    disclaimer: false,
    figuresIncomplete: true,
    content: {
      en: [
        '### Fiscal Data Quality Review (2026)',
        '',
        'Your FIFO ledger currently reports **2 pending review items** across 15 spot operations:',
        '',
        '| Flag | Severity | Asset | Date | Impact |',
        '|------|----------|-------|------|--------|',
        '| `MISSING_PRICE` | Medium | HBAR | 2026-04-12 | 1,250 HBAR airdrop excluded from general-base income until priced |',
        '| `CUSTODY_RESIDUAL` | Low | SOL | 2026-03-09 | 15 SOL outflow from Binance currently mapped to `ownwallet-SOL` |',
        '',
        '#### Recommended Next Steps',
        '1. Open **Tax Report -> Ledgers (Spot)** and set a manual price override on the `2026-04-12` HBAR airdrop.',
        '2. Link the `2026-03-09` SOL transfer destination to **Phantom Treasury** so custody reconciles cleanly.',
      ].join('\n'),
      es: [
        '### Revision de Calidad Fiscal (2026)',
        '',
        'Tu libro FIFO registra actualmente **2 incidencias pendientes de revision** sobre 15 operaciones spot:',
        '',
        '| Indicador | Severidad | Activo | Fecha | Impacto |',
        '|-----------|-----------|--------|-------|---------|',
        '| `MISSING_PRICE` | Media | HBAR | 2026-04-12 | Airdrop de 1.250 HBAR excluido de la base general hasta asignar precio |',
        '| `CUSTODY_RESIDUAL` | Baja | SOL | 2026-03-09 | Salida de 15 SOL desde Binance asignada a `ownwallet-SOL` |',
        '',
        '#### Siguientes Pasos Recomendados',
        '1. Abre **Informe Fiscal -> Libro Spot** y asigna un precio manual al airdrop de HBAR del `2026-04-12`.',
        '2. Vincula el destino de la transferencia de 15 SOL del `2026-03-09` a **Phantom Treasury** para cuadrar la custodia.',
      ].join('\n'),
    },
  },
  {
    id: 'taxes_review',
    keywords: [
      'tax',
      'taxes',
      'fifo',
      'aeat',
      'irpf',
      'fiscal',
      'impuesto',
      'impuestos',
      'declaracion',
      'revisar',
      'informe',
      'report',
    ],
    tools: ['spanish_tax_report', 'fiscal_integrity', 'tax_year_comparison'],
    disclaimer: false,
    figuresIncomplete: false,
    content: {
      en: [
        '### AEAT IRPF Tax Summary (FIFO)',
        '',
        'Here is the multi-year realized summary across your spot disposals and derivatives ledger (EUR native basis):',
        '',
        '| Fiscal Year | Capital Gains | Capital Losses | Net Result | Est. IRPF | Pending Items |',
        '|-------------|---------------|----------------|------------|-----------|---------------|',
        '| 2026 | 2,940.00 EUR | 311.40 EUR | 2,628.60 EUR | 499.43 EUR | 2 |',
        '| 2025 | 6,580.00 EUR | 28.60 EUR | 6,551.40 EUR | 1,441.29 EUR | 0 |',
        '| 2024 | 7,800.00 EUR | 0.00 EUR | 7,800.00 EUR | 1,518.00 EUR | 0 |',
        '',
        '#### Priority Checklist',
        '- **Resolve 2026 HBAR airdrop valuation**: 1,250 HBAR received on `2026-04-12` has no market price yet.',
        '- **Tax-loss harvesting candidate**: ADA currently carries `-1,980.00 EUR` unrealized loss across two open lots on Kraken and Ledger Vault.',
        '- **CSV export ready**: You can export the 2024–2026 audit trail directly from the Tax Report view.',
      ].join('\n'),
      es: [
        '### Resumen Fiscal AEAT IRPF (FIFO)',
        '',
        'Este es el resumen plurianual realizado entre tu libro spot y derivados (base nativa EUR):',
        '',
        '| Ejercicio | Ganancias | Perdidas | Resultado Neto | IRPF Est. | Pendientes |',
        '|-----------|-----------|----------|----------------|-----------|------------|',
        '| 2026 | 2.940,00 EUR | 311,40 EUR | 2.628,60 EUR | 499,43 EUR | 2 |',
        '| 2025 | 6.580,00 EUR | 28,60 EUR | 6.551,40 EUR | 1.441,29 EUR | 0 |',
        '| 2024 | 7.800,00 EUR | 0,00 EUR | 7.800,00 EUR | 1.518,00 EUR | 0 |',
        '',
        '#### Prioridades de Revision',
        '- **Valorar el airdrop de HBAR de 2026**: 1.250 HBAR recibidos el `2026-04-12` siguen sin precio de mercado.',
        '- **Compensacion de perdidas**: ADA acumula `-1.980,00 EUR` de minusvalia latente en dos lotes abiertos entre Kraken y Ledger Vault.',
        '- **Exportacion CSV lista**: Puedes descargar la trazabilidad FIFO de 2024–2026 desde la vista de Informe Fiscal.',
      ].join('\n'),
    },
  },
  {
    id: 'portfolio_risk',
    keywords: [
      'risk',
      'concentration',
      'drawdown',
      'volatility',
      'sharpe',
      'riesgo',
      'concentracion',
      'volatilidad',
      'caida',
    ],
    tools: ['risk_metrics', 'concentration_risk', 'drawdown_curve'],
    disclaimer: true,
    figuresIncomplete: false,
    content: {
      en: [
        '### Portfolio Risk & Concentration Breakdown',
        '',
        'Your portfolio exhibits moderate-to-high concentration (**HHI: 2,807**) driven by top-two layer-1 holdings:',
        '',
        '| Metric | Current Value | Reference Note |',
        '|--------|---------------|----------------|',
        '| Top Holding (BTC) | 45.00% (71,570 EUR) | Largest single-asset risk driver |',
        '| Top 2 Combined (BTC + ETH) | 66.14% (105,200 EUR) | Core institutional anchor |',
        '| Annualized Volatility | 34.20% | Tempered by 6.86% USDC buffer |',
        '| Max Drawdown | -14.80% | Peak-to-trough across 1Y window |',
        '| Sharpe / Sortino Ratio | 1.92 / 2.68 | Positive risk-adjusted return |',
        '',
        '#### Key Observations',
        '- **Primary risk contributor**: **BTC** contributes the largest share of portfolio variance due to its 45.0% weight, followed by **SOL** (high beta on a 14.4% allocation).',
        '- **Liquidity cushion**: Holding `11,850 USDC` (`6.86%`) across Kraken and Binance reduces beta vs. BTC to `0.88`.',
      ].join('\n'),
      es: [
        '### Analisis de Riesgo y Concentracion',
        '',
        'Tu cartera presenta una concentracion moderada-alta (**HHI: 2.807**) liderada por los dos activos principales:',
        '',
        '| Metrica | Valor Actual | Referencia |',
        '|---------|--------------|------------|',
        '| Mayor Posicion (BTC) | 45,00% (71.570 EUR) | Principal generador de riesgo individual |',
        '| Top 2 Combinado (BTC + ETH) | 66,14% (105.200 EUR) | Nucleo institucional de cartera |',
        '| Volatilidad Anualizada | 34,20% | Moderada por el colchon del 6,86% en USDC |',
        '| Max Drawdown | -14,80% | Caida maxima en ventana 1Y |',
        '| Ratio Sharpe / Sortino | 1,92 / 2,68 | Retorno ajustado al riesgo positivo |',
        '',
        '#### Observaciones Clave',
        '- **Mayor contribucion al riesgo**: **BTC** aporta la mayor fraccion de varianza por su peso del 45,0%, seguido por **SOL** (alta beta con un 14,4% de peso).',
        '- **Colchon de liquidez**: Mantener `11.850 USDC` (`6,86%`) entre Kraken y Binance reduce la beta frente a BTC a `0,88`.',
      ].join('\n'),
    },
  },
  {
    id: 'portfolio_allocation',
    keywords: [
      'allocation',
      'allocated',
      'holdings',
      'assets',
      'balance',
      'custody',
      'asignacion',
      'distribuida',
      'cartera',
      'activos',
      'custodia',
    ],
    tools: ['portfolio_summary', 'asset_allocation', 'custody_locations'],
    disclaimer: false,
    figuresIncomplete: false,
    content: {
      en: [
        '### Current Portfolio Allocation',
        '',
        'Total equity stands at **159,052.00 EUR** (**172,889.63 USD**) across **6 assets** and 5 custody venues:',
        '',
        '| Asset | Quantity | Value (EUR) | Weight | Unrealized P&L | Primary Custody |',
        '|-------|----------|-------------|--------|----------------|-----------------|',
        '| BTC | 0.85 | 71,570.00 EUR | 45.00% | +27,370.00 EUR | Ledger Vault, Kraken |',
        '| ETH | 11.40 | 33,630.00 EUR | 21.14% | +7,980.00 EUR | Ledger Vault, Kraken, MetaMask |',
        '| SOL | 145.00 | 22,910.00 EUR | 14.40% | +11,310.00 EUR | Phantom Treasury, Binance |',
        '| ADA | 16,500 | 11,220.00 EUR | 7.05% | -1,980.00 EUR | Ledger Vault, Kraken |',
        '| USDC | 11,850 | 10,902.00 EUR | 6.86% | 0.00 EUR | Kraken, Binance |',
        '| HBAR | 42,000 | 8,820.00 EUR | 5.55% | +3,360.00 EUR | Ledger Vault |',
        '',
        'Cold storage (**Ledger Vault**) secures the majority of long-term BTC, ETH, ADA, and HBAR lots.',
      ].join('\n'),
      es: [
        '### Distribucion Actual de la Cartera',
        '',
        'El patrimonio total asciende a **159.052,00 EUR** (**172.889,63 USD**) repartidos en **6 activos** y 5 sedes de custodia:',
        '',
        '| Activo | Cantidad | Valor (EUR) | Peso | P&L Latente | Custodia Principal |',
        '|--------|----------|-------------|------|-------------|--------------------|',
        '| BTC | 0,85 | 71.570,00 EUR | 45,00% | +27.370,00 EUR | Ledger Vault, Kraken |',
        '| ETH | 11,40 | 33.630,00 EUR | 21,14% | +7.980,00 EUR | Ledger Vault, Kraken, MetaMask |',
        '| SOL | 145,00 | 22.910,00 EUR | 14,40% | +11.310,00 EUR | Phantom Treasury, Binance |',
        '| ADA | 16.500 | 11.220,00 EUR | 7,05% | -1.980,00 EUR | Ledger Vault, Kraken |',
        '| USDC | 11.850 | 10.902,00 EUR | 6,86% | 0,00 EUR | Kraken, Binance |',
        '| HBAR | 42.000 | 8.820,00 EUR | 5,55% | +3.360,00 EUR | Ledger Vault |',
        '',
        'La custodia en frio (**Ledger Vault**) resguarda la mayor parte de los lotes a largo plazo de BTC, ETH, ADA y HBAR.',
      ].join('\n'),
    },
  },
  {
    id: 'pnl_performance',
    keywords: [
      'pnl',
      'profit',
      'loss',
      'roi',
      'performer',
      'performers',
      'best',
      'worst',
      'return',
      'ganancia',
      'rentabilidad',
      'rendimiento',
      'mejor',
      'peor',
    ],
    tools: ['kpis', 'portfolio_summary', 'performance_history'],
    disclaimer: false,
    figuresIncomplete: false,
    content: {
      en: [
        '### Unrealized P&L & Top Performers',
        '',
        'Combined portfolio P&L is **+62,720.00 EUR** (`+48,040.00 EUR` unrealized + `+14,680.00 EUR` realized) on a cost basis of **111,012.00 EUR** (**+43.27% unrealized ROI**):',
        '',
        '| Asset | Cost Basis (EUR) | Current Value (EUR) | Unrealized P&L | ROI |',
        '|-------|------------------|---------------------|----------------|-----|',
        '| SOL | 11,600.00 | 22,910.00 | +11,310.00 | +97.50% |',
        '| BTC | 44,200.00 | 71,570.00 | +27,370.00 | +61.92% |',
        '| HBAR | 5,460.00 | 8,820.00 | +3,360.00 | +61.54% |',
        '| ETH | 25,650.00 | 33,630.00 | +7,980.00 | +31.11% |',
        '| ADA | 13,200.00 | 11,220.00 | -1,980.00 | -15.00% |',
        '',
        '- **Top percentage performer**: **SOL** (`+97.50%`), led by the June 2024 Binance lot.',
        '- **Largest absolute gain**: **BTC** (`+27,370.00 EUR`).',
        '- **Only laggard**: **ADA** (`-15.00%`, `-1,980.00 EUR`).',
      ].join('\n'),
      es: [
        '### P&L Latente y Mejores Activos',
        '',
        'El P&L combinado de la cartera es de **+62.720,00 EUR** (`+48.040,00 EUR` latente + `+14.680,00 EUR` realizado) sobre un coste base de **111.012,00 EUR** (**+43,27% ROI latente**):',
        '',
        '| Activo | Coste Base (EUR) | Valor Actual (EUR) | P&L Latente | ROI |',
        '|--------|------------------|--------------------|-------------|-----|',
        '| SOL | 11.600,00 | 22.910,00 | +11.310,00 | +97,50% |',
        '| BTC | 44.200,00 | 71.570,00 | +27.370,00 | +61,92% |',
        '| HBAR | 5.460,00 | 8.820,00 | +3.360,00 | +61,54% |',
        '| ETH | 25.650,00 | 33.630,00 | +7.980,00 | +31,11% |',
        '| ADA | 13.200,00 | 11.220,00 | -1.980,00 | -15,00% |',
        '',
        '- **Mejor rendimiento porcentual**: **SOL** (`+97,50%`), impulsado por el lote de Binance de junio 2024.',
        '- **Mayor ganancia absoluta**: **BTC** (`+27.370,00 EUR`).',
        '- **Unico rezagado**: **ADA** (`-15,00%`, `-1.980,00 EUR`).',
      ].join('\n'),
    },
  },
  {
    id: 'fallback',
    keywords: [],
    tools: ['portfolio_summary', 'kpis', 'fiscal_integrity'],
    disclaimer: false,
    figuresIncomplete: false,
    content: {
      en: [
        '### Institutional Demo Snapshot',
        '',
        'I inspected your in-memory demo ledger and summarized the key metrics below:',
        '',
        '- **Total Equity**: `159,052.00 EUR` (`172,889.63 USD`) across 6 holdings (`BTC`, `ETH`, `SOL`, `ADA`, `USDC`, `HBAR`).',
        '- **Unrealized / Realized P&L**: `+48,040.00 EUR` unrealized (`+43.27% ROI`) and `+14,680.00 EUR` realized.',
        '- **Risk Profile**: Sharpe `1.92`, annualized volatility `34.2%`, max drawdown `-14.8%`, HHI `2,807`.',
        '- **Fiscal Health**: `2` pending items in 2026 (`MISSING_PRICE` on an HBAR airdrop and `CUSTODY_RESIDUAL` on a 15 SOL transfer).',
        '',
        'Try asking about **portfolio risk**, **current allocation**, **top P&L performers**, or **2026 tax warnings** for a deeper drill-down.',
      ].join('\n'),
      es: [
        '### Resumen de la Cartera Demo',
        '',
        'He consultado tu libro contable de demostracion en memoria y resumido los indicadores clave:',
        '',
        '- **Patrimonio Total**: `159.052,00 EUR` (`172.889,63 USD`) en 6 activos (`BTC`, `ETH`, `SOL`, `ADA`, `USDC`, `HBAR`).',
        '- **P&L Latente / Realizado**: `+48.040,00 EUR` latente (`+43,27% ROI`) y `+14.680,00 EUR` realizado.',
        '- **Perfil de Riesgo**: Sharpe `1,92`, volatilidad anualizada `34,2%`, max drawdown `-14,8%`, HHI `2.807`.',
        '- **Salud Fiscal**: `2` incidencias pendientes en 2026 (`MISSING_PRICE` en un airdrop de HBAR y `CUSTODY_RESIDUAL` en una transferencia de 15 SOL).',
        '',
        'Prueba a preguntar sobre **riesgo de cartera**, **distribucion actual**, **mejores activos por P&L** o **advertencias fiscales de 2026**.',
      ].join('\n'),
    },
  },
]

function normalizeQuery(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
}

export function matchAdvisorScript(message: string, locale: string): MatchedAdvisorScript {
  const normalizedLocale: DemoLocale = locale.toLowerCase().startsWith('es') ? 'es' : 'en'
  const normalizedMessage = normalizeQuery(message)

  for (const script of DEMO_ADVISOR_SCRIPTS) {
    if (script.id === 'fallback') continue
    if (script.keywords.some((kw) => normalizedMessage.includes(kw))) {
      return {
        id: script.id,
        tools: [...script.tools],
        markdown: script.content[normalizedLocale],
        disclaimer: script.disclaimer,
        figuresIncomplete: script.figuresIncomplete,
      }
    }
  }

  const fallback = DEMO_ADVISOR_SCRIPTS[DEMO_ADVISOR_SCRIPTS.length - 1]
  return {
    id: fallback.id,
    tools: [...fallback.tools],
    markdown: fallback.content[normalizedLocale],
    disclaimer: fallback.disclaimer,
    figuresIncomplete: fallback.figuresIncomplete,
  }
}
