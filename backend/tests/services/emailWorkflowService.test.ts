import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  classifyEmail: vi.fn(), getUnprocessedEmails: vi.fn(), addLabel: vi.fn(),
  handleInvoice: vi.fn(), handleJobOffer: vi.fn(), handleOfficial: vi.fn(), handleSpam: vi.fn()
}));
vi.mock('../../src/services/core/claudeService', () => ({ default: mocks }));
vi.mock('../../src/services/email/gmailService', () => ({ default: mocks }));
vi.mock('../../src/utils/emailProcessor', () => ({ default: mocks }));
import { emailWorkflowService } from '../../src/services/email/emailWorkflowService';

describe('shared email workflow', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.getUnprocessedEmails.mockResolvedValue([{ id: 'message' }]); });
  it.each([
    ['INVOICE', 'handleInvoice', 'invoices'], ['JOB_OFFER', 'handleJobOffer', 'jobOffers'],
    ['OFFICIAL', 'handleOfficial', 'official'], ['SPAM', 'handleSpam', 'spam']
  ] as const)('executes %s rather than only marking it processed', async (category, handler, counter) => {
    mocks.classifyEmail.mockResolvedValue({ category, confidence: 0.99 });
    const result = await emailWorkflowService.processUnread();
    expect(mocks[handler]).toHaveBeenCalled();
    expect(mocks.addLabel).toHaveBeenCalledWith('message', 'processed');
    expect(result).toMatchObject({ processed: 1, errors: 0, [counter]: 1 });
  });
  it('leaves low-confidence and invalid classifications untouched', async () => {
    mocks.classifyEmail.mockResolvedValueOnce({ category: 'INVOICE', confidence: 0.1 }).mockResolvedValueOnce({ category: 'invented', confidence: 1 });
    expect(await emailWorkflowService.processUnread()).toMatchObject({ processed: 0, skipped: 1 });
    expect(await emailWorkflowService.processUnread()).toMatchObject({ processed: 0, errors: 1 });
    expect(mocks.addLabel).not.toHaveBeenCalled();
    expect(mocks.handleInvoice).not.toHaveBeenCalled();
  });
  it('does not count failed label writes as completion', async () => {
    mocks.classifyEmail.mockResolvedValue({ category: 'INVOICE', confidence: 0.99 });
    mocks.addLabel.mockRejectedValue(new Error('Gmail unavailable'));
    expect(await emailWorkflowService.processUnread()).toMatchObject({ processed: 0, errors: 1 });
  });
  it('rejects overlapping batches and releases its claim after failure', async () => {
    let release!: (emails: Array<{ id: string }>) => void;
    mocks.getUnprocessedEmails.mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const first = emailWorkflowService.processUnread();
    await expect(emailWorkflowService.processUnread()).rejects.toThrow('already running');
    release([]);
    await first;
    mocks.getUnprocessedEmails.mockRejectedValueOnce(new Error('provider failed'));
    await expect(emailWorkflowService.processUnread()).rejects.toThrow('provider failed');
    mocks.getUnprocessedEmails.mockResolvedValueOnce([]);
    await expect(emailWorkflowService.processUnread()).resolves.toMatchObject({ total: 0 });
  });
});
