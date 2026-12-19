/**
 * Admin Middleware Tests
 * 
 * Tests for authentication and authorization middleware.
 */

import { describe, it, expect, vi, beforeEach, afterEach, Mock } from 'vitest';
import { Request, Response, NextFunction } from 'express';

// Mock dependencies before importing middleware
vi.mock('../../src/services/core/databaseService', () => ({
  getPrisma: vi.fn()
}));

describe('Admin Middleware', () => {
  let mockReq: Partial<Request>;
  let mockRes: Partial<Response>;
  let mockNext: NextFunction;
  let mockPrisma: any;
  let mockJson: Mock;
  let mockStatus: Mock;

  beforeEach(async () => {
    vi.resetModules();
    
    mockJson = vi.fn();
    mockStatus = vi.fn().mockReturnThis();
    
    mockReq = {
      headers: {},
      query: {},
      body: {},
      ip: '127.0.0.1'
    };
    
    mockRes = {
      json: mockJson,
      status: mockStatus
    };
    
    mockNext = vi.fn();

    // Setup mock prisma
    mockPrisma = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn()
      },
      adminAuditLog: {
        create: vi.fn()
      }
    };

    const { getPrisma } = await import('../../src/services/core/databaseService');
    (getPrisma as Mock).mockReturnValue(mockPrisma);

    // Suppress console.log during tests
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ===========================================================================
  // authenticate middleware
  // ===========================================================================

  describe('authenticate', () => {
    it('rejects email headers without a verified principal', async () => {
      mockReq.headers = { 'x-user-email': 'admin@example.test' };
      const { authenticate } = await import('../../src/middleware/adminMiddleware');
      await authenticate(mockReq as Request, mockRes as Response, mockNext);
      expect(mockStatus).toHaveBeenCalledWith(401);
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
    });
    it('loads only the verified principal and never promotes a role', async () => {
      Object.assign(mockReq, { userId: 'verified', isAuthenticated: true });
      mockReq.headers = { 'x-user-email': 'admin@example.test' };
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'verified', email: 'user@example.test', name: null, role: 'USER', status: 'ACTIVE' });
      const { authenticate } = await import('../../src/middleware/adminMiddleware');
      await authenticate(mockReq as Request, mockRes as Response, mockNext);
      expect(mockPrisma.user.findUnique).toHaveBeenCalledWith({ where: { id: 'verified' } });
      expect(mockReq.user?.role).toBe('USER');
      expect(mockPrisma.user.update).not.toHaveBeenCalled();
      expect(mockNext).toHaveBeenCalled();
    });
    it('rejects a suspended principal', async () => {
      Object.assign(mockReq, { userId: 'verified', isAuthenticated: true });
      mockPrisma.user.findUnique.mockResolvedValue({ status: 'SUSPENDED' });
      const { authenticate } = await import('../../src/middleware/adminMiddleware');
      await authenticate(mockReq as Request, mockRes as Response, mockNext);
      expect(mockStatus).toHaveBeenCalledWith(403);
    });
  });

  describe('requireAdmin', () => {
    it('should return 401 when user is not authenticated', async () => {
      const { requireAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockStatus).toHaveBeenCalledWith(401);
      expect(mockJson).toHaveBeenCalledWith({ error: 'Authentication required' });
    });

    it('should return 403 when user is not an admin', async () => {
      mockReq.user = {
        id: 'user-1',
        email: 'user@example.com',
        name: 'User',
        role: 'USER',
        status: 'ACTIVE'
      };
      
      const { requireAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockStatus).toHaveBeenCalledWith(403);
      expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({
        error: 'Admin access required'
      }));
    });

    it('should allow ADMIN role', async () => {
      mockReq.user = {
        id: 'admin-1',
        email: 'admin@example.com',
        name: 'Admin',
        role: 'ADMIN',
        status: 'ACTIVE'
      };
      
      const { requireAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });

    it('should allow SUPER_ADMIN role', async () => {
      mockReq.user = {
        id: 'superadmin-1',
        email: 'superadmin@example.com',
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE'
      };
      
      const { requireAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // requireSuperAdmin middleware
  // ===========================================================================

  describe('requireSuperAdmin', () => {
    it('should return 401 when user is not authenticated', async () => {
      const { requireSuperAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireSuperAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockStatus).toHaveBeenCalledWith(401);
      expect(mockJson).toHaveBeenCalledWith({ error: 'Authentication required' });
    });

    it('should return 403 when user is regular ADMIN', async () => {
      mockReq.user = {
        id: 'admin-1',
        email: 'admin@example.com',
        name: 'Admin',
        role: 'ADMIN',
        status: 'ACTIVE'
      };
      
      const { requireSuperAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireSuperAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockStatus).toHaveBeenCalledWith(403);
      expect(mockJson).toHaveBeenCalledWith(expect.objectContaining({
        error: 'Super admin access required'
      }));
    });

    it('should return 403 when user is regular USER', async () => {
      mockReq.user = {
        id: 'user-1',
        email: 'user@example.com',
        name: 'User',
        role: 'USER',
        status: 'ACTIVE'
      };
      
      const { requireSuperAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireSuperAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockStatus).toHaveBeenCalledWith(403);
    });

    it('should allow SUPER_ADMIN role', async () => {
      mockReq.user = {
        id: 'superadmin-1',
        email: 'superadmin@example.com',
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE'
      };
      
      const { requireSuperAdmin } = await import('../../src/middleware/adminMiddleware');
      
      await requireSuperAdmin(mockReq as Request, mockRes as Response, mockNext);

      expect(mockNext).toHaveBeenCalled();
    });
  });

  // ===========================================================================
  // optionalAuth middleware
  // ===========================================================================

  describe('optionalAuth', () => {
    it('ignores unverified email headers', async () => {
      mockReq.headers = { 'x-user-email': 'admin@example.test' };
      const { optionalAuth } = await import('../../src/middleware/adminMiddleware');
      await optionalAuth(mockReq as Request, mockRes as Response, mockNext);
      expect(mockReq.user).toBeUndefined();
      expect(mockNext).toHaveBeenCalled();
      expect(mockPrisma.user.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('logAdminAction', () => {
    it('should log admin action to audit log', async () => {
      mockPrisma.adminAuditLog.create.mockResolvedValue({});
      
      const { logAdminAction } = await import('../../src/middleware/adminMiddleware');
      
      await logAdminAction(
        'admin-1',
        'UPDATE_USER',
        'USER',
        'user-123',
        'user@example.com',
        { role: 'USER' },
        { role: 'ADMIN' },
        'Promoted user',
        mockReq as Request
      );

      expect(mockPrisma.adminAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          adminId: 'admin-1',
          action: 'UPDATE_USER',
          targetType: 'USER',
          targetId: 'user-123',
          targetEmail: 'user@example.com'
        })
      });
    });

    it('should handle missing database gracefully', async () => {
      const { getPrisma } = await import('../../src/services/core/databaseService');
      (getPrisma as Mock).mockReturnValue(null);
      
      const { logAdminAction } = await import('../../src/middleware/adminMiddleware');
      
      // Should not throw
      await logAdminAction('admin-1', 'TEST', 'TEST');
    });

    it('should handle database errors gracefully', async () => {
      mockPrisma.adminAuditLog.create.mockRejectedValue(new Error('Database error'));
      
      const { logAdminAction } = await import('../../src/middleware/adminMiddleware');
      
      // Should not throw
      await logAdminAction('admin-1', 'TEST', 'TEST');
    });

    it('should include IP address and user agent from request', async () => {
      mockReq.ip = '192.168.1.1';
      mockReq.headers = { 'user-agent': 'Test Browser' };
      mockPrisma.adminAuditLog.create.mockResolvedValue({});
      
      const { logAdminAction } = await import('../../src/middleware/adminMiddleware');
      
      await logAdminAction(
        'admin-1',
        'TEST',
        'TEST',
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        mockReq as Request
      );

      expect(mockPrisma.adminAuditLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          ipAddress: '192.168.1.1',
          userAgent: 'Test Browser'
        })
      });
    });
  });
});
