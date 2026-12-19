import type { Express } from 'express';
import { authenticate } from '../middleware/authMiddleware';
import routes from './index';

/** Shared production/test mounting seam; importing it does not start a server. */
export const mountApi = (app: Express): void => {
  app.use(authenticate);
  app.use('/api', routes);
};
