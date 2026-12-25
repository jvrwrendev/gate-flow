import http from 'node:http';
import { URL } from 'node:url';
import { assertRoboflowStartupConfig, env, roboflowComponentStatus } from './config/env.ts';
import { db, seedIfEmpty, getSetting, setSetting } from './db/database.ts';
import { sendJson, sendBuffer, readJsonBody, getAuthToken } from './utils/http.ts';
import { getInferenceProvider } from './services/inference/index.ts';
import { clearSessionDetections, detectFromImage, getDetectionEvent, getSessionDetectionCount, inferCameraDirection, listDetectionEvents } from './services/detection/VehicleDetectionService.ts';
import { ensureCaptureStorage, readCaptureImage } from './services/detection/CaptureStorageService.ts';
import { listCameras, getCamera, updateCamera, captureCameraFrame, getCameraRuntimeStatus } from './services/camera/CameraFrameService.ts';
import { evaluateGateAction, applyGateAction, setGateSafety, listGateEvents } from './services/gate/GateDecisionService.ts';
import { startCameraPolling } from './services/camera/CameraPollingService.ts';

assertRoboflowStartupConfig();
seedIfEmpty();
ensureCaptureStorage();

const API_ACCESS_TOKEN = process.env.API_ACCESS_TOKEN || '';

