import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { getPrisma } from '../core/databaseService';

// Keep provider-specific CV fields while validating the structure used by callers.
export const workspaceCVSchema = z.object({
  name: z.string().optional(),
  skills: z.array(z.string()),
  experience: z.array(z.object({ title: z.string(), company: z.string(), duration: z.string().default(''), description: z.string().default('') }).passthrough()),
  education: z.array(z.object({ degree: z.string().default(''), institution: z.string().default(''), year: z.string().default('') }).passthrough()).default([]),
  desiredRoles: z.array(z.string()).default([]),
  jobSearchQuery: z.string().optional(), currentRole: z.string().optional(),
  seniorityLevel: z.string().optional(), location: z.string().optional(),
  preferredLocations: z.array(z.string()).optional()
}).passthrough();

const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
const repository = (userId: string) => {
  if (!userId) throw new Error('Authenticated user is required');
  const prisma = getPrisma();
  if (!prisma) throw new Error('Database is required for private job storage');
  return prisma.jobWorkspace;
};

export const jobWorkspaceService = {
  async getCV(userId: string) {
    const workspace = await repository(userId).findUnique({ where: { userId } });
    if (!workspace?.cvData) return null;
    return {
      cvData: workspaceCVSchema.parse(workspace.cvData),
      preferences: z.record(z.string(), z.unknown()).parse(workspace.preferences || {})
    };
  },
  async saveCV(userId: string, cvData: unknown, preferences: unknown) {
    const data = { cvData: json(workspaceCVSchema.parse(cvData)), preferences: json(preferences) };
    await repository(userId).upsert({ where: { userId }, create: { userId, ...data }, update: data });
  },
  async updatePreferences(userId: string, preferences: unknown) {
    const existing = await this.getCV(userId);
    if (!existing) return null;
    const merged = { ...existing.preferences, ...z.record(z.string(), z.unknown()).parse(preferences) };
    await repository(userId).update({ where: { userId }, data: { preferences: json(merged) } });
    return merged;
  },
  async getListings(userId: string): Promise<unknown[]> {
    const workspace = await repository(userId).findUnique({ where: { userId }, select: { listings: true } });
    return z.array(z.unknown()).parse(workspace?.listings || []);
  },
  async saveResults(userId: string, listings: unknown[], summary: string) {
    const data = { listings: json(listings), summary };
    await repository(userId).upsert({ where: { userId }, create: { userId, ...data }, update: data });
  }
};
