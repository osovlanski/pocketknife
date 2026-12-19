import { emitUserEvent } from '../utils/userEvents';
import { Request, Response } from 'express';
import { emailWorkflowService } from '../services/email/emailWorkflowService';
import gmailService from '../services/email/gmailService';
import claudeService from '../services/core/claudeService';
import driveService from '../services/email/driveService';
import emailProcessor from '../utils/emailProcessor';
import emailSchedulerService from '../services/email/emailSchedulerService';
import processControlService from '../services/core/processControlService';
import emailPatternService from '../services/email/emailPatternService';
import { getPrisma } from '../services/core/databaseService';
// Import notification services only for test endpoint
import emailNotificationService from '../services/email/emailNotificationService';
import discordNotificationService from '../services/notifications/discordNotificationService';
import telegramNotificationService from '../services/notifications/telegramNotificationService';
import logger from '../utils/logger';

export const classifyEmail = async (req: Request, res: Response) => {
    const { email } = req.body;

    try {
        const classification = await claudeService.classifyEmail(email);
        res.status(200).json(classification);
    } catch (error) {
        res.status(500).json({ 
            message: 'Error classifying email', 
            error: (error as Error).message 
        });
    }
};

export const processEmail = async (req: Request, res: Response) => {
  try {
    const outcome = await emailWorkflowService.processEmail(req.body.email);
    res.status(200).json({ ...outcome, message: outcome.processed ? 'Email processed successfully' : 'Email requires review' });
  } catch (error) {
    res.status(500).json({ message: 'Error processing email', error: (error as Error).message });
  }
};

export const getUnprocessedEmails = async (req: Request, res: Response) => {
    try {
        const emails = await gmailService.getUnprocessedEmails();
        res.status(200).json(emails);
    } catch (error) {
        res.status(500).json({ 
            message: 'Error fetching emails', 
            error: (error as Error).message 
        });
    }
};

export const processAllEmails = async (req: Request, res: Response) => {
  try {
    const results = await emailWorkflowService.processUnread(req.body?.maxEmails);
    res.status(200).json({ message: results.errors ? 'Email processing completed with errors' : 'Email processing complete', stopped: results.stopped, results });
  } catch (error) {
    res.status(500).json({ message: 'Error processing emails', error: (error as Error).message });
  }
};

export const testNotification = async (req: Request, res: Response) => {
    try {
        const testEmail = {
            id: 'test-123',
            subject: 'Test Notification',
            from: 'test@example.com',
            date: new Date().toISOString(),
            snippet: 'This is a test notification',
            body: 'Test notification body'
        };

        const testClassification = {
            category: 'JOB_OFFER',
            confidence: 0.95,
            key_details: 'Test job offer details',
            reasoning: 'This is a test'
        };

        const notificationMethod = process.env.NOTIFICATION_METHOD || 'email';

        switch (notificationMethod) {
            case 'email':
                await emailNotificationService.sendJobOfferAlert(testEmail, testClassification);
                break;
            case 'discord':
                await discordNotificationService.sendJobOfferAlert(testEmail, testClassification);
                break;
            case 'telegram':
                await telegramNotificationService.sendJobOfferAlert(testEmail, testClassification);
                break;
            case 'all':
                await Promise.all([
                    emailNotificationService.sendJobOfferAlert(testEmail, testClassification),
                    discordNotificationService.sendJobOfferAlert(testEmail, testClassification),
                    telegramNotificationService.sendJobOfferAlert(testEmail, testClassification)
                ]);
                break;
        }

        res.status(200).json({ 
            message: 'Test notification sent successfully',
            method: notificationMethod 
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error sending test notification', 
            error: (error as Error).message 
        });
    }
};

export const getInvoices = async (req: Request, res: Response) => {
    try {
        const result = await driveService.listInvoices();
        
        // Check if authentication is required
        if (result.authRequired) {
            res.status(200).json({ 
                invoices: [],
                authRequired: true,
                message: result.message,
                driveFolder: process.env.DRIVE_FOLDER_ID
            });
            return;
        }

        res.status(200).json({ 
            invoices: result.invoices,
            authRequired: false,
            driveFolder: process.env.DRIVE_FOLDER_ID
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error fetching invoices', 
            error: (error as Error).message 
        });
    }
};

