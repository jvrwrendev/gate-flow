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
  applyVehicleAction,
  createAdminVehicle,
  createOwnVehicle,
  deleteAdminVehicle,
  getAdminVehicle,
  getOwnVehicle,
  listAdminVehicles,
  listOwners,
  listOwnVehicles,
  updateAdminVehicle,
  updateOwnVehicle,
  type VehicleAction,
} from '../services/registration/VehicleService.ts';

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

export async function handleVehicleRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
  method: string,
  url: URL
): Promise<boolean> {
  // Mobile user routes.
  if (pathname === '/api/vehicles' && (method === 'GET' || method === 'POST')) {
    const profile = await requireAuthProfile(req);
    if (method === 'GET') {
      const vehicles = await listOwnVehicles(profile.id);
      sendJson(res, 200, { vehicles });
      return true;
    }
    const body = await readBody(req);
    const vehicle = await createOwnVehicle(profile.id, body);
    sendJson(res, 201, { vehicle });
    return true;
  }

  const ownMatch = pathname.match(/^\/api\/vehicles\/([^/]+)$/);
  if (ownMatch && (method === 'GET' || method === 'PUT')) {
    const profile = await requireAuthProfile(req);
    const id = decodeId(ownMatch[1]);
    if (method === 'GET') {
      const vehicle = await getOwnVehicle(id, profile.id);
      sendJson(res, 200, { vehicle });
      return true;
    }
    const body = await readBody(req);
    const vehicle = await updateOwnVehicle(id, profile.id, body);
    sendJson(res, 200, { vehicle });
    return true;
  }

  // Admin owner list for vehicle forms.
  if (pathname === '/api/admin/owners' && method === 'GET') {
    const profile = await requireAuthProfile(req);
    assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot view vehicle owners.');
    const owners = await listOwners();
    sendJson(res, 200, { owners });
    return true;
  }

  // Admin registered vehicles and applications.
  if (pathname === '/api/admin/vehicles' && (method === 'GET' || method === 'POST')) {
    const profile = await requireAuthProfile(req);
    if (method === 'GET') {
      assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot view vehicles.');
      const scopeParam = url.searchParams.get('scope');
      const scope = scopeParam === 'registered' || scopeParam === 'applications' ? scopeParam : 'all';
      const vehicles = await listAdminVehicles({
        scope,
        status: url.searchParams.get('status') || undefined,
        search: url.searchParams.get('search') || undefined,
      });
      sendJson(res, 200, { vehicles });
      return true;
    }
    assertRole(profile, ADMIN_MANAGE_ROLES, 'You cannot register vehicles.');
    const body = await readBody(req);
    const vehicle = await createAdminVehicle(body);
    sendJson(res, 201, { vehicle });
    return true;
  }

  const actionMatch = pathname.match(/^\/api\/admin\/vehicles\/([^/]+)\/(verify|approve|reject|suspend|restore)$/);
  if (actionMatch && method === 'POST') {
    const profile = await requireAuthProfile(req);
    const action = actionMatch[2] as VehicleAction;
    if (action === 'approve' || action === 'suspend' || action === 'restore') {
      assertRole(profile, ADMIN_MANAGE_ROLES, 'You cannot perform this vehicle action.');
    } else {
      assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot review vehicle applications.');
    }
    const body = await readBody(req);
    const id = decodeId(actionMatch[1]);
    const vehicle = await applyVehicleAction(id, action, profile, body.note ?? body.reason);
    sendJson(res, 200, { vehicle });
    return true;
  }

  const adminMatch = pathname.match(/^\/api\/admin\/vehicles\/([^/]+)$/);
  if (adminMatch && ['GET', 'PUT', 'DELETE'].includes(method)) {
    const profile = await requireAuthProfile(req);
    const id = decodeId(adminMatch[1]);
    if (method === 'GET') {
      assertRole(profile, ADMIN_VIEW_ROLES, 'You cannot view vehicles.');
      const vehicle = await getAdminVehicle(id);
      sendJson(res, 200, { vehicle });
      return true;
    }
    assertRole(profile, ADMIN_MANAGE_ROLES, 'You cannot manage vehicles.');
    if (method === 'DELETE') {
      await deleteAdminVehicle(id);
      sendJson(res, 200, { success: true });
      return true;
    }
    const body = await readBody(req);
    const vehicle = await updateAdminVehicle(id, body);
    sendJson(res, 200, { vehicle });
    return true;
  }

  return false;
}
