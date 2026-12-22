/** Addresses inside the signed-in app. Only what parses here is ever restored after a sign-in. */
export type AppRoute = { page: 'dashboard' } | { page: 'exercise' | 'recap'; id: string };

export const DASHBOARD: AppRoute = { page: 'dashboard' };

export function appPath(route: AppRoute): string {
  return route.page === 'dashboard' ? '/app' : `/app/${route.page}/${encodeURIComponent(route.id)}`;
}

/** Null outside /app. Anything unknown or malformed under /app is the dashboard. */
export function parseAppPath(pathname: string): AppRoute | null {
  const match = /^\/app(?:\/(.*))?$/.exec(pathname);
  if (!match) return null;
  const [page, segment, ...rest] = (match[1] ?? '').replace(/\/+$/, '').split('/');
  if ((page !== 'exercise' && page !== 'recap') || !segment || rest.length) return DASHBOARD;
  try {
    const id = decodeURIComponent(segment);
    // Ids are UUIDs or slugs; anything else could reshape an API path.
    return /^[\w-]+$/.test(id) ? { page, id } : DASHBOARD;
  } catch {
    return DASHBOARD;
  }
}