export const getGoogleAuthStatus = async (req: Request, res: Response) => {
    try {
        const isAuthenticated = driveService.isAuthenticated();
        const authUrl = !isAuthenticated ? driveService.getAuthUrl() : null;
        
        res.status(200).json({ 
            authenticated: isAuthenticated,
            authUrl: authUrl,
            message: isAuthenticated 
                ? 'Google services connected' 
                : 'Google services not connected. Run "npm run auth:gmail" in the backend folder, or use the auth URL below.'
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error checking Google auth status', 
            error: (error as Error).message 
        });
    }
};

// ============ Scheduler Endpoints ============

export const getSchedulerStatus = async (req: Request, res: Response) => {
    try {
        const status = emailSchedulerService.getStatus();
        const presets = (emailSchedulerService.constructor as any).getCronPresets();
        res.status(200).json({ status, presets });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error getting scheduler status', 
            error: (error as Error).message 
        });
    }
};

export const startScheduler = async (req: Request, res: Response) => {
    try {
        const { cronExpression } = req.body;
        const status = emailSchedulerService.start(cronExpression);
        res.status(200).json({ 
            message: 'Scheduler started successfully',
            status 
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error starting scheduler', 
            error: (error as Error).message 
        });
    }
};

export const stopScheduler = async (req: Request, res: Response) => {
    try {
        const status = emailSchedulerService.stop();
        res.status(200).json({ 
            message: 'Scheduler stopped successfully',
            status 
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error stopping scheduler', 
            error: (error as Error).message 
        });
    }
};

export const updateSchedule = async (req: Request, res: Response) => {
    try {
        const { cronExpression } = req.body;
        if (!cronExpression) {
            return res.status(400).json({ message: 'cronExpression is required' });
        }
        const status = emailSchedulerService.updateSchedule(cronExpression);
        res.status(200).json({ 
            message: 'Schedule updated successfully',
            status 
        });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error updating schedule', 
            error: (error as Error).message 
        });
    }
};

// ============ Email Pattern Learning Endpoints ============

export const getLearnedPatterns = async (req: Request, res: Response) => {
    try {
        const patterns = await emailPatternService.getLearnedPatterns();
        res.status(200).json({ patterns });
    } catch (error) {
        res.status(500).json({ 
            message: 'Error getting learned patterns', 
            error: (error as Error).message 
        });
    }
};

export const approvePattern = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const success = await emailPatternService.approvePattern(id);
        if (success) {
            res.status(200).json({ message: 'Pattern approved successfully' });
        } else {
            res.status(404).json({ message: 'Pattern not found' });
        }
    } catch (error) {
        res.status(500).json({ 
            message: 'Error approving pattern', 
            error: (error as Error).message 
        });
    }
};

export const deletePattern = async (req: Request, res: Response) => {
    try {
        const id = req.params.id as string;
        const success = await emailPatternService.deletePattern(id);
        if (success) {
            res.status(200).json({ message: 'Pattern deleted successfully' });
        } else {
            res.status(404).json({ message: 'Pattern not found' });
        }
    } catch (error) {
        res.status(500).json({ 
            message: 'Error deleting pattern', 
            error: (error as Error).message 
        });
    }
};

export const createCustomPattern = async (req: Request, res: Response) => {
    try {
        const { senderDomainOrEmail, category, customTag } = req.body;
        if (!senderDomainOrEmail || !category) {
            return res.status(400).json({ message: 'senderDomainOrEmail and category are required' });
        }
        const success = await emailPatternService.createCustomPattern(senderDomainOrEmail, category, customTag);
        if (success) {
            res.status(201).json({ message: 'Custom pattern created successfully' });
        } else {
            res.status(500).json({ message: 'Failed to create custom pattern' });
        }
    } catch (error) {
        res.status(500).json({ 
            message: 'Error creating custom pattern', 
            error: (error as Error).message 
        });
    }
};
