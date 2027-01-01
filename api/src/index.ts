import http from 'node:http';
import { URL } from 'node:url';
import { assertRoboflowStartupConfig, env, roboflowComponentStatus } from './config/env.ts';
import { seedIfEmpty, getSetting, setSetting, listModels, listGates } from './services/store.ts';
import { sendJson, sendBuffer, readJsonBody } from './utils/http.ts';
import { getInferenceProvider } from './services/inference/index.ts';
import { clearSessionDetections, detectFromImage, getDetectionEvent, getSessionDetectionCount, inferCameraDirection, listDetectionEvents } from './services/detection/VehicleDetectionService.ts';
import { ensureCaptureStorage, readCaptureImage, deleteCaptureImages } from './services/detection/CaptureStorageService.ts';
import { deleteAllCaptureEvents, deleteCaptureEvents, listAllCaptureDeleteTargets, listCaptureDeleteTargets } from './services/detection/DetectionRepository.ts';
import { listCameras, getCamera, updateCamera, captureCameraFrame, getCameraRuntimeStatus } from './services/camera/CameraFrameService.ts';
import { evaluateGateAction, applyGateAction, setGateSafety, listGateEvents } from './services/gate/GateDecisionService.ts';
import { startCameraPolling } from './services/camera/CameraPollingService.ts';
import { hasSupabaseDetectionsConfig } from './services/supabase.ts';
import { submitRegistration, RegistrationError } from './services/registration/RegistrationService.ts';
import { recognizeVehiclePlate, PlateRecognitionError } from './services/registration/PlateRecognitionService.ts';
import { getBearerToken, HttpError, requireAuthProfile } from './services/registration/RequestAuth.ts';
import { handleVehicleRoutes } from './routes/vehicleRoutes.ts';
import { handleVisitorPassRoutes } from './routes/visitorPassRoutes.ts';
import { warmYolo11PlateDetector, shutdownYolo11PlateDetector } from './services/inference/Yolo11PlateDetectionService.ts';
import { warmPaddleOcr, shutdownPaddleOcr } from './services/ocr/PaddleOcrService.ts';

assertRoboflowStartupConfig();

function shutdownWorkers(): void {
  shutdownYolo11PlateDetector();
  shutdownPaddleOcr();
}

process.once('SIGINT', () => {
  shutdownWorkers();
  process.exit(0);
});
process.once('SIGTERM', () => {
  shutdownWorkers();
  process.exit(0);
});
process.once('exit', shutdownWorkers);

const API_ACCESS_TOKEN = process.env.API_ACCESS_TOKEN || '';

async function start() {
  await seedIfEmpty();
  await ensureCaptureStorage();
  const server = http.createServer((req, res) => {
    void handler(req, res).catch((err) => {
      console.error('[api] unhandled request error', err);
      if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error' });
    });
  });
  server.listen(env.port, () => {
    console.log(`[api] listening on http://localhost:${env.port}`);
    console.log(`[api] provider=${env.aiProvider} model=${env.roboflowModelId}/${env.roboflowModelVersion}`);
    // Warm the local plate-recognition models once so live camera scans are responsive.
    warmYolo11PlateDetector();
    warmPaddleOcr();
    // AI testing mode: do not auto-poll cameras to avoid unnecessary API calls.
    // startCameraPolling();
  });
}

void start().catch((err) => {
  console.error('[api] startup failed', err);
  process.exit(1);
});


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