function setCors(req: http.IncomingMessage, res: http.ServerResponse) {
  const origin = req.headers.origin;
  const allowed = env.appOrigin;
  if (origin && (allowed === '*' || origin === allowed || origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  } else {
    res.setHeader('Access-Control-Allow-Origin', allowed);
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
}

function requireAuth(req: http.IncomingMessage): boolean {
  if (!API_ACCESS_TOKEN) return true; // dev mode if not configured
  const token = getAuthToken(req);
  return token === API_ACCESS_TOKEN;
}

function notFound(res: http.ServerResponse) { sendJson(res, 404, { error: 'Not found' }); }

function parseId(pathname: string, prefix: string): string | null {
  if (!pathname.startsWith(prefix)) return null;
  const rest = pathname.slice(prefix.length);
  const id = rest.split('/')[0];
  return id ? decodeURIComponent(id) : null;
}

async function handler(req: http.IncomingMessage, res: http.ServerResponse) {
  setCors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const { pathname } = url;
  const method = (req.method || 'GET').toUpperCase();

  try {
    if (method === 'GET' && pathname === '/api/health') {
      const provider = getInferenceProvider();
      const health = await provider.health();
      const components = roboflowComponentStatus();
      return sendJson(res, 200, {
        ok: true,
        service: 'gateguard-api',
        time: new Date().toISOString(),
        ai: { provider: provider.name, ...health },
        components: {
          vehicleDetection: {
            provider: components.vehicleDetection.provider,
            requiresRoboflow: components.vehicleDetection.requiresRoboflow,
            configured: components.vehicleDetection.configured,
            issues: components.vehicleDetection.issues.map(i => i.message),
          },
          plateDetection: {
            provider: components.plateDetection.provider,
            requiresRoboflow: components.plateDetection.requiresRoboflow,
            configured: components.plateDetection.configured,
            issues: components.plateDetection.issues.map(i => i.message),
          },
          paddleOcrLocal: true,
        },
      });
    }

    if (pathname.startsWith('/api/') && !requireAuth(req)) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    // Persisted capture images (authenticated; only files referenced by a saved detection row are served).
    const imageMatch = pathname.match(/^\/api\/detections\/([^/]+)\/image\/(frame|vehicle|plate)$/);
    if (imageMatch && method === 'GET') {
      let imageId = '';
      try { imageId = decodeURIComponent(imageMatch[1]); } catch { return notFound(res); }
      const kind = imageMatch[2];
      const event = getDetectionEvent(imageId);
      if (!event) return notFound(res);
      const relativePath = kind === 'frame'
        ? event.snapshotPath
        : kind === 'vehicle'
          ? event.vehicleImagePath
          : event.plateImagePath;
      if (!relativePath) return sendJson(res, 404, { error: 'Capture image not available' });
      const image = await readCaptureImage(relativePath);
      if (!image) return sendJson(res, 404, { error: 'Capture image not found' });
      return sendBuffer(res, 200, image.buffer, image.mimeType);
    }

    // Models / AI status
    if (method === 'GET' && pathname === '/api/models') {
      const models = db.prepare('SELECT * FROM ai_models ORDER BY created_at DESC').all();
      const provider = getInferenceProvider();
      const health = await provider.health();
      return sendJson(res, 200, {
        models,
        runtime: {
          provider: provider.name,
          ...health,
          modelId: env.roboflowModelId,
          modelVersion: env.roboflowModelVersion,
          workspace: env.roboflowWorkspace,
          workflowId: env.roboflowWorkflowId,
          lprEnabled: env.roboflowLprEnabled,
          confidenceThreshold: getSetting('detection', { confidenceThreshold: env.confidenceThreshold }).confidenceThreshold,
          sessionDetectionCount: getSessionDetectionCount(),
        },
      });
    }

    // Settings
    if (method === 'GET' && pathname === '/api/settings/detection') {
      return sendJson(res, 200, getSetting('detection', { confidenceThreshold: env.confidenceThreshold, duplicateWindowSeconds: env.duplicateWindowSeconds, frameSampleMs: env.cameraFrameSampleMs, autoOpenOnAuthorized: false }));
    }
    if (method === 'PUT' && pathname === '/api/settings/detection') {
      const body = await readJsonBody<any>(req);
      const current = getSetting('detection', { confidenceThreshold: env.confidenceThreshold, duplicateWindowSeconds: env.duplicateWindowSeconds, frameSampleMs: env.cameraFrameSampleMs, autoOpenOnAuthorized: false });
      const next = {
        confidenceThreshold: typeof body.confidenceThreshold === 'number' ? Math.max(0, Math.min(1, body.confidenceThreshold)) : current.confidenceThreshold,
        duplicateWindowSeconds: typeof body.duplicateWindowSeconds === 'number' ? Math.max(1, Math.floor(body.duplicateWindowSeconds)) : current.duplicateWindowSeconds,
        frameSampleMs: typeof body.frameSampleMs === 'number' ? Math.max(500, Math.floor(body.frameSampleMs)) : current.frameSampleMs,
        autoOpenOnAuthorized: typeof body.autoOpenOnAuthorized === 'boolean' ? body.autoOpenOnAuthorized : current.autoOpenOnAuthorized,
      };
      setSetting('detection', next);
      return sendJson(res, 200, next);
    }

    // Cameras
    if (method === 'GET' && pathname === '/api/cameras') {
      const cams = listCameras().map(c => ({ ...c, runtime: getCameraRuntimeStatus(c.id) || null }));
      return sendJson(res, 200, { cameras: cams });
    }
    const camId = parseId(pathname, '/api/cameras/');
    if (camId && method === 'GET' && pathname === `/api/cameras/${encodeURIComponent(camId)}`) {
      const cam = getCamera(camId);
      if (!cam) return notFound(res);
      return sendJson(res, 200, { ...cam, runtime: getCameraRuntimeStatus(camId) || null });
    }
    if (camId && method === 'PUT' && pathname === `/api/cameras/${encodeURIComponent(camId)}`) {
      const body = await readJsonBody<any>(req);
      const patch: any = { ...(body || {}) };
      const t = String(patch.source_type || '').toLowerCase();
      if (t === 'usb-browser' || t === 'usb') patch.source_url = ''; // no URL required for browser USB camera
      const updated = updateCamera(camId, patch);
      if (!updated) return notFound(res);
      return sendJson(res, 200, updated);
    }
    if (camId && method === 'GET' && pathname === `/api/cameras/${encodeURIComponent(camId)}/snapshot`) {
      const cam = getCamera(camId);
      if (!cam) return notFound(res);
      const t = (cam.source_type || '').toLowerCase();
      if (t === 'usb-browser' || t === 'usb') {
        return sendJson(res, 400, { error: 'USB camera is browser-managed. No server-side snapshot is available. Use the browser live feed and /api/detections/analyze.' });
      }
      const { buffer, mimeType } = await captureCameraFrame(camId);
      return sendBuffer(res, 200, buffer, mimeType);
    }
    if (camId && method === 'POST' && pathname === `/api/cameras/${encodeURIComponent(camId)}/detect`) {
      const cam = getCamera(camId);
      if (!cam) return notFound(res);
      const t = (cam.source_type || '').toLowerCase();
      if (t === 'usb-browser' || t === 'usb') {
        return sendJson(res, 400, { success: false, error: 'USB camera is browser-managed. Capture a frame in the browser and POST it to /api/detections/analyze.' });
      }
      const { buffer, mimeType } = await captureCameraFrame(camId);
      const result = await detectFromImage({
        cameraId: cam.id,
        cameraName: cam.name,
        gateId: cam.gate_id,
        direction: inferCameraDirection(cam, cam.gate_id),
        imageBase64: buffer.toString('base64'),
        mimeType,
        source: 'camera',
      });
      return sendJson(res, 200, {
        success: true,
        model: result.model,
        detections: result.detections,
        totalDetections: result.totalDetections,
        plate: result.plate,
        plateText: result.plateText,
        detection: result.detection,
        ocr: result.ocr,
        status: result.status,
        event: result.event,
        capture: result.capture,
        captures: result.captures,
        tracking: result.tracking,
        frameWidth: result.frameWidth,
        frameHeight: result.frameHeight,
        ...(result.persistenceError ? { persistenceError: result.persistenceError } : {}),
        sessionDetectionCount: getSessionDetectionCount(),
      });
    }

    // Detection history is persisted in SQLite; runtime state is separate from saved captures.
    if (method === 'GET' && pathname === '/api/detections') {
      const limit = Number(url.searchParams.get('limit') || '50');
      const cameraId = url.searchParams.get('cameraId') || undefined;
      return sendJson(res, 200, { detections: listDetectionEvents(limit, cameraId), totalDetections: getSessionDetectionCount() });
    }
    if ((method === 'DELETE' || method === 'POST') && (pathname === '/api/detections/session' || pathname === '/api/detections/clear')) {
      // Clear only the live preview/tracker state. Saved detection history and image files are kept.
      clearSessionDetections();
      return sendJson(res, 200, { success: true, cleared: true, runtimeCleared: true, totalDetections: getSessionDetectionCount() });
    }
    if (method === 'POST' && pathname === '/api/detections/analyze') {
      const body = await readJsonBody<any>(req, 12 * 1024 * 1024);
      const cameraId = String(body.cameraId || 'CAM-01');
      const cam = getCamera(cameraId);
      const gateId = String(body.gateId || cam?.gate_id || 'GT-01');
      const cameraName = typeof body.cameraName === 'string' && body.cameraName.trim() ? body.cameraName.trim() : cam?.name;
      const direction = body.direction === 'EXIT' || body.direction === 'ENTRY'
        ? body.direction
        : inferCameraDirection(cam ? cam : { id: cameraId, name: cameraName }, gateId);
      const imageBase64 = String(body.imageBase64 || '').trim();
      const mimeType = String(body.mimeType || 'image/jpeg').trim() || 'image/jpeg';
      if (!imageBase64) return sendJson(res, 400, { success: false, error: 'imageBase64 is required' });
      if (!/^image\/(jpeg|jpg|png|webp|bmp)$/i.test(mimeType)) {
        return sendJson(res, 400, { success: false, error: 'Unsupported image format. Use JPEG, PNG, WEBP, or BMP.' });
      }

      const result = await detectFromImage({
        cameraId,
        cameraName,
        gateId,
        direction,
        imageBase64,
        mimeType,
        source: body.source === 'upload' ? 'upload' : body.source === 'camera' ? 'camera' : 'manual',
        confidenceThreshold: typeof body.confidenceThreshold === 'number' ? body.confidenceThreshold : undefined,
        imageWidth: typeof body.imageWidth === 'number' ? body.imageWidth : undefined,
        imageHeight: typeof body.imageHeight === 'number' ? body.imageHeight : undefined,
      });

      return sendJson(res, 200, {
        success: true,
        model: result.model,
        detections: result.detections,
        totalDetections: result.totalDetections,
        plate: result.plate,
        plateText: result.plateText,
        detection: result.detection,
        ocr: result.ocr,
        status: result.status,
        event: result.event,
        capture: result.capture,
        captures: result.captures,
        tracking: result.tracking,
        frameWidth: result.frameWidth,
        frameHeight: result.frameHeight,
        ...(result.persistenceError ? { persistenceError: result.persistenceError } : {}),
        sessionDetectionCount: getSessionDetectionCount(),
      });
    }
    const detId = parseId(pathname, '/api/detections/');
    if (detId && method === 'GET' && pathname === `/api/detections/${encodeURIComponent(detId)}`) {
      const event = getDetectionEvent(detId);
      if (!event) return notFound(res);
      return sendJson(res, 200, event);
    }

    // Gates
    if (method === 'GET' && pathname === '/api/gates') {
      const gates = db.prepare('SELECT * FROM gates ORDER BY id').all();
      return sendJson(res, 200, { gates });
    }
    const gateId = parseId(pathname, '/api/gates/');
    if (gateId && method === 'GET' && pathname === `/api/gates/${encodeURIComponent(gateId)}`) {
      const gate = db.prepare('SELECT * FROM gates WHERE id=?').get(gateId);
      if (!gate) return notFound(res);
      const events = listGateEvents(gateId, 20);
      return sendJson(res, 200, { gate, events });
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/evaluate`) {
      const body = await readJsonBody<any>(req);
      const decision = evaluateGateAction({ gateId, requestedAction: body.action === 'CLOSE' ? 'CLOSE' : 'OPEN', actor: body.actor, source: body.source || 'manual', vehicleAuthorized: Boolean(body.vehicleAuthorized), authorizationReason: body.authorizationReason, detectionEventId: body.detectionEventId });
      return sendJson(res, 200, decision);
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/action`) {
      const body = await readJsonBody<any>(req);
      const decision = applyGateAction({ gateId, requestedAction: body.action === 'CLOSE' ? 'CLOSE' : 'OPEN', actor: body.actor, source: body.source || 'manual', vehicleAuthorized: Boolean(body.vehicleAuthorized), authorizationReason: body.authorizationReason, detectionEventId: body.detectionEventId });
      return sendJson(res, decision.allowed ? 200 : 409, decision);
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/safety`) {
      const body = await readJsonBody<any>(req);
      const gate = setGateSafety(gateId, Boolean(body.vehiclePresenceDetected), body.safetySensorStatus);
      if (!gate) return notFound(res);
      return sendJson(res, 200, { gate });
    }
    if (gateId && method === 'GET' && pathname === `/api/gates/${encodeURIComponent(gateId)}/events`) {
      return sendJson(res, 200, { events: listGateEvents(gateId, Number(url.searchParams.get('limit') || '50')) });
    }

    return notFound(res);
  } catch (e: any) {
    const msg = e?.message || 'Internal server error';
    const status = msg === 'Unauthorized' ? 401 : msg.includes('not configured') ? 400 : msg.includes('not found') ? 404 : 500;
    // Do not leak secrets; errors are normalized.
    return sendJson(res, status, { error: msg });
  }
}

const server = http.createServer((req, res) => {
  handler(req, res).catch((e) => {
    console.error('[api] unhandled', e);
    if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' });
  });
});

server.listen(env.port, () => {
  console.log(`[gateguard-api] listening on http://localhost:${env.port}`);
  console.log(`[gateguard-api] provider=${env.aiProvider} model=${env.roboflowModelId}/${env.roboflowModelVersion}`);
  // AI testing mode: do not auto-poll cameras to avoid unnecessary API calls / DB usage.
  // Manual Start Detection (USB browser) and camera detect/upload endpoints remain available.
  if (process.env.ENABLE_CAMERA_POLLING === 'true') {
    try { startCameraPolling(); } catch (e) { console.warn('[gateguard-api] polling not started', (e as any)?.message || e); }
  } else {
    console.log('[gateguard-api] camera polling disabled (testing mode)');
  }
});
