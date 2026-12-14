import { HttpError } from './httpError.js';

// One person may legitimately want a couple of accounts under the same email
export const MAX_ACCOUNTS_PER_EMAIL = 3;

type QueryableClient = { query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }> };

/** Throws HttpError if `email` already backs MAX_ACCOUNTS_PER_EMAIL accounts */
export async function assertEmailAccountCapacity(client: QueryableClient, email: string): Promise<void> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [email]);
  const result = await client.query(`SELECT count(*)::int AS count FROM users WHERE email = $1`, [email]);
  if (result.rows[0].count >= MAX_ACCOUNTS_PER_EMAIL) {
    throw new HttpError(
      409,
      `This email address already has the maximum of ${MAX_ACCOUNTS_PER_EMAIL} accounts. Try a different email, or sign in to an existing account.`
    );
  }
}
