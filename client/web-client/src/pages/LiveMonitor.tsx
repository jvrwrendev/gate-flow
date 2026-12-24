import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Maximize2, Minimize2, MoreVertical, RefreshCw, VideoOff, WifiOff, ScanSearch, AlertCircle, Play, Square, Cpu, Camera as CameraIcon, Upload, Trash2 } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Dropdown, DropdownItem } from '@/components/ui/Dropdown'
import { Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { cn, formatTime } from '@/lib/utils'
import { detectionApi, type DetectionEvent, type DetectionBox } from '@/services/detectionApi'
import { useDetectionFeed } from '@/hooks/useDetectionFeed'

type CameraRole = 'entrance' | 'exit'
type SourceType = 'usb-browser' | 'http-snapshot' | 'rtsp'
type MonitorCamera = {
  id: string; name: string; location: string; gateId: string; status: string
  sourceUrl: string; sourceType: SourceType; enabled: boolean; runtime: any
}
function roleForCamera(camera: { id: string; name: string } | undefined, index: number): CameraRole {
  if (!camera) return index === 0 ? 'entrance' : 'exit'
  if (camera.id === 'CAM-01' || /entrance/i.test(camera.name)) return 'entrance'
  if (camera.id === 'CAM-02' || /exit/i.test(camera.name)) return 'exit'
  return index === 0 ? 'entrance' : 'exit'
}
function roleLabel(role: CameraRole) { return role === 'entrance' ? 'Entrance Camera' : 'Exit Camera' }
function fmt(iso?: string | null) {
  if (!iso) return '—'
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' })
}
function normalizeSourceType(value: string | undefined): SourceType {
  const v = (value || '').toLowerCase()
  if (v === 'usb' || v === 'usb-browser') return 'usb-browser'
  if (v === 'rtsp') return 'rtsp'
  return 'http-snapshot'
}

export function LiveMonitor() {
  const { data } = useApp()
  const { toast } = useToast()
  const { detections, cameras: apiCameras, health, refresh, sessionDetectionCount, setDetections, setSessionDetectionCount } = useDetectionFeed({ pollMs: 4000, limit: 50 })
  const [now, setNow] = useState(new Date())
  const [activeCameraId, setActiveCameraId] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [frameKeys, setFrameKeys] = useState<Record<string, number>>({})
  const [frameErrors, setFrameErrors] = useState<Record<string, string | null>>({})
  const [fullscreenId, setFullscreenId] = useState<string | null>(null)
  const [intervalMs, setIntervalMs] = useState(1000)
  const [usbDevices, setUsbDevices] = useState<MediaDeviceInfo[]>([])
  const [usbDeviceIds, setUsbDeviceIds] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem('gateguard.usb.deviceIds') || '{}') } catch { return {} }
  })
  const [usbStreams, setUsbStreams] = useState<Record<string, MediaStream>>({})
  const [usbErrors, setUsbErrors] = useState<Record<string, string | null>>({})
  const [detecting, setDetecting] = useState<Record<string, boolean>>({})
  const [frameLoading, setFrameLoading] = useState<Record<string, boolean>>({})
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.6)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [uploadPreview, setUploadPreview] = useState<{ name: string; url: string } | null>(null)
  const [uploadResult, setUploadResult] = useState<DetectionEvent | null>(null)
  const [uploadImgTick, setUploadImgTick] = useState(0)
  const [ocrStatusByCamera, setOcrStatusByCamera] = useState<Record<string, string>>({})
  const [analyzedFrameSizeByCamera, setAnalyzedFrameSizeByCamera] = useState<Record<string, { width: number; height: number }>>({})
  const uploadInputRef = useRef<HTMLInputElement | null>(null)
  const uploadImgRef = useRef<HTMLImageElement | null>(null)
  const uploadContainerRef = useRef<HTMLDivElement | null>(null)
  const containerRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({})
  const imageRefs = useRef<Record<string, HTMLImageElement | null>>({})
  const canvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({})
  const streamRefs = useRef<Record<string, MediaStream>>({})
  const detectTimers = useRef<Record<string, number>>({})
  const analyzing = useRef<Record<string, boolean>>({})
  const detectingRef = useRef<Record<string, boolean>>({})
  const mounted = useRef(true)

  const cameras = useMemo<MonitorCamera[]>(() => {
    if (apiCameras.length) return apiCameras.map(c => ({
      id: c.id, name: c.name, location: c.location, gateId: c.gate_id,
      status: c.last_status || 'Unknown', sourceUrl: c.source_url,
      sourceType: normalizeSourceType(c.source_type), enabled: Boolean(c.enabled), runtime: c.runtime,
    }))
    return data.cameras.map(c => ({
      id: c.id, name: c.name, location: c.location, gateId: c.gateId, status: c.status,
      sourceUrl: '', sourceType: 'http-snapshot' as SourceType, enabled: true, runtime: null,
    }))
  }, [apiCameras, data.cameras])

  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 1000); return () => window.clearInterval(t) }, [])
  useEffect(() => { if (!activeCameraId && cameras[0]) setActiveCameraId(cameras[0].id) }, [activeCameraId, cameras])

  useEffect(() => {
    const onFs = () => {
      const el = document.fullscreenElement
      const found = cameras.find(c => containerRefs.current[c.id] === el)
      setFullscreenId(found?.id ?? null)
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [cameras])

  const enumerateUsb = useCallback(async (): Promise<MediaDeviceInfo[]> => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        if (mounted.current) setUsbDevices([])
        return []
      }
      const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput')
      if (mounted.current) setUsbDevices(devices)
      return devices
    } catch {
      if (mounted.current) setUsbDevices([])
      return []
    }
  }, [])
  useEffect(() => { void enumerateUsb(); navigator.mediaDevices?.addEventListener?.('devicechange', enumerateUsb); return () => navigator.mediaDevices?.removeEventListener?.('devicechange', enumerateUsb) }, [enumerateUsb])

  const setUsbDeviceId = (cameraId: string, deviceId: string) => {
    const next = { ...usbDeviceIds, [cameraId]: deviceId }
    setUsbDeviceIds(next)
    try { localStorage.setItem('gateguard.usb.deviceIds', JSON.stringify(next)) } catch { /* ignore */ }
  }

  const requestUsbPermission = async (cameraId?: string): Promise<MediaDeviceInfo[]> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast('Camera unavailable', 'error', 'Browser does not support camera access. Use localhost or HTTPS.')
      return []
    }
    try {
      // Request once so enumerateDevices() returns labeled cameras; stop the probe immediately.
      const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
      probe.getTracks().forEach(t => t.stop())
      const devices = await enumerateUsb()
      if (cameraId && devices.length && !usbDeviceIds[cameraId]) setUsbDeviceId(cameraId, devices[0].deviceId)
      return devices
    } catch (e: any) {
      const msg = e?.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in browser settings.'
        : e?.name === 'NotFoundError' ? 'No camera detected. Connect a USB camera and try again.'
        : e?.message || 'Unable to access camera.'
      toast('Camera permission error', 'error', msg)
      return []
    }
  }

  const changeUsbDevice = (cameraId: string, deviceId: string) => {
    setUsbDeviceId(cameraId, deviceId)
    // Switching devices invalidates the active stream and any running detector for that camera.
    if (detectTimers.current[cameraId]) { window.clearInterval(detectTimers.current[cameraId]); delete detectTimers.current[cameraId] }
    setDetecting(p => ({ ...p, [cameraId]: false }))
    const active = streamRefs.current[cameraId]
    if (active) { active.getTracks().forEach(t => t.stop()); delete streamRefs.current[cameraId] }
    setUsbStreams(prev => { const next = { ...prev }; delete next[cameraId]; return next })
    setUsbErrors(p => ({ ...p, [cameraId]: null }))
  }

  const assignUsb = async (cameraId: string) => {
    // Persist the source type first: USB cameras intentionally have no source_url.
    try {
      await detectionApi.updateCamera(cameraId, { source_type: 'usb-browser', source_url: '', enabled: 1 })
      await refresh()
    } catch (e: any) { toast('Assignment failed', 'error', e?.message); return }

    let devices = usbDevices
    if (!devices.length || !usbDeviceIds[cameraId]) devices = await requestUsbPermission(cameraId)
    const selectedId = usbDeviceIds[cameraId] || devices[0]?.deviceId || ''
    if (selectedId && !usbDeviceIds[cameraId]) setUsbDeviceId(cameraId, selectedId)

    toast(devices.length ? 'USB camera assigned' : 'USB source enabled', 'success',
      devices.length ? `${cameraId} now uses ${devices.find(d => d.deviceId === selectedId)?.label || 'the selected browser camera'}` : `${cameraId} is set to USB. Connect a camera, then refresh devices.`)
  }

  const assignNetwork = async (cameraId: string, type: SourceType) => {
    try {
      await detectionApi.updateCamera(cameraId, { source_type: type === 'rtsp' ? 'rtsp' : 'http-snapshot', enabled: 1 })
      toast('Camera source updated', 'success', `${cameraId} set to ${type === 'rtsp' ? 'RTSP' : 'HTTP snapshot'}. Set source_url via API.`)
      await refresh()
    } catch (e: any) { toast('Assignment failed', 'error', e?.message) }
  }

  const startUsbStream = async (cameraId: string): Promise<MediaStream | null> => {
    if (streamRefs.current[cameraId]?.active) return streamRefs.current[cameraId]
    if (!navigator.mediaDevices?.getUserMedia) {
      const msg = 'Browser does not support USB camera access (MediaDevices getUserMedia).'
      setUsbErrors(p => ({ ...p, [cameraId]: msg })); toast('Camera unavailable', 'error', msg); return null
    }
    setUsbErrors(p => ({ ...p, [cameraId]: null }))
    const deviceId = usbDeviceIds[cameraId]
    const preferred: MediaStreamConstraints = {
      video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    }
    const fallback: MediaStreamConstraints = { video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }

    let s: MediaStream
    try {
      s = await navigator.mediaDevices.getUserMedia(preferred)
    } catch (e: any) {
      const name = e?.name || ''
      // Saved device IDs can become stale after unplug/replug. Retry with the default camera once.
      if (deviceId && (name === 'NotFoundError' || name === 'OverconstrainedError')) {
        try {
          s = await navigator.mediaDevices.getUserMedia(fallback)
          setUsbDeviceId(cameraId, '')
        } catch (fallbackError: any) {
          const msg = fallbackError?.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in browser settings.'
            : fallbackError?.name === 'NotFoundError' ? 'No USB camera detected. Connect a camera and try again.'
            : fallbackError?.message || 'Unable to start USB camera.'
          setUsbErrors(p => ({ ...p, [cameraId]: msg }))
          toast('Camera unavailable', 'error', msg)
          return null
        }
      } else {
        const msg = name === 'NotAllowedError' ? 'Camera permission denied. Allow camera access in browser settings.'
          : name === 'NotFoundError' ? 'No USB camera detected. Connect a camera and try again.'
          : e?.message || 'Unable to start USB camera.'
        setUsbErrors(p => ({ ...p, [cameraId]: msg }))
        toast('Camera unavailable', 'error', msg)
        return null
      }
    }

    streamRefs.current[cameraId] = s
    setUsbStreams(prev => ({ ...prev, [cameraId]: s }))
    s.getVideoTracks().forEach(track => {
      track.addEventListener('ended', () => {
        if (!mounted.current) return
        detectingRef.current[cameraId] = false
        if (detectTimers.current[cameraId]) { window.clearTimeout(detectTimers.current[cameraId]); delete detectTimers.current[cameraId] }
        setDetecting(p => ({ ...p, [cameraId]: false }))
        setUsbStreams(prev => { const n = { ...prev }; delete n[cameraId]; return n })
        delete streamRefs.current[cameraId]
        setUsbErrors(p => ({ ...p, [cameraId]: 'USB camera disconnected. Reconnect the device and click Start Detection.' }))
      })
    })
    void enumerateUsb()
    return s
  }

  useEffect(() => {
    detectionApi.settings().then((s: any) => {
      if (typeof s?.confidenceThreshold === 'number') setConfidenceThreshold(s.confidenceThreshold)
    }).catch(() => {})
  }, [])

  const scheduleNextDetection = (cameraId: string, delayMs?: number) => {
    if (!detectingRef.current[cameraId] || !mounted.current) return
    if (detectTimers.current[cameraId]) window.clearTimeout(detectTimers.current[cameraId])
    const gap = Math.max(250, delayMs ?? intervalMs)
    detectTimers.current[cameraId] = window.setTimeout(() => {
      void analyzeUsbFrame(cameraId)
    }, gap)
  }

  const analyzeUsbFrame = async (cameraId: string) => {
    if (analyzing.current[cameraId]) return
    const video = videoRefs.current[cameraId]
    const canvas = canvasRefs.current[cameraId]
    if (!video || !canvas || video.readyState < 2) {
      // Camera not ready yet; retry shortly while detection is active.
      scheduleNextDetection(cameraId, 400)
      return
    }
    analyzing.current[cameraId] = true
    setFrameLoading(p => ({ ...p, [cameraId]: true }))
    setOcrStatusByCamera(p => ({ ...p, [cameraId]: 'Processing' }))
    try {
      const sourceW = video.videoWidth || 1280
      const sourceH = video.videoHeight || 720
      const maxW = 960
      const scale = sourceW > maxW ? maxW / sourceW : 1
      const w = Math.max(1, Math.round(sourceW * scale))
      const h = Math.max(1, Math.round(sourceH * scale))
      canvas.width = w; canvas.height = h
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas unavailable')
      ctx.drawImage(video, 0, 0, w, h)
      const dataUrl = canvas.toDataURL('image/jpeg', 0.75)
      const imageBase64 = dataUrl.split(',')[1] || ''
      if (!imageBase64) throw new Error('Failed to capture frame')
      const cam = cameras.find(c => c.id === cameraId)
      // Store the exact frame size sent for detection so overlay mapping uses the same coordinate space.
      setAnalyzedFrameSizeByCamera(p => ({ ...p, [cameraId]: { width: w, height: h } }))
      const res = await detectionApi.analyze({ cameraId, gateId: cam?.gateId, imageBase64, mimeType: 'image/jpeg', source: 'camera', confidenceThreshold })
      if (!mounted.current) return
      setUsbErrors(p => ({ ...p, [cameraId]: null }))
      const ocrStatus = res.plate?.status || res.event?.plate?.status || 'No Plate Found'
      setOcrStatusByCamera(p => ({ ...p, [cameraId]: ocrStatus }))
      if (res.event) {
        const nextEvent = res.event as DetectionEvent
        setDetections(prev => [nextEvent, ...prev.filter(e => e.id !== nextEvent.id)].slice(0, 50))
      }
      const primary = res.event?.primaryClass || res.detections?.[0]?.class
      if (!primary) toast('No vehicle detected', 'info', res.event?.reason || 'No vehicle detected above confidence threshold.')
      // Refresh in background so history stays in sync without delaying the next frame.
      void refresh()
    } catch (e: any) {
      const msg = e?.message || 'Failed to analyze frame'
      if (mounted.current) {
        setUsbErrors(p => ({ ...p, [cameraId]: msg }))
        setOcrStatusByCamera(p => ({ ...p, [cameraId]: 'Recognition Failed' }))
      }
      toast('Detection failed', 'error', msg)
    } finally {
      analyzing.current[cameraId] = false
      if (mounted.current) setFrameLoading(p => ({ ...p, [cameraId]: false }))
      // Adaptive realtime loop: run next frame shortly after completion.
      scheduleNextDetection(cameraId)
    }
  }

  const startDetection = async (cameraId: string) => {
    const stream = await startUsbStream(cameraId)
    if (!stream) return
    detectingRef.current[cameraId] = true
    setDetecting(p => ({ ...p, [cameraId]: true }))
    if (detectTimers.current[cameraId]) window.clearTimeout(detectTimers.current[cameraId])
    void analyzeUsbFrame(cameraId)
    setActiveCameraId(cameraId)
  }

  const stopDetection = (cameraId: string) => {
    detectingRef.current[cameraId] = false
    if (detectTimers.current[cameraId]) { window.clearTimeout(detectTimers.current[cameraId]); delete detectTimers.current[cameraId] }
    setDetecting(p => ({ ...p, [cameraId]: false }))
  }

  // Apply interval changes to detectors that are already running.
  useEffect(() => {
    for (const [cameraId, running] of Object.entries(detecting)) {
      if (!running || !detectingRef.current[cameraId]) continue
      // Next loop iteration will pick up the new interval; restart if idle.
      if (!analyzing.current[cameraId]) scheduleNextDetection(cameraId, Math.max(250, intervalMs))
    }
  }, [intervalMs])

  useEffect(() => () => {
    for (const id of Object.keys(detectingRef.current)) detectingRef.current[id] = false
    for (const t of Object.values(detectTimers.current)) window.clearTimeout(t)
    for (const s of Object.values(streamRefs.current)) s.getTracks().forEach(tr => tr.stop())
  }, [])

  const clearResults = async () => {
    setClearing(true)
    try {
      await detectionApi.clearSession()
      setDetections([])
      setSessionDetectionCount(0)
      setUploadResult(null)
      setOcrStatusByCamera({})
      if (uploadPreview?.url) URL.revokeObjectURL(uploadPreview.url)
      setUploadPreview(null)
      toast('Results cleared', 'success', 'Temporary detection results were cleared.')
      await refresh()
    } catch (e: any) {
      toast('Clear failed', 'error', e?.message || 'Could not clear results')
    } finally {
      setClearing(false)
    }
  }

  const onUploadImage = async (file: File | null) => {
    if (!file) return
    if (!/^image\/(jpeg|jpg|png|webp|bmp)$/i.test(file.type)) {
      toast('Unsupported image', 'error', 'Use JPEG, PNG, WEBP, or BMP.')
      return
    }
    const cameraId = activeCamera?.id || cameras[0]?.id || 'CAM-01'
    const cam = cameras.find(c => c.id === cameraId)
    if (uploadPreview?.url) URL.revokeObjectURL(uploadPreview.url)
    const url = URL.createObjectURL(file)
    setUploadPreview({ name: file.name, url })
    setUploadBusy(true)
    setOcrStatusByCamera(p => ({ ...p, [cameraId]: 'Processing' }))
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onerror = () => reject(new Error('Failed to read image file'))
        reader.onload = () => {
          const result = String(reader.result || '')
          const value = result.split(',')[1] || ''
          if (!value) reject(new Error('Invalid image file'))
          else resolve(value)
        }
        reader.readAsDataURL(file)
      })
      const res = await detectionApi.analyze({
        cameraId,
        gateId: cam?.gateId,
        imageBase64: base64,
        mimeType: file.type || 'image/jpeg',
        source: 'upload',
        confidenceThreshold,
      })
      if (res.event) setUploadResult(res.event)
      const ocrStatus = res.plate?.status || res.event?.plate?.status || 'No Plate Found'
      setOcrStatusByCamera(p => ({ ...p, [cameraId]: ocrStatus }))
      const count = res.totalDetections ?? res.detections?.length ?? 0
      const plateText = res.plate?.plateNumber || res.event?.plate?.plateNumber
      toast(
        count > 0 ? 'Detection completed' : 'No vehicle detected',
        count > 0 ? 'success' : 'info',
        count > 0
          ? `${count} detection(s)${plateText ? ` • Plate: ${plateText}` : ''}`
          : (res.event?.reason || 'The model returned no detections above the confidence threshold.'),
      )
      await refresh()
    } catch (e: any) {
      setOcrStatusByCamera(p => ({ ...p, [cameraId]: 'Recognition Failed' }))
      toast('Upload detection failed', 'error', e?.message || 'Could not analyze image')
    } finally {
      setUploadBusy(false)
      if (uploadInputRef.current) uploadInputRef.current.value = ''
    }
  }

  const saveThreshold = async (value: number) => {
    setConfidenceThreshold(value)
    try { await detectionApi.updateSettings({ confidenceThreshold: value }) } catch { /* keep local value */ }
  }

  const runNetworkDetection = async (cameraId: string) => {
    setBusyId(cameraId)
    try {
      const res = await detectionApi.detectCamera(cameraId)
      const primary = res.event?.primaryClass || res.detections?.[0]?.class
      const confidence = res.event?.confidence ?? res.detections?.[0]?.confidence
      toast('Detection completed', 'success', primary ? `${primary} (${Math.round((confidence || 0) * 100)}%)` : (res.event?.reason || 'No vehicle detected.'))
      setFrameKeys(k => ({ ...k, [cameraId]: Date.now() }))
      await refresh()
      setActiveCameraId(cameraId)
    } catch (e: any) { toast('Detection failed', 'error', e?.message || 'Could not run detection') }
    finally { setBusyId(null) }
  }

  const refreshFrame = (cameraId: string) => {
    setFrameErrors(p => ({ ...p, [cameraId]: null }))
    setFrameKeys(k => ({ ...k, [cameraId]: Date.now() }))
  }

  const toggleFullscreen = async (cameraId: string) => {
    const el = containerRefs.current[cameraId]
    if (!el) return
    try { if (document.fullscreenElement === el) await document.exitFullscreen(); else await el.requestFullscreen() } catch {}
  }

  const latestByCamera = useMemo(() => {
    const m = new Map<string, DetectionEvent>()
    for (const d of detections) if (!m.has(d.cameraId)) m.set(d.cameraId, d)
    return m
  }, [detections])

  const activeCamera = cameras.find(c => c.id === activeCameraId) ?? cameras[0]
  const activeDetection = activeCamera ? latestByCamera.get(activeCamera.id) ?? null : null
  const activeGate = data.gates.find(g => g.id === activeCamera?.gateId)
  const aiConnected = Boolean(health?.ok && health?.ai?.ok)

  const combinedHistory = useMemo(() => detections.slice(0, 10).map(log => {
    const cam = cameras.find(c => c.id === log.cameraId)
    const idx = cam ? cameras.findIndex(c => c.id === cam.id) : 0
    return { log, camera: cam, role: roleForCamera(cam, idx) }
  }), [detections, cameras])

  return (
    <div className="space-y-5">
      <PageHeader
        title="Live Monitoring"
        description="Entrance and exit camera monitoring with real AI vehicle detection (RF-DETR). Supports browser USB cameras, HTTP snapshots, RTSP, and image upload testing."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              <Cpu className="h-4 w-4 text-slate-400" />Interval
              <input type="number" min={1000} max={60000} step={500} value={intervalMs} onChange={e => setIntervalMs(Math.max(1000, Number(e.target.value) || 3000))} className="w-20 rounded border border-slate-200 px-2 py-1 text-sm text-slate-900" aria-label="Inference interval in milliseconds" />
              ms
            </label>
            <label className="flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
              Confidence
              <input type="number" min={0} max={100} step={5} value={Math.round(confidenceThreshold * 100)} onChange={e => void saveThreshold(Math.max(0, Math.min(1, (Number(e.target.value) || 0) / 100)))} className="w-16 rounded border border-slate-200 px-2 py-1 text-sm text-slate-900" aria-label="Confidence threshold percent" />
              %
            </label>
            <input ref={uploadInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/bmp" className="hidden" onChange={e => void onUploadImage(e.target.files?.[0] || null)} />
            <Button variant="outline" onClick={() => uploadInputRef.current?.click()} disabled={uploadBusy}><Upload className="h-4 w-4" />{uploadBusy ? 'Analyzing...' : 'Upload Image'}</Button>
            <Button variant="outline" onClick={() => void clearResults()} disabled={clearing}><Trash2 className="h-4 w-4" />{clearing ? 'Clearing...' : 'Clear Results'}</Button>
            <Button variant="outline" onClick={() => { refresh(); cameras.forEach(c => refreshFrame(c.id)); }}><RefreshCw className="h-4 w-4" />Refresh</Button>
          </div>
        }
      />

      <div className="grid gap-4 xl:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Current Date</p><p className="mt-1 text-sm font-semibold text-slate-900">{now.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
        <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Current Time</p><p className="mt-1 font-mono text-sm font-semibold text-slate-900">{formatTime(now.toISOString())}</p></div>
        <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Assigned Gate</p><p className="mt-1 text-sm font-semibold text-slate-900">{activeGate?.name || 'Unassigned'}</p><p className="mt-0.5 text-xs text-slate-500">{activeCamera?.name || 'No active camera'}</p></div>
        <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">AI Model Status</p><p className={cn('mt-1 text-sm font-semibold', aiConnected ? 'text-emerald-700' : 'text-amber-700')}>{aiConnected ? 'Connected' : 'Not connected'}</p><p className="mt-0.5 truncate text-xs text-slate-500">{health?.ai?.detail || 'Backend not reachable'}</p></div>
        <div className="rounded-lg border border-slate-200 bg-white p-4"><p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Session Detections</p><p className="mt-1 text-sm font-semibold text-slate-900">{sessionDetectionCount}</p><p className="mt-0.5 text-xs text-slate-500">Temporary testing memory only</p></div>
      </div>

      {uploadPreview && (
        <Card>
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Uploaded Image Test</CardTitle>
                <p className="mt-1 text-xs text-slate-500">{uploadPreview.name} · analyzed with current confidence threshold ({Math.round(confidenceThreshold * 100)}%)</p>
              </div>
              <Badge variant={uploadResult?.boxes?.length ? 'success' : 'secondary'}>{uploadResult?.boxes?.length ?? 0} detection(s)</Badge>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
            <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
              <div ref={uploadContainerRef} className="relative aspect-video min-h-[260px] w-full">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img ref={uploadImgRef} src={uploadPreview.url} alt={uploadPreview.name} className="h-full w-full object-contain bg-slate-950" onLoad={() => setUploadImgTick(t => t + 1)} />
                {(uploadResult?.boxes?.length || uploadResult?.plate?.boxes?.length) ? (
                  <div className="pointer-events-none absolute inset-0 z-10">
                    {(uploadResult?.boxes || []).map((b, i) => <DetectionBoxOverlay key={`v-${i}`} box={b} img={uploadImgRef.current} container={uploadContainerRef.current} tick={uploadImgTick} />)}
                    {(uploadResult?.plate?.boxes || []).map((b, i) => <DetectionBoxOverlay key={`p-${i}`} box={{ classLabel: b.label || 'Plate', confidence: b.confidence || 0, x: b.x, y: b.y, width: b.width, height: b.height }} img={uploadImgRef.current} container={uploadContainerRef.current} tick={uploadImgTick} color="sky" />)}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="space-y-3">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle Detection</p>
                <p className="mt-1 text-sm font-medium text-slate-900">{uploadResult?.reason || (uploadBusy ? 'Analyzing uploaded image...' : 'Run an upload to see results.')}</p>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">License Plate OCR</p>
                <p className="mt-1 text-sm font-medium text-slate-900">
                  {uploadBusy ? 'Processing...' : (uploadResult?.plate?.status || 'No Plate Found')}
                </p>
                <p className="mt-1 text-sm text-slate-700">Plate Number: <span className="font-mono font-semibold text-slate-900">{uploadResult?.plate?.plateNumber || '—'}</span></p>
                <p className="mt-1 text-xs text-slate-500">Detection Confidence: {uploadResult?.plate?.detectionConfidence != null ? `${Math.round(uploadResult.plate.detectionConfidence * 100)}%` : (uploadResult?.plate?.boxes?.[0]?.confidence != null ? `${Math.round(uploadResult.plate.boxes[0].confidence * 100)}%` : '—')}</p>
                <p className="mt-1 text-xs text-slate-500">OCR Confidence: {(uploadResult?.plate?.ocrConfidence ?? uploadResult?.plate?.confidence) != null ? `${Math.round(((uploadResult?.plate?.ocrConfidence ?? uploadResult?.plate?.confidence) as number) * 100)}%` : '—'}</p>
                {uploadResult?.plate?.croppedImage && (
                  <div className="mt-3">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cropped Plate</p>
                    <img src={uploadResult.plate.croppedImage} alt="Cropped license plate" className="mt-2 h-20 w-auto rounded border border-slate-200 bg-white object-contain" />
                  </div>
                )}
                {uploadResult?.plate?.error && <p className="mt-2 text-xs text-rose-700">{uploadResult.plate.error}</p>}
              </div>
              <div className="space-y-2">
                {(uploadResult?.boxes || []).length === 0 && !uploadBusy && <p className="text-sm text-slate-500">No vehicle detections above threshold.</p>}
                {(uploadResult?.boxes || []).map((b, i) => (
                  <div key={i} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2 text-sm">
                    <span className="font-medium text-slate-900">{b.classLabel}</span>
                    <span className="font-mono text-slate-700">{Math.round(b.confidence * 100)}%</span>
                  </div>
                ))}
                {(uploadResult?.plate?.boxes || []).length > 0 && <p className="pt-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Plate Bounding Box</p>}
                {(uploadResult?.plate?.boxes || []).map((b, i) => (
                  <div key={`p-${i}`} className="flex items-center justify-between rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
                    <span className="font-medium text-emerald-900">{b.label || 'License Plate'}</span>
                    <span className="font-mono text-emerald-800">{Math.round((b.confidence || 0) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {cameras.length === 0 ? (
        <Card><CardContent className="py-12 text-center text-sm text-slate-500">No cameras available for live monitoring.</CardContent></Card>
      ) : (
      <div className="grid gap-4 lg:grid-cols-2">
        {cameras.map((cam, idx) => {
          const role = roleForCamera(cam, idx)
          const detection = latestByCamera.get(cam.id)
          const isUsb = cam.sourceType === 'usb-browser'
          const stream = usbStreams[cam.id]
          const isOnline = isUsb ? Boolean(stream?.active) : cam.status === 'Online' || Boolean(cam.runtime?.connected)
          const hasSource = isUsb || Boolean(cam.sourceUrl)
          const frameError = isUsb ? usbErrors[cam.id] : frameErrors[cam.id]
          const frameSrc = hasSource && !isUsb ? detectionApi.snapshotUrl(cam.id, frameKeys[cam.id] || 0) : ''
          const usbOptions = [{ value: '', label: usbDevices.length ? 'Select USB camera' : 'No USB camera detected' }, ...usbDevices.map((d, i) => ({ value: d.deviceId, label: d.label || `USB Camera ${i + 1}` }))]

          return (
            <Card key={cam.id} className={cn('overflow-hidden', activeCameraId === cam.id && 'ring-1 ring-blue-200')} onClick={() => setActiveCameraId(cam.id)}>
              <CardHeader className="gap-3 border-b border-slate-100 pb-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle className="text-base">{roleLabel(role)}</CardTitle>
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600">{cam.id}</span>
                    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide', isOnline ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-100 text-slate-600')}>
                      <span className={cn('h-1.5 w-1.5 rounded-full', isOnline ? 'bg-emerald-500' : 'bg-slate-400')} />{isOnline ? 'Online' : 'Offline'}
                    </span>
                    <span className="rounded-full border border-blue-100 bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">{isUsb ? 'USB' : cam.sourceType === 'rtsp' ? 'RTSP' : 'HTTP'}</span>
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-500">{cam.name} · {cam.location}</p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                  {isUsb ? (
                    detecting[cam.id] ? (
                      <Button variant="destructive" size="sm" onClick={() => stopDetection(cam.id)}><Square className="h-4 w-4" />Stop Detection</Button>
                    ) : (
                      <Button size="sm" onClick={() => void startDetection(cam.id)}><Play className="h-4 w-4" />Start Detection</Button>
                    )
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => void runNetworkDetection(cam.id)} disabled={busyId === cam.id}>
                      <ScanSearch className="h-4 w-4" />{busyId === cam.id ? 'Running...' : 'Detect'}
                    </Button>
                  )}
                  <Dropdown
                    trigger={
                      <Button variant="outline" size="icon" aria-label={`More actions for ${cam.name}`} title="More actions">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    }
                  >
                    <DropdownItem onSelect={() => refreshFrame(cam.id)}><RefreshCw className="h-4 w-4" />Refresh Feed</DropdownItem>
                    <DropdownItem onSelect={() => void toggleFullscreen(cam.id)}>
                      {fullscreenId === cam.id ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                      {fullscreenId === cam.id ? 'Exit Fullscreen' : 'Fullscreen'}
                    </DropdownItem>
                  </Dropdown>
                </div>
              </CardHeader>
              <CardContent className="p-2 sm:p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 px-1">
                  <div className="w-[170px]">
                    <Select aria-label={`Source type for ${cam.id}`} value={cam.sourceType} onChange={e => { const v = e.target.value as SourceType; if (v === 'usb-browser') void assignUsb(cam.id); else void assignNetwork(cam.id, v) }}
                      options={[{ value: 'usb-browser', label: 'USB Camera (browser)' }, { value: 'http-snapshot', label: 'HTTP Snapshot' }, { value: 'rtsp', label: 'RTSP Stream' }]} />
                  </div>
                  {isUsb && (
                    <>
                      <div className="min-w-[200px] flex-1">
                        <Select aria-label={`USB camera for ${cam.id}`} value={usbDeviceIds[cam.id] || ''} onChange={e => changeUsbDevice(cam.id, e.target.value)} options={usbOptions} />
                      </div>
                      <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); void requestUsbPermission(cam.id) }}><CameraIcon className="h-4 w-4" />Refresh devices</Button>
                      <Button size="sm" onClick={(e) => { e.stopPropagation(); void assignUsb(cam.id) }}>Assign</Button>
                    </>
                  )}
                </div>
                <div ref={el => { containerRefs.current[cam.id] = el }} className={cn('relative overflow-hidden rounded-xl border border-slate-200 bg-slate-950', fullscreenId === cam.id && 'h-screen w-screen rounded-none border-0')}>
                  <div className={cn('relative w-full bg-slate-950', fullscreenId === cam.id ? 'h-full' : 'aspect-video min-h-[260px] sm:min-h-[320px]')}>
                    {isUsb ? (
                      stream ? (
                        <>
                          <video ref={el => { videoRefs.current[cam.id] = el; if (el && el.srcObject !== stream) el.srcObject = stream }} autoPlay playsInline muted className="h-full w-full bg-slate-950 object-contain" />
                          <canvas ref={el => { canvasRefs.current[cam.id] = el }} className="hidden" />
                          {frameLoading[cam.id] && <div className="absolute right-3 top-16 rounded bg-black/60 px-2 py-1 text-[10px] text-white"><RefreshCw className="mr-1 inline h-3 w-3 animate-spin" />Analyzing</div>}
                        </>
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
                          <div className="max-w-sm">
                            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><CameraIcon className="h-5 w-5" /></div>
                            <p className="text-sm font-semibold text-slate-100">USB camera not started</p>
                            <p className="mt-1 text-xs leading-5 text-slate-400">Select a connected USB camera, assign it to {cam.id}, then click Start Detection.</p>
                          </div>
                        </div>
                      )
                    ) : hasSource ? (
                      <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img ref={el => { imageRefs.current[cam.id] = el }} src={frameSrc} alt={cam.name} className="h-full w-full object-contain bg-slate-950"
                          onError={() => setFrameErrors(p => ({ ...p, [cam.id]: 'Unable to load camera snapshot. Check source URL and backend.' }))}
                          onLoad={() => setFrameErrors(p => ({ ...p, [cam.id]: null }))} />
                      </>
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center px-6 text-center">
                        <div className="max-w-sm">
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><VideoOff className="h-5 w-5" /></div>
                          <p className="text-sm font-semibold text-slate-100">No camera source configured</p>
                          <p className="mt-1 text-xs leading-5 text-slate-400">Select USB Camera above, or configure an RTSP/HTTP snapshot URL for {cam.id} in backend camera settings.</p>
                        </div>
                      </div>
                    )}

                    {frameError && (
                      <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 px-6 text-center">
                        <div className="max-w-sm">
                          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-slate-300"><WifiOff className="h-5 w-5" /></div>
                          <p className="text-sm font-semibold text-slate-100">Camera error</p>
                          <p className="mt-1 text-xs leading-5 text-slate-400">{frameError}</p>
                        </div>
                      </div>
                    )}

                    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-3 p-3">
                      <div className="rounded-lg bg-black/55 px-3 py-2 text-white backdrop-blur-sm"><p className="text-xs font-semibold">{cam.name}</p><p className="text-[11px] text-slate-200/90">{cam.location}</p></div>
                      <div className="rounded-lg bg-black/55 px-3 py-2 text-right text-white backdrop-blur-sm"><p className="font-mono text-[11px]">{formatTime(now.toISOString())}</p></div>
                    </div>

                    {/* Real detection overlay for USB and network cameras */}
                    {(detection?.boxes?.length || detection?.plate?.boxes?.length) ? (
                      <div className="pointer-events-none absolute inset-0 z-10">
                        {(detection?.boxes || []).map((b, i) => (
                          <DetectionBoxOverlay
                            key={`v-${i}`}
                            box={b}
                            container={containerRefs.current[cam.id]}
                            media={cam.sourceType === 'usb-browser' ? videoRefs.current[cam.id] : null}
                            img={cam.sourceType !== 'usb-browser' ? imageRefs.current[cam.id] : null}
                            sourceSize={cam.sourceType === 'usb-browser' ? analyzedFrameSizeByCamera[cam.id] : undefined}
                          />
                        ))}
                        {(detection?.plate?.boxes || []).map((b, i) => (
                          <DetectionBoxOverlay
                            key={`p-${i}`}
                            box={{ classLabel: b.label || 'Plate', confidence: b.confidence || 0, x: b.x, y: b.y, width: b.width, height: b.height }}
                            container={containerRefs.current[cam.id]}
                            media={cam.sourceType === 'usb-browser' ? videoRefs.current[cam.id] : null}
                            img={cam.sourceType !== 'usb-browser' ? imageRefs.current[cam.id] : null}
                            sourceSize={cam.sourceType === 'usb-browser' ? analyzedFrameSizeByCamera[cam.id] : undefined}
                            color="sky"
                          />
                        ))}
                      </div>
                    ) : null}

                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 p-3">
                      <div className="ml-auto max-w-[360px] rounded-lg border border-white/10 bg-black/60 p-3 text-white backdrop-blur-sm">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-300">Latest Detection</p>
                        {detection ? (
                          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                            <div><p className="text-[10px] uppercase tracking-wide text-slate-400">Vehicle</p><p className="mt-0.5 font-medium text-slate-100">{detection.primaryClass || 'Unknown'}</p></div>
                            <div><p className="text-[10px] uppercase tracking-wide text-slate-400">Confidence</p><p className="mt-0.5 font-mono font-semibold text-slate-100">{detection.confidence != null ? `${Math.round(detection.confidence * 100)}%` : '—'}</p></div>
                            <div><p className="text-[10px] uppercase tracking-wide text-slate-400">Plate</p><p className="mt-0.5 font-mono font-semibold text-slate-100">{detection.plate?.plateNumber || '—'}</p></div>
                            <div><p className="text-[10px] uppercase tracking-wide text-slate-400">OCR Status</p><p className="mt-0.5 text-slate-100">{detection.plate?.status || ocrStatusByCamera[cam.id] || 'No Plate Found'}</p></div>
                          </div>
                        ) : <p className="mt-2 text-[11px] text-slate-400">No detection yet.</p>}
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>
      )}

      <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader className="border-b border-slate-100 pb-4"><CardTitle className="text-base">Recent Detection History</CardTitle></CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-3">Time</th><th className="px-4 py-3">Camera</th><th className="px-4 py-3">Vehicle</th><th className="px-4 py-3">Plate</th><th className="px-4 py-3">OCR</th><th className="px-4 py-3">Confidence</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {combinedHistory.length === 0 ? <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500">No detection results in this testing session.</td></tr> : combinedHistory.map(({ log, camera, role }) => (
                    <tr key={log.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-slate-600">{fmt(log.timestamp)}</td>
                      <td className="px-4 py-3"><div className="font-medium text-slate-900">{roleLabel(role)}</div><div className="text-xs text-slate-500">{camera?.name || log.cameraId}</div></td>
                      <td className="px-4 py-3 text-slate-700">{log.primaryClass || '—'}</td>
                      <td className="px-4 py-3 font-mono text-slate-800">{log.plate?.plateNumber || '—'}</td>
                      <td className="px-4 py-3"><Badge variant={log.plate?.status === 'Text Recognized' ? 'success' : log.plate?.status === 'Recognition Failed' ? 'destructive' : 'secondary'}>{log.plate?.status || 'No Plate Found'}</Badge></td>
                      <td className="px-4 py-3 font-mono text-slate-700">{log.confidence != null ? `${Math.round(log.confidence * 100)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-slate-100 pb-4"><CardTitle className="text-base">Detection Details</CardTitle></CardHeader>
          <CardContent className="space-y-4 p-4">
            {!aiConnected && <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><div><p className="font-medium">AI backend not fully connected</p><p className="mt-0.5">{health?.ai?.detail || 'Start the API server and configure ROBOFLOW_API_KEY.'}</p></div></div>}
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Selected Camera</p><p className="mt-1 font-medium text-slate-900">{activeCamera?.name || '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Camera Source</p><p className="mt-1 font-medium text-slate-900">{activeCamera ? roleLabel(roleForCamera(activeCamera, cameras.findIndex(c => c.id === activeCamera.id))) : '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle Type</p><p className="mt-1 font-medium text-slate-900">{activeDetection?.primaryClass || '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vehicle Confidence</p><p className="mt-1 font-mono font-medium text-slate-900">{activeDetection?.confidence != null ? `${Math.round(activeDetection.confidence * 100)}%` : '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Plate Number</p><p className="mt-1 font-mono font-medium text-slate-900">{activeDetection?.plate?.plateNumber || '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Plate Detection Confidence</p><p className="mt-1 font-mono font-medium text-slate-900">{(activeDetection?.plate?.detectionConfidence ?? activeDetection?.plate?.boxes?.[0]?.confidence) != null ? `${Math.round((((activeDetection?.plate?.detectionConfidence ?? activeDetection?.plate?.boxes?.[0]?.confidence) as number)) * 100)}%` : '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">OCR Confidence</p><p className="mt-1 font-mono font-medium text-slate-900">{(activeDetection?.plate?.ocrConfidence ?? activeDetection?.plate?.confidence) != null ? `${Math.round((((activeDetection?.plate?.ocrConfidence ?? activeDetection?.plate?.confidence) as number)) * 100)}%` : '—'}</p></div>
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">OCR Status</p><p className="mt-1"><Badge variant={activeDetection?.plate?.status === 'Text Recognized' ? 'success' : activeDetection?.plate?.status === 'Recognition Failed' ? 'destructive' : 'secondary'}>{activeDetection?.plate?.status || (activeCamera ? ocrStatusByCamera[activeCamera.id] || 'No Plate Found' : 'No Plate Found')}</Badge></p></div>
              {activeDetection?.plate?.croppedImage && <div className="col-span-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Cropped Plate</p><img src={activeDetection.plate.croppedImage} alt="Cropped license plate" className="mt-2 h-20 w-auto rounded border border-slate-200 bg-white object-contain" /></div>}
              <div><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Timestamp</p><p className="mt-1 font-medium text-slate-900">{fmt(activeDetection?.timestamp)}</p></div>
              <div className="col-span-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Result</p><p className="mt-1 text-sm text-slate-700">{activeDetection?.reason || 'No real detection result selected.'}</p></div>
              {activeDetection?.plate?.error && <div className="col-span-2"><p className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">OCR Error</p><p className="mt-1 text-sm text-rose-700">{activeDetection.plate.error}</p></div>}
            </div>
            <p className="text-[11px] leading-5 text-slate-500">Testing mode: detection results are kept only in memory and are cleared on refresh/restart. Gate opening still requires authorization and safety sensor checks.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

type OverlayRect = { left: number; top: number; width: number; height: number }
type SourceSize = { width: number; height: number }

// Maps a detection box from source-image coordinates into the rendered media box.
// Supports object-contain letterboxing so overlays align with the visible video/image.
function mapBoxToRenderedRect(args: {
  box: { x: number; y: number; width: number; height: number }
  sourceWidth: number
  sourceHeight: number
  containerWidth: number
  containerHeight: number
  objectFit?: 'contain' | 'cover'
}): OverlayRect | null {
  const { box, sourceWidth, sourceHeight, containerWidth, containerHeight, objectFit = 'contain' } = args
  if (box.width <= 0 || box.height <= 0) return null
  if (sourceWidth <= 0 || sourceHeight <= 0 || containerWidth <= 0 || containerHeight <= 0) return null

  const scale = objectFit === 'cover'
    ? Math.max(containerWidth / sourceWidth, containerHeight / sourceHeight)
    : Math.min(containerWidth / sourceWidth, containerHeight / sourceHeight)

  const displayWidth = sourceWidth * scale
  const displayHeight = sourceHeight * scale
  const offsetX = (containerWidth - displayWidth) / 2
  const offsetY = (containerHeight - displayHeight) / 2

  return {
    left: offsetX + (box.x / sourceWidth) * displayWidth,
    top: offsetY + (box.y / sourceHeight) * displayHeight,
    width: (box.width / sourceWidth) * displayWidth,
    height: (box.height / sourceHeight) * displayHeight,
  }
}

function useElementRect(element: HTMLElement | null) {
  const [rect, setRect] = useState({ width: 0, height: 0 })

  useEffect(() => {
    if (!element) {
      setRect({ width: 0, height: 0 })
      return
    }

    const update = () => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      setRect(prev => (prev.width === next.width && prev.height === next.height ? prev : next))
    }

    update()
    const observer = new ResizeObserver(() => update())
    observer.observe(element)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [element])

  return rect
}

function DetectionBoxOverlay({
  box,
  container,
  media,
  img,
  sourceSize,
  color = 'emerald',
  tick,
}: {
  box: DetectionBox
  container: HTMLDivElement | null
  media?: HTMLVideoElement | null
  img?: HTMLImageElement | null
  sourceSize?: SourceSize
  color?: 'emerald' | 'sky'
  tick?: number
}) {
  const containerRect = useElementRect(container)
  const [mediaSize, setMediaSize] = useState<SourceSize>({ width: 0, height: 0 })

  useEffect(() => {
    const video = media ?? null
    const image = img ?? null

    const read = () => {
      if (video) {
        setMediaSize({ width: video.videoWidth || 0, height: video.videoHeight || 0 })
        return
      }
      if (image) {
        setMediaSize({ width: image.naturalWidth || 0, height: image.naturalHeight || 0 })
        return
      }
      setMediaSize({ width: 0, height: 0 })
    }

    read()
    video?.addEventListener('loadedmetadata', read)
    video?.addEventListener('resize', read)
    image?.addEventListener('load', read)
    return () => {
      video?.removeEventListener('loadedmetadata', read)
      video?.removeEventListener('resize', read)
      image?.removeEventListener('load', read)
    }
  }, [media, img, tick])

  // Prefer the exact analyzed frame size (USB downscaled capture) to avoid source-space mismatch.
  const resolvedSource = sourceSize?.width && sourceSize?.height ? sourceSize : mediaSize
  const rect = mapBoxToRenderedRect({
    box,
    sourceWidth: resolvedSource.width,
    sourceHeight: resolvedSource.height,
    containerWidth: containerRect.width,
    containerHeight: containerRect.height,
    objectFit: 'contain',
  })

  if (!rect) return null

  // Quick debug for alignment checks. Remove after verification if noisy.
  if (typeof window !== 'undefined' && (window as any).__GATEGUARD_DEBUG_BOXES__) {
    console.debug('[GateGuard bbox]', {
      label: box.classLabel,
      raw: { x: box.x, y: box.y, width: box.width, height: box.height },
      source: resolvedSource,
      container: containerRect,
      rendered: rect,
    })
  }

  const border = color === 'sky' ? 'border-sky-400/90' : 'border-emerald-400/90'
  const text = color === 'sky' ? 'text-sky-200' : 'text-emerald-200'
  return (
    <div className={cn('absolute rounded-sm border-2', border)} style={{ left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` }}>
      <span className={cn('absolute -top-6 left-0 whitespace-nowrap rounded bg-black/70 px-2 py-0.5 text-[10px] font-semibold', text)}>{box.classLabel} {Math.round(box.confidence * 100)}%</span>
    </div>
  )
}
