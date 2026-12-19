import gmailService from '../services/email/gmailService';
import driveService from '../services/email/driveService';
import emailNotificationService from '../services/email/emailNotificationService';
import discordNotificationService from '../services/notifications/discordNotificationService';
import telegramNotificationService from '../services/notifications/telegramNotificationService';
import { cookingService } from '../services/cooking';
import claudeService from '../services/core/claudeService';
import { configService } from '../services/core/configService';
import { executionContext } from '../services/core/executionContext';
import { getPrisma } from '../services/core/databaseService';

class EmailProcessor {
  private async getNotificationMethod(): Promise<string> {
    const userId = executionContext.getStore()?.userId;
    const prisma = getPrisma();
    const preferences = userId && prisma ? await prisma.userPreferences.findUnique({ where: { userId } }) : null;
    return preferences?.notificationMethod || process.env.NOTIFICATION_METHOD || 'email';
  }
  async initialize(oauth2Client: any) {
    await gmailService.initialize();
    await driveService.initialize();
    await emailNotificationService.initialize(oauth2Client);
    console.log('✅ Email processor initialized');
  }

  async handleJobOffer(email: any, classification: any) {
    console.log('💼 Processing job offer notification');

    // Send via user preference or configured method
    const notificationMethod = await this.getNotificationMethod();
    console.log(`📤 Using notification method: ${notificationMethod}`);

    try {
      switch (notificationMethod) {
        case 'email':
          await emailNotificationService.sendJobOfferAlert(email, classification);
          break;
        case 'discord':
          await discordNotificationService.sendJobOfferAlert(email, classification);
          break;
        case 'telegram':
          await telegramNotificationService.sendJobOfferAlert(email, classification);
          break;
        case 'all':
          // Send to all configured services
          await Promise.allSettled([
            emailNotificationService.sendJobOfferAlert(email, classification),
            discordNotificationService.sendJobOfferAlert(email, classification),
            telegramNotificationService.sendJobOfferAlert(email, classification),
          ]);
          break;
        default:
          await emailNotificationService.sendJobOfferAlert(email, classification);
      }

      await gmailService.addLabel(email.id, 'Job-Offer');
      console.log('✅ Job offer processed');
    } catch (error) {
      console.error('❌ Error handling job offer:', error);
      throw error;
    }
  }

  async handleInvoice(email: any, classification: any) {
    console.log(`📄 Saving invoice: ${classification.suggested_filename}`);

    const content = `Invoice Email
Subject: ${email.subject}
From: ${email.from}
Date: ${email.date}

${email.body}`;

    const driveFile = await driveService.uploadInvoice(
      classification.suggested_filename,
      content,
      'text/plain'
    );

    // Send notification using user preference or configured method
    const notificationMethod = await this.getNotificationMethod();
    console.log(`📤 Using notification method: ${notificationMethod}`);

    switch (notificationMethod) {
      case 'email':
        await emailNotificationService.sendInvoiceAlert(
          email,
          classification.suggested_filename,
          driveFile.webViewLink || ''
        );
        break;
      case 'discord':
        await discordNotificationService.sendInvoiceAlert(
          email,
          classification.suggested_filename,
          driveFile.webViewLink || ''
        );
        break;
      case 'telegram':
        await telegramNotificationService.sendInvoiceAlert(
          email,
          classification.suggested_filename,
          driveFile.webViewLink || ''
        );
        break;
    }

    await gmailService.addLabel(email.id, 'Invoice-Saved');

    // Try to extract grocery items from grocery store invoices
    await this.tryExtractGroceryItems(email, classification);
  }

  /**
   * Attempt to extract grocery items from invoice emails
   * Only processes invoices from grocery stores/supermarkets
   */
  private async tryExtractGroceryItems(email: any, classification: any) {
    const autoDetect = configService.get('cooking.invoice.autoDetect', true);
    if (!autoDetect) {
      return;
    }

    try {
      // Use AI to determine if this is a grocery invoice and extract items
      const prompt = `Analyze this email to determine if it's from a grocery store/supermarket and extract any items.

Email Subject: ${email.subject}
From: ${email.from}
Content: ${(email.body || email.snippet || '').substring(0, 3000)}

If this is NOT a grocery store receipt/invoice (e.g., it's from a utility company, online service, etc.), return:
{"isGroceryInvoice": false}

If this IS a grocery store receipt/invoice, extract items and return:
{
  "isGroceryInvoice": true,
  "merchant": "store name",
  "items": [
    {"name": "item name", "quantity": 1, "unit": "pcs", "price": 0.00}
  ]
}

Common grocery stores: Walmart, Target, Kroger, Safeway, Whole Foods, Trader Joe's, Costco, Aldi, Publix, Ralphs, Shufersal, Rami Levy, etc.

Respond ONLY with valid JSON.`;

      const response = await claudeService.generateText(prompt, 1500);
      const cleanResponse = response.replace(/```json|```/g, '').trim();
      const data = JSON.parse(cleanResponse);

      if (!data.isGroceryInvoice || !data.items || data.items.length === 0) {
        console.log('📧 Invoice is not from a grocery store, skipping grocery extraction');
        return;
      }

      console.log(`🛒 Detected grocery invoice from ${data.merchant}, found ${data.items.length} items`);

      const userId = executionContext.getStore()?.userId;
      if (!userId) throw new Error('Authenticated user is required for invoice extraction');
      // Process the grocery items
      const result = await cookingService.processInvoiceItems(
        email.id,
        new Date(email.date),
        data.merchant,
        data.items,
        userId
      );

      console.log(`✅ Processed ${result.processed} grocery items from invoice`);
    } catch (error) {
      // Non-critical error - just log and continue
      console.warn('⚠️ Could not extract grocery items from invoice:', error);
    }
  }

  async handleSpam(email: any) {
    console.log('🗑️ Moving spam to folder');
    await gmailService.moveToFolder(email.id, 'SPAM');
  }

  async handleOfficial(email: any, classification: any) {
    console.log('🏛️ Processing official/government email');
    
    // Save official emails to Drive for record keeping
    const content = `Official Email
Subject: ${email.subject}
From: ${email.from}
Date: ${email.date}
Category: Government/Municipality/Official
Key Details: ${classification.key_details || 'N/A'}

${email.body || email.snippet}`;

    try {
      const filename = `official_${email.subject.replace(/[^a-zA-Z0-9\u0590-\u05FF]/g, '_').substring(0, 50)}_${new Date().toISOString().substring(0, 10)}.txt`;
      
      await driveService.uploadInvoice(
        filename,
        content,
        'text/plain'
      );
      
      console.log(`📁 Official email saved: ${filename}`);
    } catch (error) {
      console.warn('⚠️ Could not save official email to Drive:', error);
    }

    await gmailService.addLabel(email.id, 'Official');
    console.log('✅ Official email processed');
  }
}

export default new EmailProcessor();