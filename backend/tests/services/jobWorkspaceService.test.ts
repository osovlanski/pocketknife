import { beforeEach, describe, expect, it, vi } from 'vitest';
const { rows, repository } = vi.hoisted(() => {
  const rows = new Map<string, any>();
  return { rows, repository: {
    findUnique: vi.fn(async ({ where }) => rows.get(where.userId) || null),
    upsert: vi.fn(async ({ where, create, update }) => {
      const value = rows.has(where.userId) ? { ...rows.get(where.userId), ...update } : create;
      rows.set(where.userId, value); return value;
    }),
    update: vi.fn(async ({ where, data }) => { const value = { ...rows.get(where.userId), ...data }; rows.set(where.userId, value); return value; })
  } };
});
vi.mock('../../src/services/core/databaseService', () => ({ getPrisma: () => ({ jobWorkspace: repository }) }));
import { jobWorkspaceService } from '../../src/services/jobs/jobWorkspaceService';

describe('private job workspace', () => {
  beforeEach(() => { rows.clear(); vi.clearAllMocks(); });
  const cv = (name: string) => ({ name, skills: ['TypeScript'], experience: [], education: [], desiredRoles: [] });
  it('keeps CVs, preferences and results separate for two accounts', async () => {
    await jobWorkspaceService.saveCV('alice', cv('Alice'), { locations: ['Remote'] });
    await jobWorkspaceService.saveCV('bob', cv('Bob'), { locations: ['Local'] });
    await jobWorkspaceService.saveResults('alice', [{ id: 'alice-job' }], 'Private summary');
    expect((await jobWorkspaceService.getCV('bob'))?.cvData.name).toBe('Bob');
    expect(await jobWorkspaceService.getListings('bob')).toEqual([]);
    await jobWorkspaceService.updatePreferences('bob', { remoteOk: false });
    expect((await jobWorkspaceService.getCV('alice'))?.preferences).toEqual({ locations: ['Remote'] });
    expect(await jobWorkspaceService.getListings('alice')).toEqual([{ id: 'alice-job' }]);
  });
  it('does not fall back to another account or a shared legacy file', async () => {
    await jobWorkspaceService.saveCV('alice', cv('Alice'), {});
    expect(await jobWorkspaceService.getCV('new-account')).toBeNull();
    expect(await jobWorkspaceService.getListings('new-account')).toEqual([]);
    await expect(jobWorkspaceService.getCV('')).rejects.toThrow('Authenticated user');
  });
  it('rejects malformed CVs before persisting and refuses preferences without a CV', async () => {
    await expect(jobWorkspaceService.saveCV('alice', { skills: 'invalid' }, {})).rejects.toThrow();
    expect(repository.upsert).not.toHaveBeenCalled();
    expect(await jobWorkspaceService.updatePreferences('alice', { remoteOk: true })).toBeNull();
  });
});
