import { useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2, RefreshCw, VideoOff, WifiOff, AlertCircle } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Select } from '@/components/ui/Field'
import { cn } from '@/lib/utils'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'
import { useDetectionFeed } from '@/hooks/useDetectionFeed'

function formatDateTime(value: Date) {
  return value.toLocaleString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
}
function formatIso(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
}

function statusTone(connected: boolean) {
  return connected
    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
    : 'border-slate-200 bg-slate-100 text-slate-600'
}
function isUsbSource(sourceType?: string) {
  const value = (sourceType || '').toLowerCase()
  return value === 'usb' || value === 'usb-browser'
}

export function LiveCameraMonitor() {
  const { data } = useApp()
  const { detections, cameras: apiCameras, health } = useDetectionFeed({ pollMs: 4000, limit: 30 })
  const [cameraId, setCameraId] = useState('')
  const [now, setNow] = useState(new Date())
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [frameSrc, setFrameSrc] = useState<string>('')
  const [frameError, setFrameError] = useState<string | null>(null)
  const [frameLoaded, setFrameLoaded] = useState(false)
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const imgRef = useRef<HTMLImageElement | null>(null)

  const cameras = useMemo(() => {
    // Prefer backend camera records; fall back to mock cameras for display.
    if (apiCameras.length) return apiCameras.map(c => ({
      id: c.id, name: c.name, location: c.location, gateId: c.gate_id, status: c.last_status || 'Unknown',
      sourceType: c.source_type, sourceUrl: c.source_url, enabled: Boolean(c.enabled), runtime: c.runtime,
    }))
    return data.cameras.map(c => ({ id: c.id, name: c.name, location: c.location, gateId: c.gateId, status: c.status, sourceType: '', sourceUrl: '', enabled: true, runtime: null as any }))
  }, [apiCameras, data.cameras])

  useEffect(() => {
    if (!cameraId && cameras[0]) setCameraId(cameras[0].id)
    else if (cameraId && !cameras.some(c => c.id === cameraId)) setCameraId(cameras[0]?.id ?? '')
  }, [cameraId, cameras])

  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(t) }, [])
  useEffect(() => {
    const onFs = () => setIsFullscreen(document.fullscreenElement === containerRef.current)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  const camera = useMemo(() => cameras.find(c => c.id === cameraId) ?? cameras[0], [cameras, cameraId])

  const latestDetection = useMemo<DetectionEvent | null>(() => {
    if (!camera) return null
    return detections.find(d => d.cameraId === camera.id) ?? null
  }, [detections, camera])

  const aiConnected = Boolean(health?.ok && health?.ai?.ok)
  const cameraConnected = Boolean(camera?.runtime?.connected) || camera?.status === 'Online'
  const usbManaged = isUsbSource(camera?.sourceType)
  const hasSource = usbManaged || Boolean(camera?.sourceUrl)

  const loadFrame = async (reason: 'auto' | 'manual' = 'auto') => {
    if (!camera || usbManaged) return
    if (reason === 'manual') setIsRefreshing(true)
    setFrameError(null)
    setFrameLoaded(false)
    try {
      // Use backend snapshot endpoint (proxies/captures actual source). Bust cache.
      setFrameSrc(detectionApi.snapshotUrl(camera.id, Date.now()))
    } finally {
      if (reason === 'manual') window.setTimeout(() => setIsRefreshing(false), 400)
    }
  }

  useEffect(() => { void loadFrame('auto') }, [camera?.id])
  useEffect(() => {
    if (!camera?.id || usbManaged || !hasSource) return
    const t = window.setInterval(() => { void loadFrame('auto') }, 5000)
    return () => window.clearInterval(t)
  }, [camera?.id, hasSource, usbManaged])

  const toggleFullscreen = async () => {
    const el = containerRef.current
    if (!el) return
    try {
      if (document.fullscreenElement === el) await document.exitFullscreen()
      else if (el.requestFullscreen) await el.requestFullscreen()
    } catch { /* ignore */ }
  }

  // For object-detection boxes (pixel coords), scale to displayed image.
  const renderBoxes = () => {
    if (!latestDetection?.boxes?.length || !imgRef.current) return null
    const img = imgRef.current
    const nw = img.naturalWidth || imgSize?.w || 0
    const nh = img.naturalHeight || imgSize?.h || 0
    if (!nw || !nh) return null
    return latestDetection.boxes.filter(b => b.width > 0 && b.height > 0).map((b, i) => {
      const left = (b.x / nw) * 100
      const top = (b.y / nh) * 100
      const width = (b.width / nw) * 100
      const height = (b.height / nh) * 100
      return (
        <div key={i} className="absolute rounded-sm border-2 border-emerald-400/90" style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }}>
          <span className="absolute -top-6 left-0 whitespace-nowrap rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
            {b.classLabel} {Math.round(b.confidence * 100)}%
          </span>
        </div>
      )
    })
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="gap-4 border-b border-slate-100 pb-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="text-base sm:text-lg">Live Camera Monitoring</CardTitle>
            <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide', statusTone(cameraConnected))}>
              <span className={cn('h-1.5 w-1.5 rounded-full', cameraConnected ? 'bg-emerald-500' : 'bg-slate-400')} />
              {cameraConnected ? 'Camera Online' : 'Camera Offline'}
            </span>
            <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide', statusTone(aiConnected))}>
              <span className={cn('h-1.5 w-1.5 rounded-full', aiConnected ? 'bg-emerald-500' : 'bg-slate-400')} />
              {aiConnected ? 'AI Connected' : 'AI Not Connected'}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">{camera ? `${camera.name} · ${camera.location}` : 'No camera available'}</p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
          <div className="w-full sm:w-[260px]">
            <Select aria-label="Select camera" value={camera?.id ?? ''} onChange={e => { setCameraId(e.target.value); setFrameError(null) }}
              options={cameras.length ? cameras.map(c => ({ value: c.id, label: `${c.name} (${c.id})` })) : [{ value: '', label: 'No cameras available' }]} disabled={!cameras.length} />
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={() => loadFrame('manual')} aria-label="Refresh camera feed" title="Refresh feed" disabled={isRefreshing}>
              <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} />
            </Button>
            <Button variant="outline" size="icon" onClick={toggleFullscreen} aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-2 sm:p-3">
        <div ref={containerRef} className={cn('relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950', isFullscreen && 'h-screen w-screen rounded-none border-0')}>
          <div className={cn('relative w-full bg-slate-950', isFullscreen ? 'h-full' : 'aspect-video min-h-[280px] sm:min-h-[360px] xl:min-h-[420px]')}>
            {usbManaged ? (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950 px-6 text-center">
                <div className="max-w-sm">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><VideoOff className="h-5 w-5" /></div>
                  <p className="text-sm font-semibold text-slate-100">USB camera managed in Live Monitor</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">Open the Live Monitor page to select the USB device, start detection, and view the browser camera feed with AI overlays. No RTSP/HTTP source URL is required.</p>
                </div>
              </div>
            ) : hasSource ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  ref={imgRef}
                  src={frameSrc}
                  alt={camera?.name || 'Camera feed'}
                  className={cn('h-full w-full object-contain bg-slate-950', !frameLoaded && 'opacity-0')}
                  onLoad={(e) => { setFrameLoaded(true); setFrameError(null); const t = e.currentTarget; setImgSize({ w: t.naturalWidth, h: t.naturalHeight }); }}
                  onError={() => { setFrameLoaded(false); setFrameError('Unable to load camera snapshot. Check camera source URL / backend connection.'); }}
                />
                {!frameLoaded && !frameError && (
                  <div className="absolute inset-0 flex items-center justify-center text-slate-300 text-sm">
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading camera frame...
                  </div>
                )}
              </>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950 px-6 text-center">
                <div className="max-w-sm">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><VideoOff className="h-5 w-5" /></div>
                  <p className="text-sm font-semibold text-slate-100">No camera source configured</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">Set the camera RTSP/HTTP snapshot URL in the backend camera settings to enable live frames and AI detection.</p>
                </div>
              </div>
            )}

            {frameError && !usbManaged && hasSource && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 px-6 text-center">
                <div className="max-w-sm">
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><WifiOff className="h-5 w-5" /></div>
                  <p className="text-sm font-semibold text-slate-100">Camera connection error</p>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{frameError}</p>
                  <Button variant="outline" size="sm" className="mt-4 border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800 hover:text-white" onClick={() => loadFrame('manual')}>Retry</Button>
                </div>
              </div>
            )}

            {/* Top overlay */}
            <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3 sm:p-4">
              <div className="max-w-[70%] rounded-lg bg-black/55 px-3 py-2 text-white backdrop-blur-sm">
                <p className="truncate text-xs font-semibold sm:text-sm">{camera?.name || 'Camera'}</p>
                <p className="truncate text-[11px] text-slate-200/90">{camera?.location || 'Unknown location'}</p>
              </div>
              <div className="rounded-lg bg-black/55 px-3 py-2 text-right text-white backdrop-blur-sm">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-300">Live Date/Time</p>
                <p className="mt-0.5 font-mono text-[11px] sm:text-xs">{formatDateTime(now)}</p>
              </div>
            </div>

            {/* Real detection boxes */}
            {frameLoaded && !frameError && (
              <div className="pointer-events-none absolute inset-0 z-10">
                <div className="absolute inset-0">{renderBoxes()}</div>
              </div>
            )}

            {/* Detection info panel */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3 sm:p-4">
              <div className="ml-auto max-w-full rounded-lg border border-white/10 bg-black/60 p-3 text-white backdrop-blur-sm sm:max-w-[380px]">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">AI Vehicle Detection</p>
                  {latestDetection ? (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-200">
                      {latestDetection.decision === 'DETECTED_DUPLICATE' ? 'Duplicate' : latestDetection.decision === 'DETECTED' ? 'Detected' : latestDetection.decision}
                    </span>
                  ) : (
                    <span className="rounded-full border border-slate-400/30 bg-slate-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-300">No detection</span>
                  )}
                </div>
                {latestDetection ? (
                  <>
                    <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Vehicle</p>
                        <p className="mt-0.5 font-medium text-slate-100">{latestDetection.primaryClass || 'Unknown'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Confidence</p>
                        <p className="mt-0.5 font-mono font-semibold text-slate-100">{latestDetection.confidence != null ? `${Math.round(latestDetection.confidence * 100)}%` : '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-slate-400">Timestamp</p>
                        <p className="mt-0.5 font-medium text-slate-100">{formatIso(latestDetection.timestamp)}</p>
                      </div>
                    </div>
                    <p className="mt-2 text-[10px] leading-4 text-slate-400">{latestDetection.reason}</p>
                  </>
                ) : (
                  <p className="mt-2 text-[11px] leading-5 text-slate-400">
                    {hasSource ? 'No AI detection event yet. Run camera detection or wait for the next sampled frame.' : 'Configure a camera source and connect the AI backend to receive real detections.'}
                  </p>
                )}
                {!aiConnected && (
                  <div className="mt-2 flex items-start gap-1.5 text-[10px] text-amber-200/90">
                    <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>AI backend/model not connected. Check API server, API key, and model settings.</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-slate-500">
            <span>Model: {health?.ai?.detail ? String(health.ai.detail) : 'Not connected'}</span>
            <span>Camera status: {camera?.status || 'Unknown'}</span>
            <span>Last frame: {formatIso(camera?.runtime?.last_frame_at || null)}</span>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
