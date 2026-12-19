import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
vi.mock('../../src/services/core/databaseService', () => ({
  getPrisma: () => null,
  databaseService: { isConfigured: () => false, getDefaultUser: async () => null, logActivity: vi.fn() }
}));
import { AbstractAgent } from '../../src/agents/AbstractAgent';
import { getManifest } from '../../src/agents/manifests';
import { AgentParams, AgentResult } from '../../src/agents/types';

class TestAgent extends AbstractAgent {
  readonly metadata = getManifest('todo');
  protected validationSchemas = { write: z.object({ action: z.literal('write'), title: z.string().trim() }) };
  constructor(private operation: (params: AgentParams) => Promise<AgentResult>) {
    super({ defaultTimeoutMs: 100, retryOptions: { maxRetries: 3, initialDelayMs: 1 } });
  }
  protected run(params: AgentParams) { return this.operation(params); }
}

describe('agent execution safety', () => {
  afterEach(() => vi.useRealTimers());
  it('executes parsed data while preserving trusted identity', async () => {
    const run = vi.fn().mockResolvedValue({ success: true });
    await new TestAgent(run).execute({ action: 'write', title: '  task  ', userId: 'alice', unexpected: 'discard' });
    expect(run).toHaveBeenCalledWith({ action: 'write', title: 'task', userId: 'alice' });
  });
  it('does not retry an entire action after a retryable network error', async () => {
    const run = vi.fn().mockRejectedValue(Object.assign(new Error('connection reset'), { code: 'ECONNRESET' }));
    expect(await new TestAgent(run).execute({ action: 'write', title: 'task' })).toMatchObject({ success: false });
    expect(run).toHaveBeenCalledTimes(1);
  });
  it('retains ownership after timeout until underlying work settles', async () => {
    vi.useFakeTimers();
    let finish!: (result: AgentResult) => void;
    const run = vi.fn().mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue({ success: true });
    const agent = new TestAgent(run);
    const first = agent.execute({ action: 'write', title: 'task', userId: 'alice' });
    await vi.advanceTimersByTimeAsync(101);
    expect(await first).toMatchObject({ success: false, error: expect.stringContaining('timed out') });
    expect(agent.ownsExecution('alice')).toBe(true);
    expect(agent.ownsExecution('bob')).toBe(false);
    expect(await agent.execute({ action: 'write', title: 'other', userId: 'bob' })).toMatchObject({ success: false, error: expect.stringContaining('already running') });
    finish({ success: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(await agent.execute({ action: 'write', title: 'other', userId: 'bob' })).toMatchObject({ success: true });
  });
  it('reports returned failures as error state', async () => {
    const agent = new TestAgent(async () => ({ success: false, error: 'provider unavailable' }));
    await agent.execute({ action: 'write', title: 'task' });
    expect(agent.getState().status).toBe('error');
  });
  it('does not expose private provider errors in shared status snapshots', async () => {
    const agent = new TestAgent(async () => { throw new Error('private document contents'); });
    expect(await agent.execute({ action: 'write', title: 'task' })).toMatchObject({ success: false, error: 'private document contents' });
    expect(agent.getState().lastError).toBe('Execution failed');
  });
});
