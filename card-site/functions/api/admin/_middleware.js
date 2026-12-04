import { isAdmin, fail } from '../../../lib/api.js';

// Every /api/admin/* route needs the admin token.
export async function onRequest({ request, env, next }) {
  if (!(await isAdmin(request, env))) return fail(401, 'Admin token missing or wrong');
  return next();
}
