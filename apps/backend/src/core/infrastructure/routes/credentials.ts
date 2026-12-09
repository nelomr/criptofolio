import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import {
  SetVaultRememberRequestSchema,
  UnlockVaultRequestSchema,
} from '@criptofolio/shared-types';
import { bffLogger } from '../../utils/logger.js';
import { container, type DIContainer } from '../di/container.js';

type Env = { Bindings: { MODE?: string; SECRET_API_KEY?: string } };

export type CredentialsRouteDeps = Pick<
  DIContainer,
  | 'unlockVaultUseCase'
  | 'lockVaultUseCase'
  | 'setVaultRememberUseCase'
  | 'getVaultStatusUseCase'
  | 'getAvailableProvidersUseCase'
  | 'storeServiceCredentialUseCase'
  | 'toggleVaultProviderUseCase'
>;

export function createCredentialsApi(deps: CredentialsRouteDeps = container) {
  return new Hono<Env>()
    .post('/vault/unlock', zValidator('json', UnlockVaultRequestSchema), async (c) => {
      const { password, rememberOnDevice } = c.req.valid('json');

      try {
        await deps.unlockVaultUseCase.execute(password, { rememberOnDevice });
        const status = await deps.getVaultStatusUseCase.execute();
        bffLogger.info('Vault Unlocked successfully');
        return c.json(
          {
            success: true,
            message: 'VAULT_UNLOCKED' as const,
            status,
            rememberOnDevice: status.rememberOnDevice,
          },
          200,
        );
      } catch (error) {
        const err = error as Error;
        if (err.message === 'INVALID_PASSWORD') {
          bffLogger.warn('Failed to unlock vault: Invalid password');
          return c.json({ success: false, error: 'INVALID_PASSWORD' as const }, 401);
        }
        bffLogger.error({ err: error }, 'Failed to unlock vault');
        return c.json({ success: false, error: 'VAULT_UNLOCK_FAILED' as const }, 500);
      }
    })
    .post('/vault/lock', async (c) => {
      const rememberOnDevice = await deps.lockVaultUseCase.execute();
      bffLogger.info('Vault Locked successfully');
      return c.json({ status: 'VAULT_LOCKED' as const, rememberOnDevice }, 200);
    })
    .put('/vault/remember', zValidator('json', SetVaultRememberRequestSchema), async (c) => {
      const { remember } = c.req.valid('json');

      try {
        const rememberOnDevice = await deps.setVaultRememberUseCase.execute(remember);
        return c.json({ rememberOnDevice }, 200);
      } catch (error) {
        const err = error as Error;
        if (err.message === 'VAULT_LOCKED') {
          return c.json({ error: 'VAULT_LOCKED' as const }, 401);
        }
        if (err.message === 'KEYRING_UNAVAILABLE') {
          return c.json({ error: 'KEYRING_UNAVAILABLE' as const }, 503);
        }
        bffLogger.error({ err: error }, 'Failed to update vault remember preference');
        return c.json({ error: 'VAULT_REMEMBER_FAILED' as const }, 500);
      }
    })
    .get('/vault/status', async (c) => {
      const status = await deps.getVaultStatusUseCase.execute();
      return c.json(status, 200);
    })
    .get('/vault/providers', async (c) => {
      const providers = await deps.getAvailableProvidersUseCase.execute();
      return c.json(providers, 200);
    })
    .post(
      '/vault/:service',
      zValidator(
        'json',
        z.object({
          payload: z.record(
            z.string().regex(/^[a-zA-Z0-9_+=/.-]{0,512}$/, 'INVALID_CREDENTIAL_FORMAT'),
          ),
        }),
      ),
      async (c) => {
        const serviceIdentifier = c.req.param('service');

        const providers = await deps.getAvailableProvidersUseCase.execute();
        if (!providers.some((p) => p.id === serviceIdentifier)) {
          return c.json({ success: false, error: 'UNKNOWN_PROVIDER' }, 400);
        }

        const { payload } = c.req.valid('json');

        try {
          await deps.storeServiceCredentialUseCase.execute(serviceIdentifier, payload);
          bffLogger.info({ service: serviceIdentifier }, 'Secured new credentials in vault');
          return c.json({ success: true, message: 'CREDENTIALS_SECURED' });
        } catch (error) {
          const err = error as Error;
          bffLogger.error({ err }, `Failed to store credentials for ${serviceIdentifier}`);
          const status = err.message === 'Vault is locked' ? 401 : 500;
          return c.json(
            {
              success: false,
              error: status === 401 ? 'VAULT_LOCKED' : 'VAULT_OPERATION_FAILED',
            },
            status,
          );
        }
      },
    )
    .patch(
      '/vault/:service/status',
      zValidator('json', z.object({ enabled: z.boolean() })),
      async (c) => {
        const serviceIdentifier = c.req.param('service');
        const { enabled } = c.req.valid('json');

        try {
          await deps.toggleVaultProviderUseCase.execute(serviceIdentifier, enabled);
          return c.json({ success: true, enabled });
        } catch (error) {
          const err = error as Error;
          bffLogger.error({ err }, `Failed to toggle provider ${serviceIdentifier}`);
          const status = err.message === 'Vault is locked' ? 401 : 500;
          return c.json(
            {
              success: false,
              error: status === 401 ? 'VAULT_LOCKED' : 'FAILED_TO_TOGGLE_PROVIDER',
            },
            status,
          );
        }
      },
    );
}

const credentialsApi = createCredentialsApi(container);

export default credentialsApi;
