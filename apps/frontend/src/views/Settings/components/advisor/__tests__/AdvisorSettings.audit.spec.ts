import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import type { AdvisorMonthlyUsage } from '@criptofolio/shared-types'
import { toast } from 'vue-sonner'
import { byTestId, createSettingsPort, mountSettings, resetDom } from './advisorSettingsTestKit'
import { copy } from './i18nMock'

vi.mock('@/composables/useI18n', async () => {
  const { translateEnglish } = await import('./i18nMock')
  return { useI18n: () => ({ t: translateEnglish }) }
})

vi.mock('vue-sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}))

const SAMPLE_USAGE: AdvisorMonthlyUsage = {
  months: [
    { month: '2026-12', providerId: 'anthropic', runCount: 14, inputTokens: 48200, outputTokens: 12950 },
    { month: '2026-12', providerId: 'openai', runCount: 6, inputTokens: 19400, outputTokens: 5120 },
    { month: '2026-11', providerId: null, runCount: 2, inputTokens: 0, outputTokens: 0 },
  ],
}

let wrapper: VueWrapper | undefined

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  resetDom()
  vi.mocked(toast.success).mockClear()
  vi.mocked(toast.error).mockClear()
})

describe('AI advisor settings section: audit usage and purge', () => {
  it('renders monthly per-provider usage with JetBrains Mono tabular-nums on all numeric cells', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockResolvedValue(SAMPLE_USAGE)

    wrapper = await mountSettings(port)

    const rows = wrapper.findAll('[data-testid="advisor-audit-row"]')
    expect(rows).toHaveLength(3)

    expect(rows[0].text()).toContain('2026-12')
    expect(rows[0].text()).toContain(copy('settings.advisor.provider.anthropic'))
    expect(rows[0].text()).toContain('14')
    expect(rows[0].text()).toContain('48,200')
    expect(rows[0].text()).toContain('12,950')

    expect(rows[2].text()).toContain('2026-11')
    expect(rows[2].text()).toContain(copy('settings.advisor.audit.provider_unknown'))

    const numericCells = wrapper.findAll('[data-testid="advisor-audit-num"]')
    expect(numericCells.length).toBe(12)
    for (const cell of numericCells) {
      expect(cell.classes()).toContain('font-mono')
      expect(cell.classes()).toContain('tabular-nums')
    }
  })

  it('renders an empty state when no advisor runs have been recorded', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockResolvedValue({ months: [] })

    wrapper = await mountSettings(port)

    expect(byTestId(wrapper, 'advisor-audit-empty').exists()).toBe(true)
    expect(byTestId(wrapper, 'advisor-audit-empty').text()).toContain(copy('settings.advisor.audit.empty.title'))
    expect(wrapper.findAll('[data-testid="advisor-audit-row"]')).toHaveLength(0)
  })

  it('renders a skeleton while monthly usage is loading', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockReturnValue(new Promise(() => undefined))

    wrapper = await mountSettings(port)

    expect(byTestId(wrapper, 'advisor-audit-loading').exists()).toBe(true)
  })

  it('surfaces a controlled error alert on load failure without hiding the purge control', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockRejectedValueOnce(new Error('network error'))

    wrapper = await mountSettings(port)

    const errorAlert = byTestId(wrapper, 'advisor-audit-error')
    expect(errorAlert.exists()).toBe(true)
    expect(errorAlert.attributes('role')).toBe('alert')
    expect(errorAlert.text()).toContain(copy('settings.advisor.audit.load_failed'))
    expect(byTestId(wrapper, 'advisor-audit-purge-trigger').exists()).toBe(true)
  })

  it('gates purge behind AlertDialog confirmation and does not call purgeRuns when cancelled', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockResolvedValue(SAMPLE_USAGE)

    wrapper = await mountSettings(port)

    await byTestId(wrapper, 'advisor-audit-purge-trigger').trigger('click')
    await flushPromises()

    const cancelButton = document.body.querySelector('[data-testid="advisor-audit-purge-cancel"]') as HTMLElement | null
    expect(cancelButton).not.toBeNull()
    cancelButton!.click()
    await flushPromises()

    expect(port.purgeRuns).not.toHaveBeenCalled()
    expect(wrapper.findAll('[data-testid="advisor-audit-row"]')).toHaveLength(3)
  })

  it('purges audit runs on AlertDialog confirm, invalidates usage query to empty, and toasts deletedCount', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage)
      .mockResolvedValueOnce(SAMPLE_USAGE)
      .mockResolvedValueOnce({ months: [] })
    vi.mocked(port.purgeRuns).mockResolvedValueOnce({ deletedCount: 22 })

    wrapper = await mountSettings(port)
    expect(wrapper.findAll('[data-testid="advisor-audit-row"]')).toHaveLength(3)

    await byTestId(wrapper, 'advisor-audit-purge-trigger').trigger('click')
    await flushPromises()

    const confirmButton = document.body.querySelector('[data-testid="advisor-audit-purge-confirm"]') as HTMLElement | null
    expect(confirmButton).not.toBeNull()
    confirmButton!.click()
    await flushPromises()

    expect(port.purgeRuns).toHaveBeenCalledTimes(1)
    expect(port.getMonthlyUsage).toHaveBeenCalledTimes(2)
    expect(byTestId(wrapper, 'advisor-audit-empty').exists()).toBe(true)
    expect(toast.success).toHaveBeenCalledWith(copy('settings.advisor.audit.purge.success', { count: '22' }))
  })

  it('surfaces error feedback and keeps controls operable when purge fails', async () => {
    const port = createSettingsPort()
    vi.mocked(port.getMonthlyUsage).mockResolvedValue(SAMPLE_USAGE)
    vi.mocked(port.purgeRuns).mockRejectedValueOnce(new Error('purge failed'))

    wrapper = await mountSettings(port)

    await byTestId(wrapper, 'advisor-audit-purge-trigger').trigger('click')
    await flushPromises()

    const confirmButton = document.body.querySelector('[data-testid="advisor-audit-purge-confirm"]') as HTMLElement | null
    expect(confirmButton).not.toBeNull()
    confirmButton!.click()
    await flushPromises()

    const purgeError = byTestId(wrapper, 'advisor-audit-purge-error')
    expect(purgeError.exists()).toBe(true)
    expect(purgeError.attributes('role')).toBe('alert')
    expect(purgeError.text()).toContain(copy('settings.advisor.audit.purge.failed'))
    expect(toast.error).toHaveBeenCalledWith(copy('settings.advisor.audit.purge.failed'))
    expect(byTestId(wrapper, 'advisor-audit-purge-trigger').exists()).toBe(true)
    expect(byTestId(wrapper, 'advisor-audit-purge-trigger').attributes('disabled')).toBeUndefined()
  })
})
