import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { defineComponent, ref } from 'vue';
import { PiniaColada, useQueryCache } from '@pinia/colada';
import { createPinia } from 'pinia';
import type { VaultRememberStatus, VaultStatus } from '@criptofolio/shared-types';
import VaultSettings from '@/views/Settings/components/VaultSettings.vue';
import { Switch } from '@/components/ui/switch';
import { en } from '@/i18n/dictionaries/en';
import { VAULT_PORT_KEY } from '@/core/injectionKeys';
import { VAULT_STATUS_KEY } from '@/composables/queries/useVaultQueries';
import { ADVISOR_CONFIG_KEY } from '@/composables/queries/useAdvisorQueries';
import type { IVaultPort } from '@/core/domain/ports/IVaultPort';

const {
  unlockMutateAsyncMock,
  lockMutateAsyncMock,
  setRememberMutateAsyncMock,
  saveKeyMutateAsyncMock,
  toggleProviderMutateMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  unlockMutateAsyncMock: vi.fn(),
  lockMutateAsyncMock: vi.fn(),
  setRememberMutateAsyncMock: vi.fn(),
  saveKeyMutateAsyncMock: vi.fn(),
  toggleProviderMutateMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}));

const statusRef = ref<VaultStatus>({
  isUnlocked: false,
  configuredServices: [],
  enabledServices: [],
  rememberOnDevice: { kind: 'not_remembered' },
});

vi.mock('vue-sonner', () => ({
  toast: {
    success: toastSuccessMock,
    error: toastErrorMock,
    info: vi.fn(),
  },
}));

vi.mock('@/composables/useI18n', () => ({
  useI18n: () => ({
    t: (key: keyof typeof en) => en[key] || key,
  }),
}));

vi.mock('@/composables/queries/useVaultQueries', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/composables/queries/useVaultQueries')>();
  return {
    ...actual,
    useVaultStatusQuery: () => ({
      data: statusRef,
    }),
    useVaultProvidersQuery: () => ({
      data: ref([]),
    }),
  };
});

vi.mock('@/composables/queries/useVaultMutations', () => ({
  useUnlockVaultMutation: () => ({
    mutateAsync: unlockMutateAsyncMock,
    isLoading: ref(false),
  }),
  useLockVaultMutation: () => ({
    mutateAsync: lockMutateAsyncMock,
    isLoading: ref(false),
  }),
  useSetVaultRememberMutation: () => ({
    mutateAsync: setRememberMutateAsyncMock,
    isLoading: ref(false),
  }),
  useSaveVaultKeyMutation: () => ({
    mutateAsync: saveKeyMutateAsyncMock,
    isLoading: ref(false),
  }),
  useToggleVaultProviderMutation: () => ({
    mutate: toggleProviderMutateMock,
    isLoading: ref(false),
  }),
}));

vi.mock('@/composables/queries/useSettingsQueries', () => ({
  useActiveMarketProviderQuery: () => ({
    data: ref('kraken'),
  }),
}));

vi.mock('@/composables/queries/useSettingsMutations', () => ({
  useToggleActiveMarketProviderMutation: () => ({
    mutate: vi.fn(),
    isLoading: ref(false),
  }),
}));

function setStatus(overrides: Partial<VaultStatus>) {
  statusRef.value = {
    isUnlocked: false,
    configuredServices: [],
    enabledServices: [],
    rememberOnDevice: { kind: 'not_remembered' },
    ...overrides,
  };
}

