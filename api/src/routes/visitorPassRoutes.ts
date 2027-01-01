import type { IncomingMessage, ServerResponse } from 'node:http';
import { readJsonBody, sendJson } from '../utils/http.ts';
import {
  ADMIN_MANAGE_ROLES,
  ADMIN_VIEW_ROLES,
  assertRole,
  HttpError,
  requireAuthProfile,
} from '../services/registration/RequestAuth.ts';
import {
  applyVisitorPassAction,
  createOwnVisitorPass,
  getAdminVisitorPass,
  getOwnVisitorPass,
  listAdminVisitorPasses,
  listOwnVisitorPasses,
  type VisitorPassAction,
} from '../services/registration/VisitorPassService.ts';

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  try {
    return await readJsonBody<Record<string, unknown>>(req, 15 * 1024 * 1024);
  } catch (err) {
    if (err instanceof Error && err.message === 'Payload too large') {
      throw new HttpError('Uploaded image is too large. Please use a smaller photo.', 413);
    }
    if (err instanceof Error && err.message === 'Invalid JSON body') {
      throw new HttpError('Invalid request body.', 400);
    }
    throw err;
  }
}

function decodeId(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError('Invalid identifier.', 400);
  }
}

export async function handleVisitorPassRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  method: string,
  url: URL
): Promise<boolean> {
  // Mobile user routes.
  if (pathname === '/api/visitor-passes' && (method === 'GET' || method === 'POST')) {
    const profile = await requireAuthProfile(req);
    if (method === 'GET') {
      const passes = await listOwnVisitorPasses(profile.id);
      sendJson(res, 200, { passes });
      return true;
    }
    const body = await readBody(req);
    const pass = await createOwnVisitorPass(profile.id, body);
    sendJson(res, 201, { pass });
    return true;
  }

  const ownMatch = pathname.match(/^\/api\/visitor-passes\/([^/]+)$/);
  if (ownMatch && method === 'GET') {
    const profile = await requireAuthProfile(req);
    const pass = await getOwnVisitorPass(decodeId(ownMatch[1]), profile.id);
    sendJson(res, 200, { pass });
    return true;
  }

  // Admin routes.
  if (pathname === '/api/admin/visitor-passes' && method === 'GET') {
    const profile = await requireAuthProfile(req);
    assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot view visitor applications.');
    const passes = await listAdminVisitorPasses(url.searchParams.get('search') || '');
    sendJson(res, 200, { passes });
    return true;
  }

  const actionMatch = pathname.match(/^\/api\/admin\/visitor-passes\/([^/]+)\/(review|approve|reject|complete)$/);
  if (actionMatch && method === 'POST') {
    const profile = await requireAuthProfile(req);
    const action = actionMatch[2] as VisitorPassAction;
    if (action === 'approve' || action === 'complete') {
      assertRole(profile, ADMIN_MANAGE_ROLES, 'You cannot perform this visitor pass action.');
    } else {
      assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot review visitor applications.');
    }
    const body = await readBody(req);
    const pass = await applyVisitorPassAction(
      decodeId(actionMatch[1]),
      action,
      profile,
      body.note ?? body.reason
    );
    sendJson(res, 200, { pass });
    return true;
  }

  const adminMatch = pathname.match(/^\/api\/admin\/visitor-passes\/([^/]+)$/);
  if (adminMatch && method === 'GET') {
    const profile = await requireAuthProfile(req);
    assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot view visitor applications.');
    const pass = await getAdminVisitorPass(decodeId(adminMatch[1]));
    sendJson(res, 200, { pass });
    return true;
  }

  return false;
}
