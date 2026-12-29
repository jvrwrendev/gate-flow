import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download, Search, RefreshCw, Trash2 } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { CaptureImage } from '@/components/shared/CaptureImage'
import { Checkbox } from '@/components/ui/Checkbox'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { downloadCSV } from '@/lib/utils'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'

export function RecognitionLogs() {
  const navigate = useNavigate()
  const { data } = useApp(); const { toast } = useToast()
  const [items, setItems] = useState<DetectionEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [decision, setDecision] = useState(''); const [gate, setGate] = useState(''); const [from, setFrom] = useState(''); const [to, setTo] = useState('')
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  const [confirmSelectedOpen, setConfirmSelectedOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const load = async () => {
    setLoading(true)
    try {
      const res = await detectionApi.detections({ limit: 500 })
      const list = res.detections || []
      setItems(list)
      setSelectedIds((prev) => {
        const existing = new Set(list.map((d) => d.id))
        return new Set(Array.from(prev).filter((id) => existing.has(id)))
      })
    } catch (e: any) {
      toast('Could not load detection logs', 'error', e?.message || 'API error')
      setItems([])
    } finally { setLoading(false) }
  }

  useEffect(() => { void load() }, [])

  const filtered = useMemo(() => items.filter((d) => {
    const q = search.toLowerCase()
    const matches = !q || [d.plateNumber, d.id, d.cameraName, d.cameraId, d.vehicleType, d.vehicleColor].some(v => String(v || '').toLowerCase().includes(q))
    const mt = !type || (d.vehicleType || '').toLowerCase() === type.toLowerCase()
    const md = !decision || d.decision === decision
    const mg = !gate || d.gateId === gate
    const t = new Date(d.timestamp).getTime()
    const mf = !from || t >= new Date(from).getTime()
    const mto = !to || t <= new Date(`${to}T23:59:59`).getTime()
    return matches && mt && md && mg && mf && mto
  }), [items, search, type, decision, gate, from, to])

  const allFilteredSelected = filtered.length > 0 && filtered.every((d) => selectedIds.has(d.id))
  const someFilteredSelected = filtered.some((d) => selectedIds.has(d.id))

  const toggleOne = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id); else next.delete(id)
      return next
    })
  }

  const toggleAllFiltered = (checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const d of filtered) {
        if (checked) next.add(d.id); else next.delete(d.id)
      }
      return next
    })
  }

  const deleteSelected = async () => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return
    setDeleting(true)
    try {
      const res = await detectionApi.deleteDetections(ids)
      toast('Logs deleted', 'success', `${res.deletedCount} log${res.deletedCount === 1 ? '' : 's'} removed.`)
      if (res.storageErrors && res.storageErrors.length > 0) {
        toast('Some images could not be removed', 'info', res.storageErrors[0])
      }
      setSelectedIds(new Set())
      await load()
    } catch (e: any) {
      toast('Delete failed', 'error', e?.message || 'API error')
    } finally {
      setDeleting(false)
      setConfirmSelectedOpen(false)
    }
  }

  const deleteAll = async () => {
    setDeleting(true)
    try {
      const res = await detectionApi.deleteAllDetections()
      toast('All logs deleted', 'success', `${res.deletedCount} log${res.deletedCount === 1 ? '' : 's'} removed.`)
      if (res.storageErrors && res.storageErrors.length > 0) {
        toast('Some images could not be removed', 'info', res.storageErrors[0])
      }
      setSelectedIds(new Set())
      await load()
    } catch (e: any) {
      toast('Delete failed', 'error', e?.message || 'API error')
    } finally {
      setDeleting(false)
      setConfirmAllOpen(false)
    }
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Recognition Logs" description="Review OCR capture history from live camera frames, including plate text, confidence, and detection evidence."
        actions={<div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" onClick={() => void load()} disabled={loading || deleting}><RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
          <Button variant="outline" disabled={deleting || selectedIds.size === 0} onClick={() => setConfirmSelectedOpen(true)}><Trash2 className="mr-2 h-4 w-4" />Delete selected ({selectedIds.size})</Button>
          <Button variant="destructive" disabled={deleting || items.length === 0} onClick={() => setConfirmAllOpen(true)}><Trash2 className="mr-2 h-4 w-4" />Delete all</Button>
          <Button variant="outline" onClick={() => downloadCSV('recognition-logs.csv', filtered.map(d => ({ timestamp: d.timestamp, plate: d.plateNumber || '', camera: d.cameraName || d.cameraId, vehicle: d.vehicleType || '', color: d.vehicleColor || '', decision: d.decision, confidence: d.confidence ?? '', ocrConfidence: d.ocrConfidence ?? '' })))}><Download className="mr-2 h-4 w-4" />Export CSV</Button>
        </div>} />

      <Card><CardContent className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="xl:col-span-2 relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input className="pl-9" placeholder="Search plate, event, camera..." value={search} onChange={e => setSearch(e.target.value)} /></div>
          <Select value={type} onChange={e => setType(e.target.value)}><option value="">All vehicle types</option><option value="car">Car</option><option value="truck">Truck</option><option value="bus">Bus</option><option value="motorcycle">Motorcycle</option></Select>
          <Select value={decision} onChange={e => setDecision(e.target.value)}><option value="">All decisions</option><option value="recognized">Recognized</option><option value="detected">Detected</option><option value="unreadable">Unreadable</option><option value="no_plate">No plate</option><option value="duplicate">Duplicate</option><option value="error">Error</option></Select>
          <Select value={gate} onChange={e => setGate(e.target.value)}><option value="">All gates</option>{data.gates.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}</Select>
          <div className="grid grid-cols-2 gap-2"><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-slate-500">
          <span>{filtered.length} result{filtered.length === 1 ? '' : 's'} shown</span>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <Checkbox
              checked={allFilteredSelected ? true : (someFilteredSelected ? 'indeterminate' : false)}
              onCheckedChange={(v) => toggleAllFiltered(v === true)}
              aria-label="Select all shown logs"
            />
            <span>Select all shown</span>
          </label>
        </div>
      </CardContent></Card>

      <DataTable
        data={filtered}
        loading={loading}
        pageSize={8}
        onRowClick={(item) => navigate(`/ai/logs/${item.id}`)}
        columns={[
          { key: 'select', header: '', className: 'w-10', render: (d) => (
            <div onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
              <Checkbox checked={selectedIds.has(d.id)} onCheckedChange={(v) => toggleOne(d.id, v === true)} aria-label={`Select log ${d.id}`} />
            </div>
          ) },
          { key: 'plate', header: 'Plate Image', render: (d) => <CaptureImage src={d.plateImageUrl || detectionApi.imageUrl(d.id, 'plate')} alt={`Plate ${d.plateNumber || d.id}`} className="h-12 w-20 rounded border border-slate-200 object-cover bg-slate-100" fallbackText="No plate" /> },
          { key: 'plateNumber', header: 'Plate Number', sortable: true, render: (d) => <span className="font-semibold text-slate-900">{d.plateNumber || 'UNREADABLE'}</span> },
          { key: 'camera', header: 'Camera', render: (d) => <div><p className="font-medium text-slate-800">{d.cameraName || d.cameraId}</p><p className="text-xs text-slate-500">{d.direction || '—'}</p></div> },
          { key: 'vehicleType', header: 'Vehicle Type', render: (d) => <span className="capitalize">{d.vehicleType || 'unknown'}</span> },
          { key: 'vehicleColor', header: 'Color', render: (d) => d.vehicleColor || '—' },
          { key: 'timestamp', header: 'Timestamp', sortable: true, render: (d) => new Date(d.timestamp).toLocaleString() },
          { key: 'decision', header: 'Decision', render: (d) => <Badge variant={d.decision === 'recognized' ? 'success' : d.decision === 'detected' ? 'blue' : d.decision === 'duplicate' ? 'secondary' : d.decision === 'error' ? 'destructive' : 'warning'} className="capitalize">{d.decision.replace('_', ' ')}</Badge> },
          { key: 'confidence', header: 'Confidence', sortable: true, render: (d) => d.confidence != null ? `${Math.round(d.confidence * 100)}%` : '—', value: (d) => d.confidence ?? -1 },
        ]}
      />

      <ConfirmDialog
        open={confirmSelectedOpen}
        onOpenChange={setConfirmSelectedOpen}
        title="Delete selected logs?"
        description={`This will permanently delete ${selectedIds.size} selected recognition log${selectedIds.size === 1 ? '' : 's'} and their stored capture images. This cannot be undone.`}
        confirmLabel={deleting ? 'Deleting...' : 'Delete selected'}
        destructive
        onConfirm={() => { if (!deleting) void deleteSelected() }}
      />
      <ConfirmDialog
        open={confirmAllOpen}
        onOpenChange={setConfirmAllOpen}
        title="Delete all recognition logs?"
        description={`This will permanently delete all ${items.length} recognition log${items.length === 1 ? '' : 's'} and their stored capture images. This cannot be undone.`}
        confirmLabel={deleting ? 'Deleting...' : 'Delete all'}
        destructive
        onConfirm={() => { if (!deleting) void deleteAll() }}
      />
    </div>
  )
}
