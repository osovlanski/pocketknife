import { describe, expect, it, vi } from 'vitest';
const { createTask, addItem, searchTravel } = vi.hoisted(() => ({ createTask: vi.fn(), addItem: vi.fn(), searchTravel: vi.fn() }));
vi.mock('../../src/services/core/databaseService', () => ({
  getPrisma: () => ({ task: { create: createTask } }),
  databaseService: { isConfigured: () => true, logActivity: vi.fn() }
}));
vi.mock('../../src/services/cooking', () => ({ cookingService: { addItem } }));
vi.mock('../../src/services/travel/travelSearchService', () => ({ default: { searchTravel } }));
import { ToDoAgent } from '../../src/agents/ToDoAgent';
import { CookingAgent } from '../../src/agents/CookingAgent';
import { TravelAgent } from '../../src/agents/TravelAgent';

describe('contract payloads reach real domain handlers', () => {
  it('creates a task using nested taskData and the trusted owner', async () => {
    createTask.mockResolvedValue({ id: 'task', title: 'Call dentist', userId: 'alice' });
    expect(await new ToDoAgent().execute({ action: 'create-task', userId: 'alice', taskData: { title: 'Call dentist' } })).toMatchObject({ success: true });
    expect(createTask).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ userId: 'alice', title: 'Call dentist' }) }));
  });
  it('forwards nested itemData without dropping inventory fields', async () => {
    addItem.mockResolvedValue({ id: 'item' });
    expect(await new CookingAgent().execute({ action: 'add-item', userId: 'alice', itemData: { name: 'Milk', quantity: 2 } })).toMatchObject({ success: true });
    expect(addItem).toHaveBeenCalledWith('alice', { name: 'Milk', quantity: 2 });
  });
  it('forwards a complete trip request including schema defaults', async () => {
    searchTravel.mockResolvedValue({ flights: [], hotels: [] });
    expect(await new TravelAgent().execute({ action: 'search', userId: 'alice', searchRequest: { origin: 'TLV', destinations: ['JFK'], departureDate: '2030-06-01' } })).toMatchObject({ success: true });
    expect(searchTravel).toHaveBeenCalledWith(expect.objectContaining({ passengers: { adults: 1 }, travelClass: 'ECONOMY', destinations: ['JFK'] }), expect.anything());
  });
});
