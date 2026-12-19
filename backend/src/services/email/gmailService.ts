import { google } from 'googleapis';
import googleAuthService from './googleAuthService';
import { configService } from '../core/configService';

class GmailService {
  private gmail: any = null;
  private initialized: boolean = false;

  async initialize() {
    if (this.initialized) return;

    try {
      // Initialize the shared googleAuthService
      await googleAuthService.initialize();
      
      const client = googleAuthService.getClient();
      if (client) {
        this.gmail = google.gmail({ version: 'v1', auth: client });
      }
      
      this.initialized = true;
      
      // Log a single status message
      if (googleAuthService.isAuthenticated()) {
        console.log('✅ Gmail service ready with OAuth tokens');
      } else {
        console.log('ℹ️ Gmail service ready (OAuth tokens will be loaded after user authenticates)');
      }
    } catch (error) {
      console.error('❌ Error initializing Gmail service:', error);
      this.initialized = true; // Mark as initialized to avoid retry loops
    }
  }

  /**
   * Ensure we have a valid Gmail client
   */
  private async ensureValidClient() {
    if (!this.initialized) {
      await this.initialize();
    }
    
    // Get fresh client from googleAuthService
    const client = await googleAuthService.getValidClient();
    this.gmail = google.gmail({ version: 'v1', auth: client });
    return this.gmail;
  }

  async getUnprocessedEmails() {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      // Check if we have valid credentials
      if (!googleAuthService.isAuthenticated()) {
        throw new Error('Google authentication required');
      }

      const gmail = await this.ensureValidClient();
      
      const response = await gmail.users.messages.list({
        userId: 'me',
        q: 'is:unread -label:processed',
        maxResults: configService.get('limits.email.gmail.unread.maxResults', 100) as number
      });

      if (!response.data.messages) {
        return [];
      }

      const emails = await Promise.all(
        response.data.messages.map((msg: any) => this.getEmailDetails(msg.id))
      );

      return emails;
    } catch (error) {
      console.error('Error fetching emails:', error);
      throw error;
    }
  }

  async getEmailDetails(messageId: string) {
    const gmail = await this.ensureValidClient();
    
    const response = await gmail.users.messages.get({
      userId: 'me',
      id: messageId,
      format: 'full'
    });

    const headers = response.data.payload.headers;
    const subject = headers.find((h: any) => h.name === 'Subject')?.value || '';
    const from = headers.find((h: any) => h.name === 'From')?.value || '';
    const date = headers.find((h: any) => h.name === 'Date')?.value || '';

    let body = '';
    if (response.data.payload.parts) {
      const textPart = response.data.payload.parts.find(
        (part: any) => part.mimeType === 'text/plain'
      );
      if (textPart && textPart.body.data) {
        body = Buffer.from(textPart.body.data, 'base64').toString('utf-8');
      }
    } else if (response.data.payload.body.data) {
      body = Buffer.from(response.data.payload.body.data, 'base64').toString('utf-8');
    }

    return {
      id: messageId,
      subject,
      from,
      date,
      body: body.substring(0, 1000),
      snippet: response.data.snippet
    };
  }

  async addLabel(messageId: string, labelName: string) {
    if (!this.initialized) {
      await this.initialize();
    }

    try {
      const gmail = await this.ensureValidClient();
      
      const labels = await gmail.users.labels.list({ userId: 'me' });
      let label = labels.data.labels.find((l: any) => l.name === labelName);

      if (!label) {
        const created = await gmail.users.labels.create({
          userId: 'me',
          requestBody: { name: labelName }
        });
        label = created.data;
      }

      await gmail.users.messages.modify({
        userId: 'me',
        id: messageId,
        requestBody: {
          addLabelIds: [label.id],
          removeLabelIds: ['UNREAD']
        }
      });
    } catch (error) {
      console.error('Error adding label:', error);
      throw error;
    }
  }

  async moveToFolder(messageId: string, folderLabel: string) {
    const gmail = await this.ensureValidClient();
    if (folderLabel === 'SPAM') {
      await gmail.users.messages.modify({ userId: 'me', id: messageId, requestBody: { addLabelIds: ['SPAM'], removeLabelIds: ['INBOX', 'UNREAD'] } });
      return;
    }
    await this.addLabel(messageId, folderLabel);
  }
}

export default new GmailService();
