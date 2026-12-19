import { Request } from 'express';
import type { AuthenticatedRequest } from '../middleware/authMiddleware';

/** Only middleware-verified identity is authoritative; headers/body/query are never credentials. */
export const getRequestUser = (req: Request): { id: string; email: string } | null => {
  const principal = req as Partial<AuthenticatedRequest>;
  return principal.isAuthenticated === true && principal.userId && principal.userEmail
    ? { id: principal.userId, email: principal.userEmail } : null;
};

export const getUserIdFromRequest = async (req: Request): Promise<string | undefined> => getRequestUser(req)?.id;
export const getEffectiveUserId = async (req: Request): Promise<string | null> => getRequestUser(req)?.id || null;
