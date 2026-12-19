import dotenv from 'dotenv';
import path from 'path';
import { Client } from 'pg';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

/** Read-only operational check. Never creates, activates or promotes accounts. */
async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !process.env.DATABASE_URL) {
    console.error('Verification unavailable: ADMIN_EMAIL and DATABASE_URL must be configured. No database connection attempted.');
    process.exitCode = 2;
    return;
  }
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  try {
    await client.connect();
    await client.query('BEGIN READ ONLY');
    const result = await client.query<{ role: string; status: string }>(
      'SELECT "role", "status" FROM "User" WHERE lower("email") = $1', [email]
    );
    const user = result.rows[0];
    const ready = result.rows.length === 1 && user?.role === 'SUPER_ADMIN' && user?.status === 'ACTIVE';
    console.log(JSON.stringify({ found: !!user, role: user?.role || null, status: user?.status || null, ready }));
    await client.query('ROLLBACK');
    process.exitCode = ready ? 0 : 1;
  } catch {
    // Connection errors can include credentials/URLs; do not echo them.
    console.error('Admin verification failed. Check database connectivity and migration status privately. No account changes were requested.');
    process.exitCode = 2;
  } finally { await client.end().catch(() => undefined); }
}

void main();
