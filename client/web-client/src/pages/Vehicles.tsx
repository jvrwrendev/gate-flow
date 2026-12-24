import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Edit, Eye, MoreVertical, Plus, Search, Shield, ShieldOff, Trash2 } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Sheet, SheetContent, SheetFooter } from '@/components/ui/Sheet'
import { Field, Input, Select } from '@/components/ui/Field'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { PageHeader } from '@/components/shared/PageHeader'
import { vehicleTypes, vehicleColors } from '@/data/options'
import type { Vehicle, VehicleColor, VehicleType } from '@/types'
const schema = z.object({ plate: z.string().min(6, 'Plate is required'), ownerId: z.string().min(1, 'Owner is required'), type: z.string(), model: z.string().min(2, 'Model is required'), color: z.string(), status: z.string() })
type FormValues = z.infer<typeof schema>

export function Vehicles() {
  const navigate = useNavigate()
  const { data, setData, audit } = useApp(); const { toast } = useToast()
  const [search, setSearch] = useState(''); const [type, setType] = useState(''); const [color, setColor] = useState(''); const [status, setStatus] = useState('')
  const [modal, setModal] = useState<'add' | 'edit' | null>(null); const [selected, setSelected] = useState<Vehicle | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { plate: '', ownerId: '', type: 'Sedan', model: '', color: 'White', status: 'Authorized' } })
  const filtered = useMemo(() => data.vehicles.filter(v => (!search || v.plate.toLowerCase().includes(search.toLowerCase()) || v.ownerName.toLowerCase().includes(search.toLowerCase())) && (!type || v.type === type) && (!color || v.color === color) && (!status || v.status === status)), [data.vehicles, search, type, color, status])
  const openAdd = () => { form.reset({ plate: '', ownerId: data.owners[0]?.id || '', type: 'Sedan', model: '', color: 'White', status: 'Authorized' }); setModal('add') }
  const openEdit = (v: Vehicle) => { setSelected(v); form.reset({ plate: v.plate, ownerId: v.ownerId, type: v.type, model: v.model, color: v.color, status: v.status }); setModal('edit') }
  const onSubmit = (values: FormValues) => {
    const owner = data.owners.find(o => o.id === values.ownerId)
    if (!owner) return
    const payload = { plate: values.plate.toUpperCase(), ownerId: owner.id, ownerName: owner.name, contact: owner.phone, type: values.type as VehicleType, model: values.model, color: values.color as VehicleColor, status: values.status as Vehicle['status'] }
    if (modal === 'add') {
      const record: Vehicle = { id: `VH-${Date.now().toString().slice(-5)}`, ...payload, registrationDate: new Date().toISOString().slice(0, 10) }
      setData(prev => ({ ...prev, vehicles: [record, ...prev.vehicles] })); audit('Created vehicle', 'Registered Vehicles', `Added ${record.plate}`); toast('Vehicle added', 'success', record.plate)
    } else if (selected) {
      setData(prev => ({ ...prev, vehicles: prev.vehicles.map(v => v.id === selected.id ? { ...v, ...payload } : v) })); audit('Updated vehicle', 'Registered Vehicles', `Updated ${payload.plate}`); toast('Vehicle updated', 'success', payload.plate)
    }
    setModal(null)
  }
  const toggleSuspend = (v: Vehicle) => { const next = v.status === 'Suspended' ? 'Authorized' : 'Suspended'; setData(prev => ({ ...prev, vehicles: prev.vehicles.map(x => x.id === v.id ? { ...x, status: next } : x) })); audit(`${next === 'Suspended' ? 'Suspended' : 'Reactivated'} vehicle`, 'Registered Vehicles', v.plate); toast(`Vehicle ${next.toLowerCase()}`, 'success', v.plate) }
  return <div className="space-y-5">
    <PageHeader title="Registered Vehicles" description="Manage registered vehicles, owner linkage, authorization status, and vehicle records." actions={<Button onClick={openAdd}><Plus className="h-4 w-4" />Add Vehicle</Button>} />
    <Card><CardContent className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row"><div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by plate or owner..." className="pl-9" /></div>
        <Select value={type} onChange={e => setType(e.target.value)} options={[{value:'',label:'All types'},...vehicleTypes.map(v=>({value:v,label:v}))]} className="lg:w-40" />
        <Select value={color} onChange={e => setColor(e.target.value)} options={[{value:'',label:'All colors'},...vehicleColors.map(v=>({value:v,label:v}))]} className="lg:w-40" />
        <Select value={status} onChange={e => setStatus(e.target.value)} options={[{value:'',label:'All statuses'},{value:'Authorized',label:'Authorized'},{value:'Pending',label:'Pending'},{value:'Suspended',label:'Suspended'},{value:'Denied',label:'Denied'}]} className="lg:w-44" />
      </div>
      <DataTable data={filtered} emptyTitle="No vehicles found" emptyDescription="Try different filters or add a new vehicle." onRowClick={v => navigate(`/vehicles/${v.id}`)} columns={[
        { key: 'plate', header: 'Plate', render: v => <span className="font-mono font-semibold text-slate-900">{v.plate}</span>, value: v => v.plate },
        { key: 'owner', header: 'Owner', render: v => <div><p className="font-medium text-slate-900">{v.ownerName}</p><p className="text-xs text-slate-500">{v.contact}</p></div>, value: v => v.ownerName },
        { key: 'type', header: 'Type', render: v => v.type, value: v => v.type },
        { key: 'model', header: 'Model', render: v => v.model, value: v => v.model },
        { key: 'color', header: 'Color', render: v => v.color, value: v => v.color },
        { key: 'registered', header: 'Registered', render: v => v.registrationDate, value: v => v.registrationDate },
        { key: 'status', header: 'Status', render: v => <Badge value={v.status} /> },
        { key: 'actions', header: 'Actions', sortable: false, render: v => (
          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
            <Button size="sm" variant="outline" onClick={() => openEdit(v)}><Edit className="h-3.5 w-3.5" />Edit</Button>
            <Dropdown
              trigger={
                <Button size="icon" variant="ghost" aria-label={`More actions for ${v.plate}`} title="More actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              }
            >
              <DropdownItem onSelect={() => navigate(`/vehicles/${v.id}`)}><Eye className="h-4 w-4" />View Details</DropdownItem>
              <DropdownSeparator />
              <DropdownItem onSelect={() => toggleSuspend(v)}>
                {v.status === 'Suspended' ? <Shield className="h-4 w-4" /> : <ShieldOff className="h-4 w-4" />}
                {v.status === 'Suspended' ? 'Reactivate Vehicle' : 'Suspend Vehicle'}
              </DropdownItem>
              <DropdownItem destructive onSelect={() => { setSelected(v); setDeleteId(v.id) }}><Trash2 className="h-4 w-4" />Delete Vehicle</DropdownItem>
            </Dropdown>
          </div>
        ) },
      ]} />
    </CardContent></Card>
    <Sheet open={modal === 'add'} onOpenChange={(open) => !open && setModal(null)}>
      <SheetContent title="Add Vehicle" description="Simulated vehicle record. No external validation service is used.">
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 p-6">
            <Field label="Plate Number" error={form.formState.errors.plate?.message}><Input {...form.register('plate')} placeholder="ABC 1234" /></Field>
            <Field label="Owner" error={form.formState.errors.ownerId?.message}><Select {...form.register('ownerId')} options={data.owners.map(o => ({ value: o.id, label: `${o.name} · ${o.phone}` }))} /></Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Vehicle Type"><Select {...form.register('type')} options={vehicleTypes.map(v => ({ value: v, label: v }))} /></Field><Field label="Vehicle Color"><Select {...form.register('color')} options={vehicleColors.map(v => ({ value: v, label: v }))} /></Field></div>
            <Field label="Brand / Model" error={form.formState.errors.model?.message}><Input {...form.register('model')} placeholder="Toyota Vios" /></Field>
            <Field label="Authorization Status"><Select {...form.register('status')} options={[{value:'Authorized',label:'Authorized'},{value:'Pending',label:'Pending'},{value:'Suspended',label:'Suspended'},{value:'Denied',label:'Denied'}]} /></Field>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>Add Vehicle</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
    <Sheet open={modal === 'edit'} onOpenChange={(open) => !open && setModal(null)}>
      <SheetContent title="Edit Vehicle" description="Simulated vehicle record. No external validation service is used.">
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 p-6">
            <Field label="Plate Number" error={form.formState.errors.plate?.message}><Input {...form.register('plate')} placeholder="ABC 1234" /></Field>
            <Field label="Owner" error={form.formState.errors.ownerId?.message}><Select {...form.register('ownerId')} options={data.owners.map(o => ({ value: o.id, label: `${o.name} · ${o.phone}` }))} /></Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Vehicle Type"><Select {...form.register('type')} options={vehicleTypes.map(v => ({ value: v, label: v }))} /></Field><Field label="Vehicle Color"><Select {...form.register('color')} options={vehicleColors.map(v => ({ value: v, label: v }))} /></Field></div>
            <Field label="Brand / Model" error={form.formState.errors.model?.message}><Input {...form.register('model')} placeholder="Toyota Vios" /></Field>
            <Field label="Authorization Status"><Select {...form.register('status')} options={[{value:'Authorized',label:'Authorized'},{value:'Pending',label:'Pending'},{value:'Suspended',label:'Suspended'},{value:'Denied',label:'Denied'}]} /></Field>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>Save Changes</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
    <ConfirmDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)} title="Delete vehicle" description="This removes the simulated vehicle record. This action cannot be undone." destructive confirmLabel="Delete" onConfirm={() => { const v = data.vehicles.find(x => x.id === deleteId); setData(prev => ({ ...prev, vehicles: prev.vehicles.filter(x => x.id !== deleteId) })); audit('Deleted vehicle', 'Registered Vehicles', v?.plate || deleteId || ''); toast('Vehicle deleted', 'success'); setDeleteId(null) }} />
  </div>
}

