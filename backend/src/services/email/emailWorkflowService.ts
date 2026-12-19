import { z } from 'zod';
import processControlService from '../core/processControlService';
import gmailService from './gmailService';
import claudeService from '../core/claudeService';
import emailProcessor from '../../utils/emailProcessor';

const classificationSchema = z.object({
  category: z.enum(['INVOICE', 'JOB_OFFER', 'OFFICIAL', 'SPAM']),
  confidence: z.number().min(0).max(1)
}).passthrough();

export interface WorkflowEmail {
  id: string;
  subject?: string;
  from?: string;
  date?: string;
  snippet?: string;
  body?: string;
}

// One in-process claim shared by API, agent and cron. Durable claims are still
// required before enabling a scheduler across multiple backend instances.
let running = false;

export const emailWorkflowService = {
  async processEmail(email: WorkflowEmail) {
    if (!email || typeof email.id !== 'string' || !email.id) throw new Error('Email ID is required');
    if (processControlService.shouldStop('email')) throw new Error('Email processing stopped');
    const classification = classificationSchema.parse(await claudeService.classifyEmail(email));
    if (processControlService.shouldStop('email')) throw new Error('Email processing stopped');
    const configuredThreshold = Number(process.env.CONFIDENCE_THRESHOLD || '0.75');
    if (!Number.isFinite(configuredThreshold) || configuredThreshold < 0 || configuredThreshold > 1) {
      throw new Error('CONFIDENCE_THRESHOLD must be between 0 and 1');
    }
    if (classification.confidence < configuredThreshold) return { processed: false, classification };
    switch (classification.category) {
      case 'INVOICE': await emailProcessor.handleInvoice(email, classification); break;
      case 'JOB_OFFER': await emailProcessor.handleJobOffer(email, classification); break;
      case 'OFFICIAL': await emailProcessor.handleOfficial(email, classification); break;
      case 'SPAM': await emailProcessor.handleSpam(email); break;
    }
    await gmailService.addLabel(email.id, 'processed');
    return { processed: true, classification };
  },

  async processUnread(maxEmails = 100) {
    if (!Number.isInteger(maxEmails) || maxEmails < 1 || maxEmails > 100) throw new Error('maxEmails must be an integer between 1 and 100');
    if (running) throw new Error('Email processing is already running');
    running = true;
    processControlService.startProcess('email');
    let stopped = false;
    try {
      const emails = (await gmailService.getUnprocessedEmails()).slice(0, maxEmails);
      const result = { total: emails.length, processed: 0, invoices: 0, jobOffers: 0, official: 0, spam: 0, skipped: 0, errors: 0, stopped: false };
      for (const email of emails) {
        if (processControlService.shouldStop('email')) { stopped = true; break; }
        try {
          const outcome = await this.processEmail(email);
          if (!outcome.processed) { result.skipped++; continue; }
          result.processed++;
          switch (outcome.classification.category) {
            case 'INVOICE': result.invoices++; break;
            case 'JOB_OFFER': result.jobOffers++; break;
            case 'OFFICIAL': result.official++; break;
            case 'SPAM': result.spam++; break;
          }
        } catch {
          if (processControlService.shouldStop('email')) { stopped = true; break; }
          result.errors++;
        }
      }
      return { ...result, stopped };
    } finally { processControlService.completeProcess('email', stopped); running = false; }
  }
};
