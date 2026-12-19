import { AsyncLocalStorage } from 'async_hooks';

export interface ExecutionIdentity { userId: string; userEmail: string }

// Identity comes from session verification, never from tool or request arguments.
export const executionContext = new AsyncLocalStorage<ExecutionIdentity>();
