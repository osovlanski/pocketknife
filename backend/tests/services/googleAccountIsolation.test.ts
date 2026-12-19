import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ findUnique: vi.fn(), findFirst: vi.fn(), upsert: vi.fn(), clients: [] as any[] }));
vi.mock('../../src/services/core/databaseService', () => ({ getPrisma: () => ({ oAuthToken: mocks }) }));
vi.mock('googleapis', () => ({ google: { auth: { OAuth2: vi.fn().mockImplementation(() => {
  const client = {
    credentials: {} as Record<string, unknown>,
    on: vi.fn(),
    setCredentials: vi.fn(function(this: typeof client, credentials) { this.credentials = credentials; }),
    generateAuthUrl: vi.fn(),
    getToken: vi.fn().mockResolvedValue({ tokens: { access_token: 'new-test-access', refresh_token: 'new-test-refresh', id_token: 'test-identity' } }),
    verifyIdToken: vi.fn().mockResolvedValue({ getPayload: () => ({ email: 'verified@example.test', email_verified: true }) })
  };
  mocks.clients.push(client);
  return client;
}) } } }));

describe('Google account credentials', () => {
  beforeEach(() => {
    vi.resetModules(); vi.clearAllMocks(); mocks.clients.length = 0;
    vi.stubEnv('ENCRYPTION_KEY', 'test-only-encryption-key-32-characters');
    mocks.findUnique.mockImplementation(async ({ where }) => ({
      accessToken: `access-for-${where.provider_userEmail.userEmail}`,
      refreshToken: null, expiryDate: new Date(Date.now() + 3600000)
    }));
    mocks.upsert.mockResolvedValue({});
  });
  afterEach(() => vi.unstubAllEnvs());
  it('uses distinct clients and exact account lookups for concurrent users', async () => {
    const { executionContext } = await import('../../src/services/core/executionContext');
    const { default: service } = await import('../../src/services/email/googleAuthService');
    const clients = await Promise.all(['alice', 'bob'].map(userId => executionContext.run({ userId, userEmail: `${userId}@example.test` }, async () => {
      await service.initialize();
      return service.getValidClient();
    })));
    expect(clients[0]).not.toBe(clients[1]);
    expect(clients[0].credentials.access_token).toBe('access-for-alice@example.test');
    expect(clients[1].credentials.access_token).toBe('access-for-bob@example.test');
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });
  it('requires verified Google identity and encrypts persisted tokens', async () => {
    const { default: service } = await import('../../src/services/email/googleAuthService');
    expect(await service.handleCallback('test-code')).toMatchObject({ success: true, email: 'verified@example.test' });
    const write = mocks.upsert.mock.calls[0][0];
    expect(write.where.provider_userEmail.userEmail).toBe('verified@example.test');
    expect(write.create.accessToken).toMatch(/^enc:v1:/);
    expect(write.create.refreshToken).toMatch(/^enc:v1:/);
    expect(JSON.stringify(write)).not.toContain('new-test-access');
    expect(JSON.stringify(write)).not.toContain('new-test-refresh');
  });

});
