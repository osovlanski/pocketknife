import { z } from 'zod';
import type { AgentCapability, AgentMetadata } from './types';

const text = () => z.string().min(1).max(2000);
const date = () => z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const item = z.object({ name: text(), quantity: z.number().positive().optional(), unit: text().optional(), category: text().optional() }).passthrough();
const trip = z.object({
  origin: text(), destinations: z.array(text()).min(1).max(10), departureDate: date(), returnDate: date().optional(),
  tripDuration: z.number().int().positive().max(365).optional(),
  passengers: z.object({ adults: z.number().int().min(1).max(9), children: z.number().int().min(0).max(9).optional(), infants: z.number().int().min(0).max(9).optional() }).default({ adults: 1 }),
  travelClass: z.enum(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']).default('ECONOMY'),
  budget: z.object({ max: z.number().positive(), currency: z.enum(['USD', 'EUR', 'ILS']) }).optional()
}).passthrough();

// Nested payload contracts are shared by discovery, native tools and execution.
// Other payload fields are generated from the authoritative manifest parameters.
const payloads: Record<string, z.ZodObject> = {
  'learning:search': z.object({ query: text(), sources: z.array(text()).max(10).optional(), timeRange: z.enum(['day', 'week', 'month', 'year']).optional() }),
  'problems:search': z.object({ query: text(), difficulty: z.enum(['easy', 'medium', 'hard', 'Easy', 'Medium', 'Hard']).optional(), source: text().optional() }),
  'travel:search': z.object({ searchRequest: trip, generatePlan: z.boolean().optional() }),
  'travel:generate-plan': z.object({ searchRequest: trip }),
  'todo:create-task': z.object({ taskData: z.object({ title: text(), description: z.string().max(10000).optional(), dueDate: date().optional(), dueTime: z.string().regex(/^\d{2}:\d{2}$/).optional(), priority: z.enum(['low', 'medium', 'high', 'urgent']).optional(), category: text().optional() }).passthrough() }),
  'todo:get-tasks': z.object({ filters: z.object({ status: text().optional(), category: text().optional() }).optional() }),
  'cooking:find-recipes': z.object({ recipeParams: z.object({ query: text().optional(), cuisine: text().optional(), mealType: text().optional(), dietaryRestrictions: z.array(text()).optional(), maxPrepTime: z.number().positive().optional(), ingredients: z.array(text()).optional(), useAvailableOnly: z.boolean().optional() }).passthrough().optional() }),
  'cooking:get-items': z.object({ filters: z.object({ category: text().optional(), status: text().optional() }).passthrough().optional() }),
  'news:get-feed': z.object({ maxResults: z.number().int().min(1).max(100).optional() }),
  'cooking:rami-levy-setup': z.object({ apiKey: z.string().min(1).max(16384), cookie: z.string().min(1).max(32768), ecomToken: z.string().max(16384).optional(), storeId: text().optional() }),
  'cooking:rami-levy-add-to-cart': z.object({ productId: text(), quantity: z.number().positive().max(100).optional() }),
  'cooking:add-item': z.object({ itemData: item }),
  'cooking:add-list-item': z.object({ listId: text(), listItemData: item }),
  'cooking:order-groceries': z.object({ preferredStores: z.array(text()).max(10).optional(), groceryItems: z.array(item).max(100).optional() }),
  'email:process': z.object({ maxEmails: z.number().int().min(1).max(100).optional() }),
  'jobs:extract-interview-questions': z.object({ imageBase64: z.string().min(1).max(15 * 1024 * 1024), imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'image/gif']).optional() }),
  'shopping:search-products': z.object({ query: text(), filters: z.object({ maxPrice: z.number().nonnegative().optional(), minPrice: z.number().nonnegative().optional() }).passthrough().optional() }),
  'diy:generate': z.object({ description: text(), category: text().optional(), skillLevel: z.enum(['beginner', 'intermediate', 'advanced']).optional(), existingTools: z.array(text()).optional(), budget: z.number().positive().optional() })
};

export const actionPayloadSchema = (metadata: AgentMetadata, action: string): z.ZodObject | undefined => {
  const capability = metadata.capabilities?.find(cap => cap.action === action);
  if (!capability) return undefined;
  const special = payloads[`${metadata.id}:${action}`];
  if (special) return special.passthrough();
  const shape: Record<string, z.ZodType> = {};
  for (const param of capability.parameters) {
    let schema: z.ZodType;
    switch (param.type) {
      case 'string': schema = text(); break;
      case 'number': schema = z.number().finite(); break;
      case 'boolean': schema = z.boolean(); break;
      case 'array': schema = z.array(z.unknown()).max(100); break;
      case 'object': schema = z.record(z.string(), z.unknown()); break;
    }
    schema = schema.describe(param.description);
    shape[param.name] = param.required ? schema : schema.optional();
  }
  return z.object(shape).passthrough();
};

export const actionJsonSchema = (metadata: AgentMetadata, capability: AgentCapability) => {
  const schema = actionPayloadSchema(metadata, capability.action);
  if (!schema) throw new Error(`Missing action contract: ${metadata.id}.${capability.action}`);
  return z.toJSONSchema(schema);
};
