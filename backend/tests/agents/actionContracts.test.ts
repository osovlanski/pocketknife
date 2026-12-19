import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/services/core/databaseService', () => ({ getPrisma: () => null, databaseService: { isConfigured: () => false, logActivity: vi.fn() } }));
vi.mock('../../src/services/jobs/jobSourceService', () => ({ default: { searchAllSources: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../src/services/jobs/jobWorkspaceService', () => ({ jobWorkspaceService: { saveResults: vi.fn() } }));
vi.mock('../../src/services/problemSolving/problemSolvingService', () => ({ default: { searchProblems: vi.fn().mockResolvedValue([]) } }));
vi.mock('../../src/services/email/emailWorkflowService', () => ({ emailWorkflowService: { processUnread: vi.fn().mockResolvedValue({ processed: 1, errors: 0 }) } }));
import { initializeAgents, agentRegistry } from '../../src/agents';
import { AGENT_MANIFESTS } from '../../src/agents/manifests';
import { actionJsonSchema } from '../../src/agents/actionContracts';
import { createAgentTools, executeTool, executeToolsParallel } from '../../src/services/assistant/toolCallingService';

const sample = (schema: any, key = ''): any => {
  if ('default' in schema) return schema.default;
  if (schema.enum) return schema.enum[0];
  if (schema.type === 'object') return Object.fromEntries((schema.required || []).map((name: string) => [name, sample(schema.properties[name], name)]));
  if (schema.type === 'array') return Array.from({ length: schema.minItems || 1 }, () => sample(schema.items || {}));
  if (schema.type === 'boolean') return true;
  if (schema.type === 'number' || schema.type === 'integer') return Math.max(1, schema.minimum || 0, (schema.exclusiveMinimum || 0) + 1);
  if (/date/i.test(key)) return '2030-06-01';
  return 'sample';
};

describe('advertised action execution contracts', () => {
  beforeAll(() => {
    initializeAgents();
    // Preserve each real run switch and base validation. Mock only its domain
    // leaf handlers so every advertised dispatch is exercised without providers.
    for (const agent of agentRegistry.getAll()) {
      const prototype = Object.getPrototypeOf(agent);
      for (const name of Object.getOwnPropertyNames(prototype)) {
        if (name !== 'constructor' && name !== 'run' && typeof (agent as any)[name] === 'function') {
          vi.spyOn(agent as any, name).mockResolvedValue({ success: true, data: { executed: true } });
        }
      }
    }
  });
  afterAll(() => vi.restoreAllMocks());

  for (const manifest of Object.values(AGENT_MANIFESTS)) {
    for (const capability of manifest.capabilities) {
      it(`${manifest.id}.${capability.action} has a callable native tool and valid payload`, async () => {
        const name = `${manifest.id}_${capability.action.replace(/-/g, '_')}`;
        const tool = createAgentTools().find(tool => tool.name === name);
        expect(tool).toBeDefined();
        expect(tool?.input_schema).toEqual(actionJsonSchema(manifest, capability));
        expect(Object.keys(tool!.input_schema.properties || {}).sort()).toEqual(capability.parameters.map(param => param.name).sort());
        const result = await executeTool(name, sample(tool!.input_schema), 'contract-user');
        expect(result, JSON.stringify(result)).toMatchObject({ success: true });
      });
    }
  }

  it('rejects the formerly advertised flat task payload before executing its handler', async () => {
    expect(await executeTool('todo_create_task', { title: 'wrong shape' }, 'contract-user')).toMatchObject({ success: false, error: expect.stringContaining('taskData') });
  });
  it('rejects reserved identity fields inside cross-call parameters', async () => {
    expect(await executeTool('agent_cross_call', { agentId: 'news', action: 'search', params: { query: 'news', userId: 'victim' } }, 'contract-user'))
      .toMatchObject({ success: false, error: expect.stringContaining('reserved') });
  });
  it('correlates repeated same-name tool calls by their individual IDs', async () => {
    const news = agentRegistry.get('news') as any;
    news.searchNews.mockImplementation(async (params: any) => ({ success: true, data: { query: params.query } }));
    const results = await executeToolsParallel([
      { id: 'first', name: 'news_search', input: { query: 'first query' } },
      { id: 'second', name: 'news_search', input: { query: 'second query' } }
    ], 'contract-user');
    expect(results.get('first')).toMatchObject({ data: { query: 'first query' } });
    expect(results.get('second')).toMatchObject({ data: { query: 'second query' } });
    expect(results.size).toBe(2);
  });
});
