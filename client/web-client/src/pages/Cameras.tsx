import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Edit, Eye, MoreVertical, Plus, Search, Trash2, Wifi, WifiOff } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog'
import { Field, Input, Select } from '@/components/ui/Field'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { CameraPlaceholder } from '@/components/shared/VehicleImage'
import { PageHeader } from '@/components/shared/PageHeader'
import { detectionApi } from '@/services/detectionApi'
import { usePermissions } from '@/hooks/usePermissions'
import type { Camera as CameraType } from '@/types'

const SOURCE_TYPES = ['http-snapshot', 'rtsp', 'usb-browser']

const schema = z.object({
  name: z.string().min(2, 'Name is required'),
  location: z.string().min(2, 'Location is required'),
  gateId: z.string().min(1, 'Assigned gate is required'),
  sourceType: z.string().min(1, 'Source type is required'),
  sourceUrl: z.string(),
  enabled: z.enum(['true', 'false']),
})

type V = z.infer<typeof schema>

function formatLastConnection(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function Cameras() {
  const navigate = useNavigate()
  const { data, audit, refreshInfrastructure, infrastructureLoading } = useApp()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('cameras:manage')
  const [search, setSearch] = useState('')
  const [modal, setModal] = useState<'edit' | null>(null)
  const [selected, setSelected] = useState<CameraType | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const form = useForm<V>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', location: '', gateId: '', sourceType: 'http-snapshot', sourceUrl: '', enabled: 'true' },
  })

  const filtered = useMemo(() => data.cameras.filter(c => {
    const q = search.trim().toLowerCase()
    return !q || c.name.toLowerCase().includes(q) || c.location.toLowerCase().includes(q) || c.sourceType.toLowerCase().includes(q) || c.sourceUrl.toLowerCase().includes(q)
  }), [data.cameras, search])

  const showAddUnavailable = () => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage cameras.')
      return
    }
    toast('Not available in this client', 'info', 'The backend API does not expose camera creation. Update the configured API camera records instead.')
  }

  const showDeleteUnavailable = () => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage cameras.')
      return
    }
    toast('Not available in this client', 'info', 'The backend API does not expose camera deletion.')
  }

  const openEdit = (c: CameraType) => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage cameras.')
      return
    }
    setSelected(c)
    form.reset({
      name: c.name,
      location: c.location,
      gateId: c.gateId,
      sourceType: c.sourceType || 'http-snapshot',
      sourceUrl: c.sourceUrl || '',
      enabled: c.enabled ? 'true' : 'false',
    })
    setModal('edit')
  }

  const onSubmit = async (values: V) => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage cameras.')
      return
    }
    if (!selected) return
    if (values.sourceType !== 'usb-browser' && !values.sourceUrl.trim()) {
      form.setError('sourceUrl', { message: 'Source URL is required for this source type.' })
      return
    }
    try {
      await detectionApi.updateCamera(selected.id, {
        name: values.name.trim(),
        location: values.location.trim(),
        gate_id: values.gateId,
        source_type: values.sourceType,
        source_url: values.sourceType === 'usb-browser' ? '' : values.sourceUrl.trim(),
        enabled: values.enabled === 'true' ? 1 : 0,
      })
      await refreshInfrastructure()
      audit('Updated camera', 'Camera Management', values.name.trim(), 'Success', selected.id)
      toast('Camera updated', 'success', values.name.trim())
      setModal(null)
    } catch (error: any) {
      toast('Camera update failed', 'error', error?.message || 'Unable to update the camera.')
    }
  }

  const toggleEnabled = async (camera: CameraType) => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage cameras.')
      return
    }
    setBusyId(camera.id)
    try {
      await detectionApi.updateCamera(camera.id, { enabled: camera.enabled ? 0 : 1 })
      await refreshInfrastructure()
      const action = !camera.enabled ? 'Enabled camera' : 'Disabled camera'
      audit(action, 'Camera Management', camera.name, 'Success', camera.id)
      toast(!camera.enabled ? 'Camera enabled' : 'Camera disabled', 'success', camera.name)
    } catch (error: any) {
      toast('Camera update failed', 'error', error?.message || 'Unable to update the camera.')
    } finally {
      setBusyId(null)
    }
  }

  const sourceTypeOptions = Array.from(new Set([...SOURCE_TYPES, ...(selected?.sourceType ? [selected.sourceType] : [])]))
    .map(value => ({ value, label: value }))

  return (
    <div className="space-y-5">
      <PageHeader
        title="Camera Management"
        description="View camera records from the backend API and update their connection settings."
        actions={<Button onClick={showAddUnavailable} disabled={!canManage} title={canManage ? undefined : 'Requires cameras:manage permission.'}><Plus className="h-4 w-4" />Add Camera</Button>}
      />

      {data.cameras.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {data.cameras.map(c => (
            <Card key={c.id}>
              <CardContent className="p-4">
                <CameraPlaceholder title={c.name} online={c.status === 'Online'} />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">{c.name}</p>
                    <p className="truncate text-xs text-slate-500">{c.sourceType || 'No source type'}{c.sourceUrl ? ` · ${c.sourceUrl}` : ''}</p>
                  </div>
                  <Badge value={c.status} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardContent className="space-y-4">
          <div className="relative max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search cameras..." className="pl-9" />
          </div>
          <DataTable
            data={filtered}
            loading={infrastructureLoading}
            onRowClick={c => navigate(`/cameras/${c.id}`)}
            emptyTitle="No cameras found"
            emptyDescription="Add camera records to the API or adjust your search."
            columns={[
              { key: 'name', header: 'Camera', render: c => <div><p className="font-medium text-slate-900">{c.name}</p><p className="text-xs text-slate-500">{c.id}</p></div>, value: c => c.name },
              { key: 'location', header: 'Location', render: c => c.location || '—', value: c => c.location },
              { key: 'source', header: 'Source Type', render: c => c.sourceType || '—', value: c => c.sourceType },
              { key: 'gate', header: 'Gate', render: c => c.gateId || '—', value: c => c.gateId },
              { key: 'enabled', header: 'Enabled', render: c => <Badge value={c.enabled ? 'Active' : 'Inactive'} />, value: c => (c.enabled ? 'Active' : 'Inactive') },
              { key: 'status', header: 'Status', render: c => <Badge value={c.status} />, value: c => c.status },
              { key: 'last', header: 'Last Connection', render: c => formatLastConnection(c.lastConnection), value: c => c.lastConnection },
              {
                key: 'actions',
                header: 'Actions',
                sortable: false,
                render: c => (
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <Button size="sm" variant="outline" disabled={!canManage} title={canManage ? undefined : 'Requires cameras:manage permission.'} onClick={() => openEdit(c)}>
                      <Edit className="h-3.5 w-3.5" />Edit
                    </Button>
                    <Dropdown
                      trigger={
                        <Button size="icon" variant="ghost" aria-label={`More actions for ${c.name}`} title="More actions">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      }
                    >
                      <DropdownItem onSelect={() => navigate(`/cameras/${c.id}`)}>
                        <Eye className="h-4 w-4" />View Details
                      </DropdownItem>
                      <DropdownSeparator />
                      <DropdownItem disabled={!canManage || busyId === c.id} title={canManage ? undefined : 'Requires cameras:manage permission.'} onSelect={() => void toggleEnabled(c)}>
                        {c.enabled ? <WifiOff className="h-4 w-4" /> : <Wifi className="h-4 w-4" />}
                        {c.enabled ? 'Disable Camera' : 'Enable Camera'}
                      </DropdownItem>
                      <DropdownItem disabled={!canManage} title={canManage ? 'Camera deletion is not supported by the backend API.' : 'Requires cameras:manage permission.'} onSelect={showDeleteUnavailable}>
                        <Trash2 className="h-4 w-4" />Delete Camera
                      </DropdownItem>
                    </Dropdown>
                  </div>
                ),
              },
            ]}
          />
        </CardContent>
      </Card>

      <Dialog open={modal === 'edit'} onOpenChange={(open) => !open && setModal(null)}>
        <DialogContent title="Edit Camera" description={selected?.id}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 p-6">
            <Field label="Camera Name" error={form.formState.errors.name?.message}>
              <Input {...form.register('name')} />
            </Field>
            <Field label="Location" error={form.formState.errors.location?.message}>
              <Input {...form.register('location')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Assigned Gate" error={form.formState.errors.gateId?.message}>
                <Select {...form.register('gateId')} options={[{ value: '', label: 'Select a gate' }, ...data.gates.map(g => ({ value: g.id, label: `${g.id} · ${g.name}` }))]} />
              </Field>
              <Field label="Enabled">
                <Select {...form.register('enabled')} options={[{ value: 'true', label: 'Enabled' }, { value: 'false', label: 'Disabled' }]} />
              </Field>
            </div>
            <Field label="Source Type" error={form.formState.errors.sourceType?.message}>
              <Select {...form.register('sourceType')} options={sourceTypeOptions} />
            </Field>
            <Field label="Source URL" error={form.formState.errors.sourceUrl?.message} hint="Optional for browser USB cameras. Required for HTTP snapshot and RTSP sources.">
              <Input {...form.register('sourceUrl')} placeholder="http://... or rtsp://..." />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit" loading={form.formState.isSubmitting}>Save Camera</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
