/*
 * Cron/worker authorization: every cron route requires CRON_SECRET in either
 * the x-cron-secret header or an Authorization Bearer token.
 */
export function isCronAuthorized(request: Request, env: Record<string, string | undefined> = process.env): boolean {
  const secret = env.CRON_SECRET?.trim();
  if (!secret) return false;
  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  if (headerSecret && headerSecret === secret) return true;
  const authorization = request.headers.get("authorization")?.trim();
  return authorization === `Bearer ${secret}`;
}
