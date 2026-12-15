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
import { downloadCSV } from '@/lib/utils'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'

const CLASS_OPTIONS = ['Bus','Car','Jeepney','Motorcycle','Tricycle','Truck','Van']

export function RecognitionLogs() {
  const navigate = useNavigate()
  const { data } = useApp(); const { toast } = useToast()
  const [items, setItems] = useState<DetectionEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [decision, setDecision] = useState(''); const [gate, setGate] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const res = await detectionApi.detections({ limit: 200 })
      setItems(res.detections || [])
    } catch (e: any) {
      toast('Failed to load detections', 'error', e?.message || 'Backend not reachable')
      setItems([])
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  const filtered = useMemo(() => items.filter(l => {
    const ts = new Date(l.timestamp)
    const hay = `${l.primaryClass || ''} ${l.cameraId} ${l.gateId} ${l.decision} ${l.reason}`.toLowerCase()
    return (!search || hay.includes(search.toLowerCase())) && (!type || (l.primaryClass || '') === type) && (!decision || l.decision === decision) && (!gate || l.gateId === gate) && (!from || ts >= new Date(from)) && (!to || ts <= new Date(to + 'T23:59:59'))
  }), [items, search, type, decision, gate, from, to])

  const cameraName = (id: string) => data.cameras.find(c => c.id === id)?.name || id
  const gateName = (id: string) => data.gates.find(g => g.id === id)?.name || id
  const exportCsv = () => { downloadCSV('detection-events.csv', filtered.map(l => ({ timestamp: l.timestamp, vehicle_class: l.primaryClass || '', confidence_pct: l.confidence != null ? Math.round(l.confidence*100) : '', camera: cameraName(l.cameraId), gate: gateName(l.gateId), decision: l.decision, reason: l.reason, model: `${l.modelId}/${l.modelVersion}`, provider: l.provider }))); toast('CSV exported','success',`${filtered.length} records`) }

  return <div className="space-y-5">
    <PageHeader title="Recognition Logs" description="Real AI vehicle detection events from the backend (Roboflow). Plate/color are not provided by this model." actions={<div className="flex gap-2"><Button variant="outline" onClick={load}><RefreshCw className={cnLoading(loading)} />Refresh</Button><Button variant="outline" onClick={exportCsv}><Download className="h-4 w-4" />Export CSV</Button></div>} />
    <Card><CardContent className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search class/reason..." className="pl-9" /></div>
        <Select value={type} onChange={e=>setType(e.target.value)} options={[{value:'',label:'All vehicle classes'},...CLASS_OPTIONS.map(v=>({value:v,label:v}))]} />
        <Select value={decision} onChange={e=>setDecision(e.target.value)} options={[{value:'',label:'All decisions'},{value:'DETECTED',label:'Detected'},{value:'DETECTED_DUPLICATE',label:'Duplicate (suppressed)'},{value:'NO_VEHICLE',label:'No vehicle'}]} />
        <Select value={gate} onChange={e=>setGate(e.target.value)} options={[{value:'',label:'All gates'},...data.gates.map(g=>({value:g.id,label:g.name}))]} />
        <Input type="date" value={from} onChange={e=>setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={e=>setTo(e.target.value)} />
      </div>
      <DataTable data={filtered} onRowClick={r=>navigate(`/ai/logs/${r.id}`)} columns={[
        { key:'timestamp', header:'Timestamp', render:l=>new Date(l.timestamp).toLocaleString('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'}), value:l=>l.timestamp },
        { key:'class', header:'Vehicle Class', render:l=><span className="font-medium">{l.primaryClass || '—'}</span>, value:l=>l.primaryClass || '' },
        { key:'confidence', header:'Confidence', render:l=> l.confidence != null ? `${Math.round(l.confidence*100)}%` : '—', value:l=>l.confidence ?? -1 },
        { key:'camera', header:'Camera', render:l=>cameraName(l.cameraId), value:l=>l.cameraId },
        { key:'gate', header:'Gate', render:l=>gateName(l.gateId), value:l=>l.gateId },
        { key:'model', header:'Model', render:l=><span className="text-xs text-slate-600">{l.modelId}</span>, value:l=>l.modelId },
        { key:'decision', header:'Decision', render:l=><Badge variant={l.decision==='DETECTED'?'success':l.decision==='DETECTED_DUPLICATE'?'warning':'secondary'}>{l.decision}</Badge> },
      ]} />
      {!loading && items.length === 0 && <p className="text-xs text-slate-500">No detection events found. Start the API server, configure a camera source, and run detection.</p>}
    </CardContent></Card>
  </div>
}
function cnLoading(loading:boolean){ return `h-4 w-4 ${loading ? 'animate-spin' : ''}` }
