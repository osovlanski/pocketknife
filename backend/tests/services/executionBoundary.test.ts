import express, { Request } from 'express';
import supertest from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { agent, registry } = vi.hoisted(() => {
  const agent = { execute: vi.fn(), isRunning: vi.fn(), getUserHistory: vi.fn() };
  return { agent, registry: { get: vi.fn(() => agent), getAll: vi.fn(() => []) } };
});
vi.mock('../../src/agents', () => ({ agentRegistry: registry }));
vi.mock('../../src/agents/AgentRegistry', () => ({ agentRegistry: registry }));
vi.mock('../../src/services/core/databaseService', () => ({ databaseService: {}, getPrisma: () => null }));
import routes from '../../src/routes/agents';
import { agentOrchestratorService } from '../../src/services/assistant/agentOrchestratorService';
import { executionContext } from '../../src/services/core/executionContext';
import { emitUserEvent } from '../../src/utils/userEvents';

describe('execution identity boundaries', () => {
  beforeEach(() => {
    vi.clearAllMocks(); agent.isRunning.mockReturnValue(false);
    agent.execute.mockResolvedValue({ success: true }); agent.getUserHistory.mockResolvedValue([]);
  });
  const app = (authenticated: boolean) => {
    const server = express(); server.use(express.json());
    server.use((req, _res, next) => {
      if (authenticated) Object.assign(req, { userId: 'verified-owner', isAuthenticated: true });
      next();
    });
    server.use('/agents', routes); return server;
  };
  it('ignores a forged body identity and scopes history to the verified principal', async () => {
    await supertest(app(true)).post('/agents/todo/execute').send({ action: 'get-tasks', userId: 'victim' }).expect(200);
    expect(agent.execute).toHaveBeenCalledWith({ action: 'get-tasks', userId: 'verified-owner' });
    await supertest(app(true)).get('/agents/todo/history').expect(200);
    expect(agent.getUserHistory).toHaveBeenCalledWith('verified-owner', 50);
  });
  it('does not use body identity as a fallback when no principal exists', async () => {
    await supertest(app(false)).post('/agents/todo/execute').send({ action: 'get-tasks', userId: 'victim' }).expect(401);
    expect(agent.execute).not.toHaveBeenCalled();
  });
  it('preserves the validated action and identity across orchestrator dispatch', async () => {
    await agentOrchestratorService.executeAgentAction('todo', 'get-tasks', { action: 'delete-task', userId: 'victim' }, 'verified-owner');
    expect(agent.execute).toHaveBeenCalledWith({ action: 'get-tasks', userId: 'verified-owner' });
  });
  it('targets only the current user room and suppresses unowned personal events', () => {
    const emit = vi.fn(); const to = vi.fn(() => ({ emit }));
    const io = { to } as any;
    emitUserEvent(io, 'log', { private: true });
    expect(to).not.toHaveBeenCalled();
    executionContext.run({ userId: 'alice', userEmail: 'alice@example.test' }, () => emitUserEvent(io, 'log', { private: true }));
    expect(to).toHaveBeenCalledWith('user:alice');
    expect(emit).toHaveBeenCalledWith('log', { private: true });
  });
});