describe('VaultSettings.vue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setStatus({
      isUnlocked: false,
      rememberOnDevice: { kind: 'not_remembered' },
    });
  });

  it('renders locked state by default with remember switch OFF and security trade-off disclosure', () => {
    const wrapper = mount(VaultSettings);

    expect(wrapper.text()).toContain(en['vault.title']);
    expect(wrapper.text()).toContain(en['vault.locked.title']);
    expect(wrapper.find('input[type="password"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="vault-lock-button"]').exists()).toBe(false);

    const rememberSwitch = wrapper.find('[data-testid="vault-remember-switch"]');
    expect(rememberSwitch.exists()).toBe(true);
    expect(rememberSwitch.attributes('data-state')).toBe('unchecked');
    expect(rememberSwitch.attributes('disabled')).toBeUndefined();

    expect(wrapper.text()).toContain(en['vault.remember.label']);
    expect(wrapper.find('[data-testid="vault-remember-tradeoff"]').text()).toBe(
      en['vault.remember.tradeoff'],
    );
    expect(wrapper.find('[data-testid="vault-remember-unavailable-reason"]').exists()).toBe(false);
  });

  it('submits unlock with rememberOnDevice false by default and true when opted in', async () => {
    unlockMutateAsyncMock.mockResolvedValue(undefined);
    const wrapper = mount(VaultSettings);

    await wrapper.find('input[type="password"]').setValue('master-pass-1');
    await wrapper
      .findAll('button')
      .find((btn) => btn.text().includes(en['vault.locked.unlock_btn']))!
      .trigger('click');
    await flushPromises();

    expect(unlockMutateAsyncMock).toHaveBeenCalledWith({
      password: 'master-pass-1',
      rememberOnDevice: false,
    });

    await wrapper.find('input[type="password"]').setValue('master-pass-2');
    const switchComponent = wrapper.findComponent(Switch);
    switchComponent.vm.$emit('update:modelValue', true);
    await flushPromises();

    expect(wrapper.find('[data-testid="vault-remember-switch"]').attributes('data-state')).toBe(
      'checked',
    );

    await wrapper
      .findAll('button')
      .find((btn) => btn.text().includes(en['vault.locked.unlock_btn']))!
      .trigger('click');
    await flushPromises();

    expect(unlockMutateAsyncMock).toHaveBeenLastCalledWith({
      password: 'master-pass-2',
      rememberOnDevice: true,
    });
    expect(wrapper.find('[data-testid="vault-remember-switch"]').attributes('data-state')).toBe(
      'unchecked',
    );
  });

  it.each<[VaultRememberStatus, string]>([
    [
      { kind: 'unavailable', reason: 'keyring_unavailable' },
      'vault.remember.unavailable.keyring_unavailable',
    ],
    [{ kind: 'unavailable', reason: 'demo_mode' }, 'vault.remember.unavailable.demo_mode'],
  ])(
    'disables remember switch in locked state and shows localized reason for %o',
    (rememberOnDevice, expectedReasonKey) => {
      setStatus({ isUnlocked: false, rememberOnDevice });
      const wrapper = mount(VaultSettings);

      const rememberSwitch = wrapper.find('[data-testid="vault-remember-switch"]');
      expect(rememberSwitch.attributes('disabled')).toBeDefined();
      expect(rememberSwitch.attributes('data-state')).toBe('unchecked');
      expect(wrapper.find('[data-testid="vault-remember-unavailable-reason"]').text()).toBe(
        en[expectedReasonKey],
      );
    },
  );

  it('renders Lock Vault button and unlocked remember panel reflecting status and invoking mutations', async () => {
    lockMutateAsyncMock.mockResolvedValue(undefined);
    setRememberMutateAsyncMock.mockResolvedValue({ kind: 'remembered' });
    setStatus({
      isUnlocked: true,
      rememberOnDevice: { kind: 'not_remembered' },
    });

    const wrapper = mount(VaultSettings);

    const lockBtn = wrapper.find('[data-testid="vault-lock-button"]');
    expect(lockBtn.exists()).toBe(true);
    expect(lockBtn.text()).toContain(en['vault.actions.lock']);

    const rememberSwitch = wrapper.find('[data-testid="vault-remember-switch"]');
    expect(rememberSwitch.exists()).toBe(true);
    expect(rememberSwitch.attributes('data-state')).toBe('unchecked');
    expect(rememberSwitch.attributes('disabled')).toBeUndefined();
    expect(wrapper.find('[data-testid="vault-remember-tradeoff"]').text()).toBe(
      en['vault.remember.tradeoff'],
    );

    wrapper.findComponent(Switch).vm.$emit('update:modelValue', true);
    await flushPromises();
    expect(setRememberMutateAsyncMock).toHaveBeenCalledWith(true);

    setStatus({
      isUnlocked: true,
      rememberOnDevice: { kind: 'remembered' },
    });
    await flushPromises();
    expect(wrapper.find('[data-testid="vault-remember-switch"]').attributes('data-state')).toBe(
      'checked',
    );

    await lockBtn.trigger('click');
    await flushPromises();
    expect(lockMutateAsyncMock).toHaveBeenCalledTimes(1);
  });

  it.each<[VaultRememberStatus, string]>([
    [
      { kind: 'unavailable', reason: 'keyring_unavailable' },
      'vault.remember.unavailable.keyring_unavailable',
    ],
    [{ kind: 'unavailable', reason: 'demo_mode' }, 'vault.remember.unavailable.demo_mode'],
  ])(
    'disables remember switch in unlocked state and shows localized reason for %o',
    (rememberOnDevice, expectedReasonKey) => {
      setStatus({ isUnlocked: true, rememberOnDevice });
      const wrapper = mount(VaultSettings);

      const rememberSwitch = wrapper.find('[data-testid="vault-remember-switch"]');
      expect(rememberSwitch.attributes('disabled')).toBeDefined();
      expect(rememberSwitch.attributes('data-state')).toBe('unchecked');
      expect(wrapper.find('[data-testid="vault-remember-unavailable-reason"]').text()).toBe(
        en[expectedReasonKey],
      );
    },
  );
});

