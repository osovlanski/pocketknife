import express from 'express';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { findUnique, execute, initialize, handleCallback } = vi.hoisted(() => ({
  findUnique: vi.fn(), execute: vi.fn(), initialize: vi.fn(), handleCallback: vi.fn()
}));
vi.mock('../../src/services/core/databaseService', () => ({
  getPrisma: () => ({ user: { findUnique } }),
  default: {}
}));
vi.mock('../../src/services/email/googleAuthService', () => ({
  default: { initialize, handleCallback }
}));
vi.mock('../../src/agents/ToDoAgent', () => ({ todoAgent: { execute } }));

import { mountApi } from '../../src/routes/mountApi';
import { errorHandler } from '../../src/middleware/errorHandler';
import { sessionService, SESSION_COOKIE } from '../../src/services/core/sessionService';

describe('production API route authentication boundary', () => {
  const app = express();
  app.use(express.json(), cookieParser());
  mountApi(app);
  app.use(errorHandler);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('SESSION_SECRET', 'test-only-session-secret-at-least-32-characters');
    vi.stubEnv('FRONTEND_URL', 'https://app.example.test');
    findUnique.mockResolvedValue({ id: 'alice', email: 'alice@example.test', role: 'USER', status: 'ACTIVE' });
    execute.mockResolvedValue({ success: true, data: { tasks: [] } });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('rejects unsigned identity before reaching a real mounted domain route', async () => {
    await request(app).post('/api/todo/tasks').set('x-user-email', 'alice@example.test')
      .send({ title: 'Private task', userId: 'alice' }).expect(401);
    expect(execute).not.toHaveBeenCalled();
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('passes only the verified principal through the mounted controller', async () => {
    await request(app).post('/api/todo/tasks')
      .set('Authorization', `Bearer ${sessionService.createToken('alice')}`)
      .send({ title: 'Private task', userId: 'bob' }).expect(200);
    expect(execute).toHaveBeenCalledWith({ action: 'create-task', userId: 'alice', taskData: { title: 'Private task' } });
  });

  it('rejects admin impersonation through the actual admin router', async () => {
    await request(app).get('/api/admin/users')
      .set('Authorization', `Bearer ${sessionService.createToken('alice')}`)
      .set('x-user-email', 'admin@example.test').expect(403);
    expect(findUnique.mock.calls.every(([query]) => query.where.id === 'alice')).toBe(true);
  });

  it('rejects cross-site cookie writes before executing the controller', async () => {
    await request(app).post('/api/todo/tasks')
      .set('Cookie', `${SESSION_COOKIE}=${sessionService.createToken('alice')}`)
      .set('Origin', 'https://attacker.example.test').send({ title: 'Injected task' }).expect(403);
    expect(execute).not.toHaveBeenCalled();
  });

  it('rejects an OAuth callback with no matching browser state before provider access', async () => {
    const response = await request(app).get('/api/auth/google/callback?code=fake&state=forged').expect(302);
    expect(response.headers.location).toContain('auth=error');
    expect(handleCallback).not.toHaveBeenCalled();
  });
});
