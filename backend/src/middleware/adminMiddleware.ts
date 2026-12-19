/**
 * Admin Middleware
 * 
 * Provides authentication and authorization middleware for admin routes.
 * Uses the verified application principal and reloads current account privileges.
 */

import { Request, Response, NextFunction } from 'express';
import { getPrisma } from '../services/core/databaseService';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string | null;
        role: string;
        status: string;
      };
    }
  }
}

/** Use only the principal established by the application authentication middleware. */
export const authenticate = async (req: Request, res: Response, next: NextFunction) => {
  const principal = req as Request & { userId?: string; isAuthenticated?: boolean };
  if (!principal.isAuthenticated || !principal.userId) return res.status(401).json({ error: 'Authentication required' });
  const prisma = getPrisma();
  if (!prisma) return res.status(503).json({ error: 'Database not available' });
  try {
    const user = await prisma.user.findUnique({ where: { id: principal.userId } });
    if (!user || user.status !== 'ACTIVE') return res.status(403).json({ error: 'Account inactive' });
    req.user = { id: user.id, email: user.email, name: user.name, role: user.role, status: user.status };
    next();
  } catch { res.status(500).json({ error: 'Authentication failed' }); }
};

/**
 * Require admin role (ADMIN or SUPER_ADMIN)
 * Must be used after authenticate middleware
 */
export const requireAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (req.user.role !== 'ADMIN' && req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ 
      error: 'Admin access required',
      message: 'This action requires admin privileges'
    });
  }

  next();
};

/**
 * Require super admin role
 * Must be used after authenticate middleware
 */
export const requireSuperAdmin = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  if (req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ 
      error: 'Super admin access required',
      message: 'This action requires super admin privileges'
    });
  }

  next();
};

/**
 * Optional authentication - doesn't fail if no user
 * Useful for routes that work differently for authenticated users
 */
export const optionalAuth = async (req: Request, res: Response, next: NextFunction) => {
  const principal = req as Request & { userId?: string; isAuthenticated?: boolean };
  if (!principal.isAuthenticated || !principal.userId) return next();
  return authenticate(req, res, next);
};

/**
 * Log admin action to audit log
 */
export const logAdminAction = async (
  adminId: string,
  action: string,
  targetType: string,
  targetId?: string,
  targetEmail?: string,
  previousValue?: unknown,
  newValue?: unknown,
  reason?: string,
  req?: Request
) => {
  try {
    const prisma = getPrisma();
    if (!prisma) return;

    await prisma.adminAuditLog.create({
      data: {
        adminId,
        action,
        targetType,
        targetId,
        targetEmail,
        previousValue: previousValue as any,
        newValue: newValue as any,
        reason,
        ipAddress: req?.ip || req?.headers['x-forwarded-for'] as string,
        userAgent: req?.headers['user-agent']
      }
    });
  } catch (error) {
    console.error('Failed to log admin action:', error);
  }
};

