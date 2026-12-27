import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Search, RefreshCw } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { CaptureImage } from '@/components/shared/CaptureImage'
import { downloadCSV } from '@/lib/utils'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'

export function RecognitionLogs() {
  const navigate = useNavigate()
  const { data } = useApp(); const { toast } = useToast()
  const [items, setItems] = useState<DetectionEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [decision, setDecision] = useState(''); const [gate, setGate] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const res = await detectionApi.detections({ limit: 500 })
      setItems(res.detections || [])
    } catch (e: any) {
      toast('Failed to load detections', 'error', e?.message || 'Backend not reachable')
      setItems([])
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  const classOptions = useMemo(() => Array.from(new Set(items.map(i => i.vehicleType || i.primaryClass).filter(Boolean) as string[])).sort(), [items])

  const filtered = useMemo(() => items.filter(l => {
    const ts = new Date(l.timestamp)
    const hay = `${l.vehicleType || l.primaryClass || ''} ${l.cameraId} ${l.cameraName || ''} ${l.plateNumber || l.plate?.plateNumber || ''} ${l.ocrStatus || l.plate?.status || ''} ${l.gateId} ${l.decision} ${l.reason}`.toLowerCase()
    return (!search || hay.includes(search.toLowerCase())) && (!type || (l.vehicleType || l.primaryClass || '') === type) && (!decision || l.decision === decision) && (!gate || l.gateId === gate) && (!from || ts >= new Date(from)) && (!to || ts <= new Date(to + 'T23:59:59'))
  }), [items, search, type, decision, gate, from, to])

  const cameraName = (log: DetectionEvent) => log.cameraName || data.cameras.find(c => c.id === log.cameraId)?.name || log.cameraId
  const gateName = (id?: string | null) => id ? (data.gates.find(g => g.id === id)?.name || id) : '—'
  const exportCsv = () => {
    downloadCSV('detection-captures.csv', filtered.map(l => ({
      timestamp: l.timestamp,
      camera_id: l.cameraId,
      camera_name: cameraName(l),
      direction: l.direction || '',
      gate: gateName(l.gateId),
      vehicle_type: l.vehicleType || l.primaryClass || '',
      vehicle_color: l.vehicleColor || '',
      vehicle_confidence_pct: l.confidence != null ? Math.round(l.confidence * 100) : '',
      plate_number: l.plateNumber || l.plate?.plateNumber || '',
      plate_detection_confidence_pct: (l.plateDetectionConfidence ?? l.plate?.detectionConfidence) != null ? Math.round(Number(l.plateDetectionConfidence ?? l.plate?.detectionConfidence) * 100) : '',
      ocr_confidence_pct: (l.ocrConfidence ?? l.plate?.ocrConfidence) != null ? Math.round(Number(l.ocrConfidence ?? l.plate?.ocrConfidence) * 100) : '',
      ocr_status: l.ocrStatus || l.plate?.status || '',
      capture_status: l.captureStatus || '',
      track_id: l.trackId || '',
      vehicle_image: l.vehicleImageUrl || '',
      plate_image: l.plateImageUrl || '',
      model: `${l.modelId}/${l.modelVersion}`,
      provider: l.provider,
    })))
    toast('CSV exported', 'success', `${filtered.length} records`)
  }

  return <div className="space-y-5">
    <PageHeader title="Recognition Logs" description="Persisted vehicle and plate captures saved automatically in Supabase, including vehicle and plate images." actions={<div className="flex gap-2"><Button variant="outline" onClick={load}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button><Button variant="outline" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button></div>} />
    <Card><CardContent className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search plate/camera/class..." className="pl-9" /></div>
        <Select value={type} onChange={e=>setType(e.target.value)} options={[{value:'',label:'All detected classes'},...classOptions.map(v=>({value:v,label:v}))]} />
        <Select value={decision} onChange={e=>setDecision(e.target.value)} options={[{value:'',label:'All decisions'},{value:'DETECTED',label:'Detected'},{value:'NO_VEHICLE',label:'No vehicle'}]} />
        <Select value={gate} onChange={e=>setGate(e.target.value)} options={[{value:'',label:'All gates'},...data.gates.map(g=>({value:g.id,label:g.name}))]} />
        <Input type="date" value={from} onChange={e=>setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={e=>setTo(e.target.value)} />
      </div>
      <DataTable data={filtered} loading={loading} pageSize={10} onRowClick={r=>navigate(`/ai/logs/${r.id}`)} emptyTitle="No saved captures yet" emptyDescription="Use Live Monitoring or upload an image to create the first persisted vehicle capture." columns={[
        { key:'timestamp', header:'Timestamp', render:l=>new Date(l.timestamp).toLocaleString('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}), value:l=>l.timestamp },
        { key:'camera', header:'Camera', render:l=><div><p className="font-medium text-slate-900">{cameraName(l)}</p><p className="text-xs text-slate-500">{l.cameraId} · {l.direction || 'ENTRY'}</p></div>, value:l=>cameraName(l) },
        { key:'vehicle', header:'Vehicle', render:l=><span className="font-medium">{l.vehicleType || l.primaryClass || '—'}</span>, value:l=>l.vehicleType || l.primaryClass || '' },
        { key:'plate', header:'Plate Number', render:l=><span className="font-mono font-semibold text-slate-900">{l.plateNumber || l.plate?.plateNumber || '—'}</span>, value:l=>l.plateNumber || l.plate?.plateNumber || '' },
        { key:'ocr', header:'OCR Status', render:l=>{ const status = l.ocrStatus || l.plate?.status || 'No Plate Found'; return <Badge variant={status==='Text Recognized' ? 'success' : status==='Recognition Failed' ? 'destructive' : 'secondary'}>{status}</Badge> }, value:l=>l.ocrStatus || l.plate?.status || '' },
        { key:'confidence', header:'Confidence', render:l=>{ const ocrConf = l.ocrConfidence ?? l.plate?.ocrConfidence ?? l.plate?.confidence; return <div><p className="font-mono text-slate-800">{l.confidence != null ? `${Math.round(l.confidence * 100)}%` : '—'}</p><p className="text-[10px] text-slate-500">OCR {ocrConf != null ? `${Math.round(Number(ocrConf) * 100)}%` : '—'}</p></div> }, value:l=>l.confidence ?? -1 },
        { key:'vehicleImage', header:'Vehicle Image', sortable:false, render:l=><CaptureImage src={l.vehicleImageUrl || l.frameImageUrl} alt="Captured vehicle" className="h-14 w-24 rounded border border-slate-200 bg-slate-950 object-cover" placeholderClassName="h-14 w-24" fallbackText="No image" /> },
        { key:'plateImage', header:'Plate Image', sortable:false, render:l=><CaptureImage src={l.plateImageUrl || l.plate?.croppedImage} alt="Captured plate" className="h-14 w-24 rounded border border-slate-200 bg-slate-950 object-contain" placeholderClassName="h-14 w-24" fallbackText="No plate" /> },
      ]} />
      {!loading && items.length === 0 && <p className="text-xs text-slate-500">No saved detection history yet. Use Live Monitor to upload an image or start camera detection.</p>}
    </CardContent></Card>
  </div>
}