describe('useVaultMutations cache invalidation & vault use cases', () => {
  it('invalidates both VAULT_STATUS_KEY and ADVISOR_CONFIG_KEY on unlock/lock, and VAULT_STATUS_KEY on setRemember', async () => {
    const actualMutations = await vi.importActual<
      typeof import('@/composables/queries/useVaultMutations')
    >('@/composables/queries/useVaultMutations');

    const fakePort: IVaultPort = {
      getVaultStatus: vi.fn(),
      getProviders: vi.fn(),
      unlockVault: vi.fn().mockResolvedValue(undefined),
      lockVault: vi.fn().mockResolvedValue(undefined),
      setRememberOnDevice: vi.fn().mockResolvedValue({ kind: 'remembered' }),
      saveVaultKey: vi.fn(),
      toggleVaultProvider: vi.fn(),
    };

    let invalidateSpy!: ReturnType<typeof vi.spyOn>;
    let runUnlock!: (input: { password: string; rememberOnDevice?: boolean }) => Promise<void>;
    let runLock!: () => Promise<void>;
    let runSetRemember!: (remember: boolean) => Promise<VaultRememberStatus>;

    const Harness = defineComponent({
      setup() {
        const cache = useQueryCache();
        invalidateSpy = vi.spyOn(cache, 'invalidateQueries');
        const unlock = actualMutations.useUnlockVaultMutation();
        const lock = actualMutations.useLockVaultMutation();
        const remember = actualMutations.useSetVaultRememberMutation();
        runUnlock = unlock.mutateAsync;
        runLock = lock.mutateAsync;
        runSetRemember = remember.mutateAsync;
        return () => null;
      },
    });

    const pinia = createPinia();
    mount(Harness, {
      global: {
        plugins: [pinia, PiniaColada],
        provide: {
          [VAULT_PORT_KEY as symbol]: fakePort,
        },
      },
    });

    await runUnlock({ password: 'secret', rememberOnDevice: true });
    expect(fakePort.unlockVault).toHaveBeenCalledWith('secret', true);
    expect(invalidateSpy).toHaveBeenCalledWith({ key: VAULT_STATUS_KEY });
    expect(invalidateSpy).toHaveBeenCalledWith({ key: ADVISOR_CONFIG_KEY });

    invalidateSpy.mockClear();
    await runLock();
    expect(fakePort.lockVault).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledWith({ key: VAULT_STATUS_KEY });
    expect(invalidateSpy).toHaveBeenCalledWith({ key: ADVISOR_CONFIG_KEY });

    invalidateSpy.mockClear();
    const res = await runSetRemember(true);
    expect(res).toEqual({ kind: 'remembered' });
    expect(fakePort.setRememberOnDevice).toHaveBeenCalledWith(true);
    expect(invalidateSpy).toHaveBeenCalledWith({ key: VAULT_STATUS_KEY });
  });
});