async function requireAuth(req: http.IncomingMessage): Promise<boolean> {
  if (!API_ACCESS_TOKEN) return true; // dev mode if not configured
  const apiKey = req.headers['x-api-key'];
  if (typeof apiKey === 'string' && apiKey.trim() === API_ACCESS_TOKEN) return true;
  const bearer = getBearerToken(req);
  if (bearer === API_ACCESS_TOKEN) return true;
  if (!bearer) return false;
  try {
    await requireAuthProfile(req);
    return true;
  } catch {
    return false;
  }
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
          detectionStorage: {
            provider: 'supabase',
            configured: hasSupabaseDetectionsConfig(),
          },
        },
      });
    }

    // Public mobile self-registration (account + documents created server-side with service role).
    if (method === 'POST' && pathname === '/api/registrations') {
      try {
        const body = await readJsonBody<Record<string, unknown>>(req, 40 * 1024 * 1024);
        const result = await submitRegistration(body);
        return sendJson(res, 201, result);
      } catch (err) {
        if (err instanceof RegistrationError) {
          return sendJson(res, err.status, { error: err.message });
        }
        if (err instanceof Error && err.message === 'Payload too large') {
          return sendJson(res, 413, { error: 'Uploaded images are too large. Please use smaller photos.' });
        }
        if (err instanceof Error && err.message === 'Invalid JSON body') {
          return sendJson(res, 400, { error: 'Invalid request body.' });
        }
        throw err;
      }
    }

    // Mobile vehicle registration plate scan: detect the plate, crop it, and OCR it with the
    // existing YOLO11 + PaddleOCR pipeline. Nothing is persisted until the resident confirms.
    if (method === 'POST' && pathname === '/api/vehicles/recognize-plate') {
      try {
        const body = await readJsonBody<{ imageBase64?: unknown; mimeType?: unknown; scanMode?: unknown }>(req, 15 * 1024 * 1024);
        const result = await recognizeVehiclePlate({
          imageBase64: body.imageBase64,
          scanMode: body.scanMode === true,
        });
        return sendJson(res, 200, result);
      } catch (err) {
        if (err instanceof PlateRecognitionError) {
          return sendJson(res, err.status, { success: false, error: err.message });
        }
        if (err instanceof Error && err.message === 'Payload too large') {
          return sendJson(res, 413, { success: false, error: 'Vehicle photo is too large. Please use a smaller photo.' });
        }
        if (err instanceof Error && err.message === 'Invalid JSON body') {
          return sendJson(res, 400, { success: false, error: 'Invalid request body.' });
        }
        throw err;
      }
    }

    if (pathname.startsWith('/api/') && !(await requireAuth(req))) {
      return sendJson(res, 401, { error: 'Unauthorized' });
    }

    if (await handleVehicleRoutes(req, res, pathname, method, url)) return;
    if (await handleVisitorPassRoutes(req, res, pathname, method, url)) return;

    // Persisted capture images (authenticated; only files referenced by a saved detection row are served).
    const imageMatch = pathname.match(/^\/api\/detections\/([^/]+)\/image\/(frame|vehicle|plate)$/);
    if (imageMatch && method === 'GET') {
      let imageId = '';
      try { imageId = decodeURIComponent(imageMatch[1]); } catch { return notFound(res); }
      const kind = imageMatch[2];
      const event = await getDetectionEvent(imageId);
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
      const models = await listModels();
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
          confidenceThreshold: (await getSetting<any>('detection', { confidenceThreshold: env.confidenceThreshold })).confidenceThreshold,
          sessionDetectionCount: await getSessionDetectionCount(),
        },
      });
    }

    // Settings
    if (method === 'GET' && pathname === '/api/settings/detection') {
      return sendJson(res, 200, await getSetting('detection', { confidenceThreshold: env.confidenceThreshold, duplicateWindowSeconds: env.duplicateWindowSeconds, frameSampleMs: env.cameraFrameSampleMs, autoOpenOnAuthorized: false }));
    }
    if (method === 'PUT' && pathname === '/api/settings/detection') {
      const body = await readJsonBody<any>(req);
      const current = await getSetting<any>('detection', { confidenceThreshold: env.confidenceThreshold, duplicateWindowSeconds: env.duplicateWindowSeconds, frameSampleMs: env.cameraFrameSampleMs, autoOpenOnAuthorized: false });
      const next = {
        confidenceThreshold: typeof body.confidenceThreshold === 'number' ? Math.max(0, Math.min(1, body.confidenceThreshold)) : current.confidenceThreshold,
        duplicateWindowSeconds: typeof body.duplicateWindowSeconds === 'number' ? Math.max(1, Math.floor(body.duplicateWindowSeconds)) : current.duplicateWindowSeconds,
        frameSampleMs: typeof body.frameSampleMs === 'number' ? Math.max(500, Math.floor(body.frameSampleMs)) : current.frameSampleMs,
        autoOpenOnAuthorized: typeof body.autoOpenOnAuthorized === 'boolean' ? body.autoOpenOnAuthorized : current.autoOpenOnAuthorized,
      };
      await setSetting('detection', next);
      return sendJson(res, 200, next);
    }

    // Cameras
    if (method === 'GET' && pathname === '/api/cameras') {
      const camRows = await listCameras();
      const cams = await Promise.all(camRows.map(async (c) => ({ ...c, runtime: (await getCameraRuntimeStatus(c.id)) || null })));
      return sendJson(res, 200, { cameras: cams });
    }
    const camId = parseId(pathname, '/api/cameras/');
    if (camId && method === 'GET' && pathname === `/api/cameras/${encodeURIComponent(camId)}`) {
      const cam = await getCamera(camId);
      if (!cam) return notFound(res);
      return sendJson(res, 200, { ...cam, runtime: (await getCameraRuntimeStatus(camId)) || null });
    }
    if (camId && method === 'PUT' && pathname === `/api/cameras/${encodeURIComponent(camId)}`) {
      const body = await readJsonBody<any>(req);
      const patch: any = { ...(body || {}) };
      const t = String(patch.source_type || '').toLowerCase();
      if (t === 'usb-browser' || t === 'usb') patch.source_url = ''; // no URL required for browser USB camera
      const updated = await updateCamera(camId, patch);
      if (!updated) return notFound(res);
      return sendJson(res, 200, updated);
    }
    if (camId && method === 'GET' && pathname === `/api/cameras/${encodeURIComponent(camId)}/snapshot`) {
      const cam = await getCamera(camId);
      if (!cam) return notFound(res);
      const t = (cam.source_type || '').toLowerCase();
      if (t === 'usb-browser' || t === 'usb') {
        return sendJson(res, 400, { error: 'USB camera is browser-managed. No server-side snapshot is available. Use the browser live feed and /api/detections/analyze.' });
      }
      const { buffer, mimeType } = await captureCameraFrame(camId);
      return sendBuffer(res, 200, buffer, mimeType);
    }
    if (camId && method === 'POST' && pathname === `/api/cameras/${encodeURIComponent(camId)}/detect`) {
      const cam = await getCamera(camId);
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
        sessionDetectionCount: await getSessionDetectionCount(),
      });
    }

    // Detection history is persisted in Supabase; runtime state is separate from saved captures.
    if (method === 'GET' && pathname === '/api/detections') {
      const limit = Number(url.searchParams.get('limit') || '50');
      const cameraId = url.searchParams.get('cameraId') || undefined;
      return sendJson(res, 200, { detections: await listDetectionEvents(limit, cameraId), totalDetections: await getSessionDetectionCount() });
    }
    if ((method === 'DELETE' || method === 'POST') && (pathname === '/api/detections/session' || pathname === '/api/detections/clear')) {
      // Clear only the live preview/tracker state. Saved detection history and image files are kept.
      clearSessionDetections();
      return sendJson(res, 200, { success: true, cleared: true, runtimeCleared: true, totalDetections: await getSessionDetectionCount() });
    }
    if (method === 'POST' && pathname === '/api/detections/delete') {
      const body = await readJsonBody<{ ids?: unknown }>(req);
      const ids = Array.isArray(body?.ids) ? body.ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0) : [];
      if (ids.length === 0) return sendJson(res, 400, { error: 'ids is required' });
      const targets = await listCaptureDeleteTargets(ids);
      const deletedIds = await deleteCaptureEvents(targets.map((t) => t.id));
      const paths = targets.flatMap((t) => [t.snapshotPath, t.vehicleImagePath, t.plateImagePath]);
      const storage = await deleteCaptureImages(paths);
      // Clear runtime tracker state so deleted IDs don't get reused by in-memory passage tracking.
      clearSessionDetections();
      return sendJson(res, 200, { success: true, deletedIds, deletedCount: deletedIds.length, storageDeleted: storage.deleted.length, storageErrors: storage.errors, totalDetections: await getSessionDetectionCount() });
    }
    if ((method === 'POST' || method === 'DELETE') && pathname === '/api/detections/delete-all') {
      const targets = await listAllCaptureDeleteTargets();
      const deletedCount = await deleteAllCaptureEvents();
      const paths = targets.flatMap((t) => [t.snapshotPath, t.vehicleImagePath, t.plateImagePath]);
      const storage = await deleteCaptureImages(paths);
      clearSessionDetections();
      return sendJson(res, 200, { success: true, deletedCount, storageDeleted: storage.deleted.length, storageErrors: storage.errors, totalDetections: await getSessionDetectionCount() });
    }
    if (method === 'POST' && pathname === '/api/detections/analyze') {
      const body = await readJsonBody<any>(req, 12 * 1024 * 1024);
      const cameraId = String(body.cameraId || 'CAM-01');
      const cam = await getCamera(cameraId);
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
        sessionDetectionCount: await getSessionDetectionCount(),
      });
    }
    const detId = parseId(pathname, '/api/detections/');
    if (detId && method === 'GET' && pathname === `/api/detections/${encodeURIComponent(detId)}`) {
      const event = await getDetectionEvent(detId);
      if (!event) return notFound(res);
      return sendJson(res, 200, event);
    }

    // Gates
    if (method === 'GET' && pathname === '/api/gates') {
      const gates = await listGates();
      return sendJson(res, 200, { gates });
    }
    const gateId = parseId(pathname, '/api/gates/');
    if (gateId && method === 'GET' && pathname === `/api/gates/${encodeURIComponent(gateId)}`) {
      const gates = await listGates();
      const gate = gates.find((g: any) => g.id === gateId) || null;
      if (!gate) return notFound(res);
      const events = await listGateEvents(gateId, 20);
      return sendJson(res, 200, { gate, events });
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/evaluate`) {
      const body = await readJsonBody<any>(req);
      const decision = await evaluateGateAction({ gateId, requestedAction: body.action === 'CLOSE' ? 'CLOSE' : 'OPEN', actor: body.actor, source: body.source || 'manual', vehicleAuthorized: Boolean(body.vehicleAuthorized), authorizationReason: body.authorizationReason, detectionEventId: body.detectionEventId });
      return sendJson(res, 200, decision);
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/action`) {
      const body = await readJsonBody<any>(req);
      const decisionInput = { gateId, requestedAction: (body.action === 'CLOSE' ? 'CLOSE' : 'OPEN') as 'OPEN'|'CLOSE', actor: body.actor, source: (body.source || 'manual') as 'ai'|'manual'|'system', vehicleAuthorized: Boolean(body.vehicleAuthorized), authorizationReason: body.authorizationReason, detectionEventId: body.detectionEventId };
      const evaluated = await evaluateGateAction(decisionInput);
      const decision = await applyGateAction(evaluated, decisionInput);
      return sendJson(res, decision.allowed ? 200 : 409, decision);
    }
    if (gateId && method === 'POST' && pathname === `/api/gates/${encodeURIComponent(gateId)}/safety`) {
      const body = await readJsonBody<any>(req);
      const gate = await setGateSafety(gateId, {
        vehiclePresenceDetected: typeof body.vehiclePresenceDetected === 'boolean' ? body.vehiclePresenceDetected : undefined,
        safetySensorStatus: typeof body.safetySensorStatus === 'string' ? body.safetySensorStatus : undefined,
        mode: typeof body.mode === 'string' ? body.mode : undefined,
      });
      if (!gate) return notFound(res);
      return sendJson(res, 200, { gate });
    }
    if (gateId && method === 'GET' && pathname === `/api/gates/${encodeURIComponent(gateId)}/events`) {
      return sendJson(res, 200, { events: await listGateEvents(gateId, Number(url.searchParams.get('limit') || '50')) });
    }

    return notFound(res);
  } catch (e: any) {
    if (e instanceof HttpError) {
      return sendJson(res, e.status, { error: e.message });
    }
    const msg = e?.message || 'Internal server error';
    const status = msg === 'Unauthorized' ? 401 : msg.includes('not configured') ? 400 : msg.includes('not found') ? 404 : 500;
    // Do not leak secrets; errors are normalized.
    return sendJson(res, status, { error: msg });
  }
}

