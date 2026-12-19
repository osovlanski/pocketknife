import { Request, Response } from 'express';
import googleAuthService from '../services/email/googleAuthService';
import { getPrisma } from '../services/core/databaseService';
import { sessionService } from '../services/core/sessionService';
import { AuthenticatedRequest } from '../middleware/authMiddleware';

/**
 * Get Google auth status
 */
export const getGoogleAuthStatus = async (req: Request, res: Response) => {
  try {
    const principal = req as AuthenticatedRequest;
    const connectedEmail = await googleAuthService.getConnectedEmail();
    const isAuthenticated = principal.isAuthenticated && connectedEmail === principal.userEmail && googleAuthService.isAuthenticated();
    let userInfo: { email?: string; name?: string } | null = null;
    let authUrl = null;
    
    if (isAuthenticated) {
      // Try to get user info (will refresh token if needed)
      userInfo = await googleAuthService.getUserInfo();
      
      // If userInfo is null (API call failed), try to get email from tokens
      if (!userInfo) {
        const email = await googleAuthService.getEmailFromTokens();
        if (email) {
          userInfo = { email };
        }
      }
    } else {
      // Provide auth URL for unauthenticated users
      try {
        authUrl = googleAuthService.getAuthUrl();
      } catch {
        // OAuth not configured
      }
    }
    
    res.json({
      authenticated: isAuthenticated,
      user: userInfo,
      email: userInfo?.email,
      authUrl,
      message: isAuthenticated 
        ? (userInfo?.email ? `Connected as ${userInfo.email}` : 'Google account connected')
        : 'Google account not connected'
    });
  } catch (error: any) {
    console.error('Error getting Google auth status:', error);
    res.status(500).json({
      authenticated: false,
      error: error.message
    });
  }
};

/**
 * Initiate Google OAuth flow - redirects to Google
 */
export const initiateGoogleAuth = async (req: Request, res: Response) => {
  try {
    // Check if Google credentials are configured
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
      return res.redirect(`${frontendUrl}?auth=error&message=${encodeURIComponent('Google OAuth not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in backend/.env file. See GOOGLE_SETUP.md for instructions.')}`);
    }
    
    const state = sessionService.createOAuthState(res);
    const authUrl = googleAuthService.getAuthUrl(state);
    
    // Check if request wants JSON (API call) or redirect (browser)
    if (req.query.redirect === 'false') {
      res.json({ authUrl });
    } else {
      res.redirect(authUrl);
    }
  } catch (error: any) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.redirect(`${frontendUrl}?auth=error&message=${encodeURIComponent(error.message)}`);
  }
};

/**
 * Handle Google OAuth callback
 */
export const handleGoogleCallback = async (req: Request, res: Response) => {
  const { code, error } = req.query;
  if (!sessionService.consumeOAuthState(req, res)) {
    return res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}?auth=error&message=Invalid%20OAuth%20state`);
  }
  
  if (error) {
    // User denied access or other error
    return res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}?auth=error&message=${encodeURIComponent(error as string)}`);
  }
  
  if (!code || typeof code !== 'string') {
    return res.redirect(`${process.env.FRONTEND_URL || 'http://localhost:5173'}?auth=error&message=No authorization code received`);
  }
  
  try {
    const result = await googleAuthService.handleCallback(code);
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    
    if (result.success && result.email) {
      const prisma = getPrisma();
      if (!prisma) throw new Error('Database is required to sign in');
      const email = result.email.toLowerCase().trim();
      const isConfiguredAdmin = !!process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.toLowerCase().trim();
      const user = await prisma.user.upsert({
        where: { email },
        create: { email, role: isConfiguredAdmin ? 'SUPER_ADMIN' : 'USER', status: isConfiguredAdmin ? 'ACTIVE' : 'PENDING', isVerified: true },
        update: { lastLoginAt: new Date(), loginCount: { increment: 1 } }
      });
      if (user.status !== 'ACTIVE') throw new Error('Account is not active');
      sessionService.setSession(res, user.id);
      // Redirect to frontend with success and email
      const params = new URLSearchParams({ auth: 'success' });
      if (result.email) {
        params.append('email', result.email);
      }
      res.redirect(`${frontendUrl}?${params.toString()}`);
    } else {
      res.redirect(`${frontendUrl}?auth=error&message=${encodeURIComponent(result.error || 'Unknown error')}`);
    }
  } catch (error: any) {
    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
    res.redirect(`${frontendUrl}?auth=error&message=${encodeURIComponent(error.message)}`);
  }
};

/**
 * Disconnect Google account
 */
export const disconnectGoogle = async (req: Request, res: Response) => {
  try {
    const result = await googleAuthService.disconnect();
    
    if (result.success) {
      res.json({
        success: true,
        message: 'Google account disconnected successfully'
      });
    } else {
      res.status(500).json({
        success: false,
        error: result.error
      });
    }
  } catch (error: any) {
    res.status(500).json({
      success: false,
      error: error.message
    });
  }
};

/**
 * Force re-authentication (useful when scopes have changed)
 * This deletes existing tokens and returns a new auth URL
 */
export const forceReauth = async (req: Request, res: Response) => {
  const state = sessionService.createOAuthState(res);
  res.json({ success: true, authUrl: googleAuthService.getAuthUrl(state), needsReauth: true });
};

export const logout = (_req: Request, res: Response) => {
  sessionService.clearSession(res);
  res.json({ success: true });
};
