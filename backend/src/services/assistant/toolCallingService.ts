import type { Tool } from '@anthropic-ai/sdk/resources/messages';
import { z } from 'zod';
import { agentRegistry } from '../../agents/AgentRegistry';
import type { AgentId } from '../../agents/types';
import { actionJsonSchema, actionPayloadSchema } from '../../agents/actionContracts';
import { agentOrchestratorService } from './agentOrchestratorService';
import logger from '../../utils/logger';
import { configService } from '../core/configService';

export interface ToolExecutionResult { success: boolean; data?: unknown; error?: string }
const webSchema = z.object({ query: z.string().min(1).max(2000), type: z.string().optional() }).strict();
const crossSchema = z.object({ agentId: z.string(), action: z.string(), params: z.record(z.string(), z.unknown()).optional() }).strict();
const toolName = (id: string, action: string) => `${id}_${action.replace(/-/g, '_')}`;

export const createAgentTools = (): Tool[] => {
  const tools: Tool[] = [];
  for (const agent of agentRegistry.getAll()) {
    if (agent.metadata.id === 'assistant') continue;
    for (const capability of agent.metadata.capabilities) {
      tools.push({ name: toolName(agent.metadata.id, capability.action), description: capability.description,
        input_schema: actionJsonSchema(agent.metadata, capability) as Tool['input_schema'] });
    }
  }
  tools.push({ name: 'web_search', description: 'Search public web information. Do not send private account data.', input_schema: z.toJSONSchema(webSchema) as Tool['input_schema'] });
  tools.push({ name: 'agent_cross_call', description: 'Invoke a supported agent action using its documented parameters.', input_schema: z.toJSONSchema(crossSchema) as Tool['input_schema'] });
  return tools;
};

export const executeTool = async (name: string, input: Record<string, unknown>, userId?: string): Promise<ToolExecutionResult> => {
  try {
    if (!userId) return { success: false, error: 'Authentication required' };
    if (name === 'web_search') {
      const parsed = webSchema.safeParse(input);
      return parsed.success ? executeWebSearch(parsed.data) : { success: false, error: 'Invalid input: web search parameters' };
    }
    let id: AgentId | undefined;
    let action: string | undefined;
    let payload = input;
    if (name === 'agent_cross_call') {
      const parsed = crossSchema.safeParse(input);
      if (!parsed.success) return { success: false, error: 'Invalid input: cross-call parameters' };
      id = parsed.data.agentId as AgentId;
      action = parsed.data.action;
      payload = parsed.data.params || {};
    } else {
      for (const agent of agentRegistry.getAll()) {
        const cap = agent.metadata.capabilities.find(capability => toolName(agent.metadata.id, capability.action) === name);
        if (cap) { id = agent.metadata.id; action = cap.action; break; }
      }
    }
    if (!id || !action || id === 'assistant') return { success: false, error: `Unknown tool: ${name}` };
    if ('userId' in payload || 'action' in payload) return { success: false, error: 'Invalid input: reserved execution fields' };
    const agent = agentRegistry.get(id);
    const schema = agent && actionPayloadSchema(agent.metadata, action);
    if (!schema) return { success: false, error: `Unknown tool: ${name}` };
    const parsed = schema.safeParse(payload);
    if (!parsed.success) return { success: false, error: `Invalid input: ${parsed.error.issues.map(issue => issue.path.join('.')).join(', ')}` };
    const result = await agentOrchestratorService.executeAgentAction(id, action, parsed.data, userId);
    return { success: result.success, data: result.data, error: result.error ? sanitizeToolError(result.error) : undefined };
  } catch (error) { return { success: false, error: sanitizeToolError(error) }; }
};

/** Preserve model call IDs. Execute in order until actions have explicit parallel-read policies. */
export const executeToolsParallel = async (
  calls: Array<{ id: string; name: string; input: Record<string, unknown> }>, userId?: string
): Promise<Map<string, ToolExecutionResult>> => {
  if (calls.some(call => !call.id) || new Set(calls.map(call => call.id)).size !== calls.length) throw new Error('Tool calls require unique IDs');
  const results = new Map<string, ToolExecutionResult>();
  for (const call of calls) results.set(call.id, await executeTool(call.name, call.input, userId));
  return results;
};

function sanitizeToolError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  // Check for safe error patterns
  const safePatterns = [
    /^Unknown tool:/,
    /^Agent not found:/,
    /^Invalid input:/,
    /^Tool .* not configured$/,
    /^No search service configured$/,
  ];

  for (const pattern of safePatterns) {
    if (pattern.test(message)) {
      return message;
    }
  }

  // Log the actual error
  logger.error('Tool execution error (sanitized)', { originalError: message });

  // Return generic message
  return 'Tool execution failed. Please try again.';
}


const executeWebSearch = async (
  params: { query: string; type?: string }
): Promise<ToolExecutionResult> => {
  try {
    // Try to use Google Search Service
    const { googleSearchService } = await import('../core/googleSearchService');

    if (googleSearchService.isConfigured) {
      interface SearchResult {
        title: string;
        link: string;
        snippet: string;
      }

      const results = await googleSearchService.search(params.query, 'general', { maxResults: configService.get('limits.assistant.toolCalling.googleSearch.maxResults', 5) as number });

      return {
        success: true,
        data: {
          results: (results as SearchResult[]).map((item) => ({
            title: item.title,
            url: item.link,
            snippet: item.snippet
          })) || []
        }
      };
    }

    // Fallback to Perplexity if available
    const { perplexityService } = await import('../integrations/perplexityService');
    if (perplexityService.isConfigured()) {
      const result = await perplexityService.search(params.query);
      return {
        success: true,
        data: result
      };
    }

    return {
      success: false,
      error: 'No search service configured'
    };
  } catch (error: unknown) {
    logger.fail('Web search failed', { error: error instanceof Error ? error.message : String(error) });
    return {
      success: false,
      error: sanitizeToolError(error)
    };
  }
};

export default { createAgentTools, executeTool, executeToolsParallel };
