import { Server } from 'socket.io';
import { executionContext } from '../services/core/executionContext';

/** Personal workflow events must never be broadcast to every connected user. */
export const emitUserEvent = (io: Pick<Server, 'to'> | { emit: (event: string, data: unknown) => unknown } | null | undefined, event: string, data: unknown): void => {
  const userId = executionContext.getStore()?.userId;
  if (!io || !userId) return;
  if ('to' in io) io.to(`user:${userId}`).emit(event, data);
  // Domain agents also pass execution-local log adapters rather than a server.
  else io.emit(event, data);
};
