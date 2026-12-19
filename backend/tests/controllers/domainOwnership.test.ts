import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
const { execute } = vi.hoisted(() => ({ execute: vi.fn().mockResolvedValue({ success: true, data: {} }) }));
vi.mock('../../src/agents/ToDoAgent', () => ({ todoAgent: { execute } }));
vi.mock('../../src/agents/ShoppingAgent', () => ({ shoppingAgent: { execute } }));
import { createTask } from '../../src/controllers/todoController';
import { getSavedProducts } from '../../src/controllers/shoppingController';
import { getUserIdFromRequest } from '../../src/utils/controllerHelpers';

describe('dedicated domain principal boundary', () => {
  const response = () => {
    const res = { json: vi.fn(), status: vi.fn() };
    res.status.mockReturnValue(res); return res as unknown as Response;
  };
  it('ignores forged task body identity', async () => {
    execute.mockClear();
    const req = { isAuthenticated: true, userId: 'alice', userEmail: 'alice@example.test', body: { userId: 'bob', title: 'Private task' } } as unknown as Request;
    await createTask(req, response());
    expect(execute).toHaveBeenCalledWith({ action: 'create-task', userId: 'alice', taskData: { title: 'Private task' } });
  });
  it('ignores forged product-history query identity', async () => {
    execute.mockClear();
    const req = { isAuthenticated: true, userId: 'alice', userEmail: 'alice@example.test', query: { userId: 'bob' } } as unknown as Request;
    await getSavedProducts(req, response());
    expect(execute).toHaveBeenCalledWith(expect.objectContaining({ action: 'get-saved-products', userId: 'alice' }));
  });
  it('rejects an email header without middleware authentication', async () => {
    expect(await getUserIdFromRequest({ headers: { 'x-user-email': 'alice@example.test' } } as unknown as Request)).toBeUndefined();
  });
});
