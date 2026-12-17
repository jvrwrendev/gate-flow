import { useCallback, useEffect, useMemo, useState } from 'react';
import { detectionApi, type DetectionEvent, type CameraRuntime } from '@/services/detectionApi';

export function useDetectionFeed(opts?: { cameraId?: string; pollMs?: number; limit?: number }) {
  const pollMs = opts?.pollMs ?? 3000;
  const limit = opts?.limit ?? 20;
  const [detections, setDetections] = useState<DetectionEvent[]>([]);
  const [cameras, setCameras] = useState<CameraRuntime[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionDetectionCount, setSessionDetectionCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const [h, cams, dets] = await Promise.all([
        detectionApi.health().catch((e) => ({ ok: false, error: e?.message || String(e) })),
        detectionApi.cameras().catch(() => ({ cameras: [] as CameraRuntime[] })),
        detectionApi.detections({ limit, cameraId: opts?.cameraId }).catch(() => ({ detections: [] as DetectionEvent[], totalDetections: 0 })),
      ]);
      setHealth(h);
      setCameras((cams as any).cameras || []);
      setDetections((dets as any).detections || []);
      setSessionDetectionCount(Number((dets as any).totalDetections || 0));
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Failed to load detection feed');
    } finally {
      setLoading(false);
    }
  }, [limit, opts?.cameraId]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const t = window.setInterval(refresh, pollMs);
    return () => window.clearInterval(t);
  }, [refresh, pollMs]);

  const latestByCamera = useMemo(() => {
    const map = new Map<string, DetectionEvent>();
    for (const d of detections) {
      if (!map.has(d.cameraId)) map.set(d.cameraId, d);
    }
    return map;
  }, [detections]);

  return { detections, cameras, health, error, loading, refresh, latestByCamera, sessionDetectionCount, setDetections, setSessionDetectionCount };
}
