import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { Request, Response } from 'express';
const { findUnique, initialize } = vi.hoisted(() => ({ findUnique: vi.fn(), initialize: vi.fn() }));
vi.mock('../../src/services/core/databaseService', () => ({ getPrisma: () => ({ user: { findUnique } }) }));
vi.mock('../../src/services/email/googleAuthService', () => ({ default: { initialize } }));
import { authenticate } from '../../src/middleware/authMiddleware';
import { SESSION_COOKIE, sessionService } from '../../src/services/core/sessionService';

describe('verified session boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('SESSION_SECRET', 'test-only-session-secret-at-least-32-characters');
    findUnique.mockResolvedValue({ id: 'owner', email: 'owner@example.test', role: 'USER', status: 'ACTIVE' });
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
  const request = (headers = {}, cookies = {}, path = '/api/agents', method = 'GET') => ({ headers, cookies, path, method, query: {} }) as Request;

  it.each(['owner', 'owner@example.test'])('rejects unsigned identity %s', async token => {
    const next = vi.fn();
    await authenticate(request({ authorization: `Bearer ${token}` }), {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(findUnique).not.toHaveBeenCalled();
  });
  it('does not accept an email header or a globally connected account as login', async () => {
    const next = vi.fn();
    await authenticate(request({ 'x-user-email': 'admin@example.test' }), {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });
  it('accepts a valid signed token and reloads current roles', async () => {
    const req = request({ authorization: `Bearer ${sessionService.createToken('owner')}` });
    const next = vi.fn();
    await authenticate(req, {} as Response, next);
    expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'owner' } }));
    expect(req).toMatchObject({ userId: 'owner', userRole: 'USER', isAuthenticated: true });
    expect(next).toHaveBeenCalledWith();
  });
  it('rejects tampering, expiration and inactive accounts', async () => {
    const token = sessionService.createToken('owner');
    expect(sessionService.verifyToken(`${token}x`)).toBeNull();
    vi.useFakeTimers();
    vi.advanceTimersByTime(9 * 60 * 60 * 1000);
    expect(sessionService.verifyToken(token)).toBeNull();
    vi.useRealTimers();
    findUnique.mockResolvedValue({ id: 'owner', status: 'SUSPENDED' });
    const next = vi.fn();
    await authenticate(request({ authorization: `Bearer ${sessionService.createToken('owner')}` }), {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
  });
  it('rejects cross-site cookie writes', async () => {
    vi.stubEnv('FRONTEND_URL', 'https://app.example.test');
    const next = vi.fn();
    await authenticate(request({ origin: 'https://attacker.example.test' }, { [SESSION_COOKIE]: sessionService.createToken('owner') }, '/api/todo', 'POST'), {} as Response, next);
    expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(findUnique).not.toHaveBeenCalled();
  });
  it('keeps readiness public but protects Google mutations and lookalike health paths', async () => {
    for (const path of ['/ready', '/health/integrations']) {
      const next = vi.fn();
      await authenticate(request({}, {}, path), {} as Response, next);
      expect(next).toHaveBeenCalledWith();
    }
    for (const path of ['/api/auth/google/disconnect', '/health-secrets']) {
      const next = vi.fn();
      await authenticate(request({}, {}, path), {} as Response, next);
      expect(next.mock.calls[0][0]).toBeInstanceOf(Error);
    }
  });
  it('requires matching, unexpired OAuth state cookies', () => {
    const cookie = vi.fn();
    const res = { cookie, clearCookie: vi.fn() } as unknown as Response;
    const state = sessionService.createOAuthState(res);
    const req = { query: { state }, cookies: { [cookie.mock.calls[0][0]]: state } } as unknown as Request;
    expect(sessionService.consumeOAuthState(req, res)).toBe(true);
    req.query.state = 'forged';
    expect(sessionService.consumeOAuthState(req, res)).toBe(false);
  });
});
