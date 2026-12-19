/**
 * Authentication Middleware
 *
 * Provides authentication protection for API routes.
 * Uses Google OAuth session validation.
 */

import { Request, Response, NextFunction } from 'express';
import { getPrisma } from '../services/core/databaseService';
import googleAuthService from '../services/email/googleAuthService';
import { executionContext } from '../services/core/executionContext';
import { sessionService, SESSION_COOKIE } from '../services/core/sessionService';
import logger from '../utils/logger';
import { UnauthorizedError, ForbiddenError } from './errorHandler';

// =============================================================================
// TYPES
// =============================================================================

export interface AuthenticatedRequest extends Request {
  userId: string;
  userEmail: string;
  userRole: 'USER' | 'ADMIN' | 'SUPER_ADMIN';
  isAuthenticated: boolean;
}

// =============================================================================
// PUBLIC ROUTES (no auth required)
// =============================================================================

const PUBLIC_ROUTES = new Set([
  '/health', '/health/integrations', '/health/capabilities', '/ready',
  '/api/auth/google', '/api/auth/google/callback', '/api/auth/status',
  '/api/auth/social/status', '/api/config/public'
]);
const isPublicRoute = (path: string, method: string): boolean => method === 'GET' && PUBLIC_ROUTES.has(path);

// =============================================================================
// AUTHENTICATION MIDDLEWARE
// =============================================================================

/**
 * Main authentication middleware
 * Validates user session and attaches user info to request
 */
export const authenticate = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    // Skip auth for public routes
    if (isPublicRoute(req.path, req.method)) {
      return next();
    }

    // Check for session/token in multiple places
    const sessionToken = extractSessionToken(req);

    if (!sessionToken) throw new UnauthorizedError('Authentication required');

    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !req.headers.authorization) {
      const origin = req.headers.origin;
      const allowed = process.env.FRONTEND_URL;
      if (!origin || (allowed ? origin !== allowed : process.env.NODE_ENV === 'production' ||
          !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))) {
        throw new ForbiddenError('Untrusted request origin');
      }
    }

    // Validate the signed, expiring session and reload the current user role.
    const user = await validateSession(sessionToken);

    if (!user) {
      throw new UnauthorizedError('Invalid or expired session');
    }

    // Check if user is active
    if (user.status !== 'ACTIVE') {
      throw new ForbiddenError('Account is not active');
    }

    // Attach user info to request
    (req as AuthenticatedRequest).userId = user.id;
    (req as AuthenticatedRequest).userEmail = user.email;
    (req as AuthenticatedRequest).userRole = user.role as 'USER' | 'ADMIN' | 'SUPER_ADMIN';
    (req as AuthenticatedRequest).isAuthenticated = true;

    await executionContext.run({ userId: user.id, userEmail: user.email }, async () => {
      await googleAuthService.initialize();
      next();
    });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      next(error);
    } else {
      logger.error('Authentication error', {
        error: error instanceof Error ? error.message : String(error),
        path: req.path
      });
      next(new UnauthorizedError('Authentication failed'));
    }
  }
};

/**
 * Optional authentication - doesn't fail if not authenticated
 * Useful for routes that work with or without auth
 */
export const optionalAuth = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sessionToken = extractSessionToken(req);

    if (sessionToken) {
      const user = await validateSession(sessionToken);
      if (user && user.status === 'ACTIVE') {
        (req as AuthenticatedRequest).userId = user.id;
        (req as AuthenticatedRequest).userEmail = user.email;
        (req as AuthenticatedRequest).userRole = user.role as 'USER' | 'ADMIN' | 'SUPER_ADMIN';
        (req as AuthenticatedRequest).isAuthenticated = true;
      }
    }
  } catch (error) {
    // Silently ignore auth errors for optional auth
    logger.debug('Optional auth failed', {
      error: error instanceof Error ? error.message : String(error)
    });
  }

  // Mark as not authenticated if we didn't set user
  if (!(req as AuthenticatedRequest).userId) {
    (req as AuthenticatedRequest).isAuthenticated = false;
  }

  const principal = req as AuthenticatedRequest;
  if (principal.isAuthenticated) {
    await executionContext.run({ userId: principal.userId, userEmail: principal.userEmail }, async () => {
      await googleAuthService.initialize();
      next();
    });
  } else next();
};

/**
 * Require specific role
 */
export const requireRole = (...roles: Array<'USER' | 'ADMIN' | 'SUPER_ADMIN'>) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authReq = req as AuthenticatedRequest;

    if (!authReq.isAuthenticated) {
      return next(new UnauthorizedError('Authentication required'));
    }

    if (!roles.includes(authReq.userRole)) {
      return next(new ForbiddenError(`This action requires one of these roles: ${roles.join(', ')}`));
    }

    next();
  };
};

/**
 * Require admin role (ADMIN or SUPER_ADMIN)
 */
export const requireAdmin = requireRole('ADMIN', 'SUPER_ADMIN');

/**
 * Require super admin role
 */
export const requireSuperAdmin = requireRole('SUPER_ADMIN');

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Extract session token from request
 */
const extractSessionToken = (req: Request): string | null => {
  // Check Authorization header
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }

  // Check cookie
  const sessionCookie = req.cookies?.[SESSION_COOKIE];
  if (sessionCookie) {
    return sessionCookie;
  }

  return null;
};

/**
 * User type for session validation
 */
interface SessionUser {
  id: string;
  email: string;
  role: string;
  status: string;
}

/**
 * Validate session token and return user
 */
const validateSession = async (token: string): Promise<SessionUser | null> => {
  const prisma = getPrisma();
  if (!prisma) return null;

  try {
    const userId = sessionService.verifyToken(token);
    if (!userId) return null;
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        status: true
      }
    });

    return user;
  } catch (error) {
    logger.error('Session validation error', {
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
};

export default authenticate;
