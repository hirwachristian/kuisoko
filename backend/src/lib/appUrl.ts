/** The user-facing app URL used to build links in emails */
export function getAppUrl(): string {
  const raw = process.env.CORS_ORIGIN ?? 'http://localhost:3000';
  const origins = raw.split(',').map((o) => o.trim()).filter(Boolean);
  return origins.find((o) => o.includes('kuisoko.store')) ?? origins[0] ?? 'http://localhost:3000';
}
