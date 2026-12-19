import crypto from 'crypto';
import { CookieOptions, Request, Response } from 'express';

const developmentSecret = crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const STATE_TTL_MS = 10 * 60 * 1000;
export const SESSION_COOKIE = 'pocketknife_session';
const STATE_COOKIE = 'pocketknife_oauth_state';

const secret = (): string => {
  const value = process.env.SESSION_SECRET || process.env.ENCRYPTION_KEY;
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV === 'production') throw new Error('A 32+ character SESSION_SECRET or ENCRYPTION_KEY is required');
  return developmentSecret;
};

const options = (maxAge: number, oauth = false): CookieOptions => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: process.env.NODE_ENV === 'production' && !oauth ? 'none' : 'lax',
  path: '/',
  maxAge
});

const sign = (subject: string, kind: 'session' | 'oauth', ttl: number): string => {
  const payload = Buffer.from(JSON.stringify({ subject, kind, expires: Date.now() + ttl })).toString('base64url');
  return `${payload}.${crypto.createHmac('sha256', secret()).update(payload).digest('base64url')}`;
};

const verify = (token: string, kind: 'session' | 'oauth'): string | null => {
  if (token.length > 4096) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return null;
  const expected = crypto.createHmac('sha256', secret()).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.kind === kind && typeof data.subject === 'string' && data.subject.length > 0 &&
      typeof data.expires === 'number' && data.expires > Date.now() ? data.subject : null;
  } catch { return null; }
};

export const sessionService = {
  createToken: (userId: string): string => sign(userId, 'session', SESSION_TTL_MS),
  verifyToken: (token: string): string | null => verify(token, 'session'),
  setSession(res: Response, userId: string): void {
    res.cookie(SESSION_COOKIE, this.createToken(userId), options(SESSION_TTL_MS));
  },
  clearSession(res: Response): void {
    res.clearCookie(SESSION_COOKIE, options(0));
  },
  createOAuthState(res: Response): string {
    const state = sign(crypto.randomBytes(32).toString('base64url'), 'oauth', STATE_TTL_MS);
    res.cookie(STATE_COOKIE, state, options(STATE_TTL_MS, true));
    return state;
  },
  consumeOAuthState(req: Request, res: Response): boolean {
    const state = req.query.state;
    const cookie = req.cookies?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, options(0, true));
    return typeof state === 'string' && typeof cookie === 'string' && state === cookie && !!verify(state, 'oauth');
  }
};
