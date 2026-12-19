import dotenv from 'dotenv';
import path from 'path';
import { promises as fs } from 'fs';
import { Client } from 'pg';
import { z } from 'zod';
import { workspaceCVSchema } from '../services/jobs/jobWorkspaceService';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const argument = (name: string) => {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
};
const readJson = async (filename: string): Promise<unknown> => {
  const resolved = path.resolve(filename);
  if ((await fs.stat(resolved)).size > 10 * 1024 * 1024) throw new Error('Input exceeds transfer limit');
  return JSON.parse(await fs.readFile(resolved, 'utf8'));
};

/** Explicit operator-owned migration only: no guessed owner, automatic import or file deletion. */
async function main() {
  const ownerEmail = argument('--owner-email')?.toLowerCase().trim();
  const cvFile = argument('--cv');
  const exportFile = argument('--export');
  if (!process.env.DATABASE_URL || !ownerEmail || (!cvFile && !exportFile) || (cvFile && exportFile)) {
    console.error('Configure DATABASE_URL and pass --owner-email plus either --cv <legacy-file> or --export <new-file>. Import is read-only unless --apply is supplied.');
    process.exitCode = 2; return;
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 10000 });
  try {
    await client.connect();
    const apply = !!cvFile && process.argv.includes('--apply');
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');
    const owner = await client.query<{ id: string }>('SELECT "id" FROM "User" WHERE lower("email") = $1', [ownerEmail]);
    if (owner.rows.length !== 1) throw new Error('Owner account must already exist uniquely');
    const userId = owner.rows[0].id;
    const existing = await client.query('SELECT "cvData", "preferences", "listings", "summary" FROM "JobWorkspace" WHERE "userId" = $1', [userId]);
    if (exportFile) {
      if (!existing.rows.length) throw new Error('No workspace to export');
      // Exclusive creation and private permissions prevent overwrite/public exports.
      await fs.writeFile(path.resolve(exportFile), JSON.stringify(existing.rows[0], null, 2), { flag: 'wx', mode: 0o600 });
      await client.query('ROLLBACK');
      console.log('Workspace exported to the requested private file. Database unchanged.');
      return;
    }
    if (existing.rows.length) throw new Error('Destination workspace already exists; refusing to overwrite it');
    const raw = z.record(z.string(), z.unknown()).parse(await readJson(cvFile!));
    const cvData = workspaceCVSchema.parse(raw.cvData || raw);
    const preferences = z.record(z.string(), z.unknown()).parse(raw.preferences || {});
    const listingsFile = argument('--listings');
    const listingsRaw = listingsFile ? await readJson(listingsFile) : [];
    const listings = z.array(z.unknown()).parse(Array.isArray(listingsRaw) ? listingsRaw : (listingsRaw as Record<string, unknown>)?.jobs);
    if (apply) {
      // CREATE only: a concurrent importer cannot overwrite another completed import.
      await client.query('INSERT INTO "JobWorkspace" ("userId", "cvData", "preferences", "listings", "updatedAt") VALUES ($1, $2::jsonb, $3::jsonb, $4::jsonb, CURRENT_TIMESTAMP)',
        [userId, JSON.stringify(cvData), JSON.stringify(preferences), JSON.stringify(listings)]);
      await client.query('COMMIT');
    } else await client.query('ROLLBACK');
    console.log(JSON.stringify({ valid: true, applied: apply, listingCount: listings.length, sourceFilesPreserved: true }));
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error('Transfer failed. Check owner, schema, input files and destination privately. No source files were deleted and existing workspaces are never overwritten.');
    process.exitCode = 1;
  } finally { await client.end().catch(() => undefined); }
}
void main();
