import { useEffect, useMemo, useState } from 'react'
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
import { usePermissions } from '@/hooks/usePermissions'
import { applyVehicleAction, createAdminVehicle, deleteAdminVehicle, updateAdminVehicle } from '@/services/vehicles'
import type { Vehicle } from '@/types'

const schema = z.object({
  plate: z.string().trim().min(3, 'Plate is required'),
  ownerId: z.string().min(1, 'Owner is required'),
  type: z.string().min(1, 'Vehicle type is required'),
  brand: z.string().trim().min(1, 'Brand is required'),
  model: z.string().trim().min(1, 'Model is required'),
  color: z.string().min(1, 'Color is required'),
})
type FormValues = z.infer<typeof schema>

export function Vehicles() {
  const navigate = useNavigate()
  const { data, refreshRegistrationData, registrationLoading } = useApp()
  const { toast } = useToast()
  const { can } = usePermissions()
  const canManage = can('vehicles:manage')
  const [search, setSearch] = useState('')
  const [type, setType] = useState('')
  const [color, setColor] = useState('')
  const [status, setStatus] = useState('')
  const [modal, setModal] = useState<'add' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Vehicle | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Vehicle | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { plate: '', ownerId: '', type: 'Sedan', brand: '', model: '', color: 'White' },
  })

  useEffect(() => {
    void refreshRegistrationData()
  }, [refreshRegistrationData])

  const filtered = useMemo(() => data.vehicles.filter(v =>
    (!search || v.plate.toLowerCase().includes(search.toLowerCase()) || v.ownerName.toLowerCase().includes(search.toLowerCase())) &&
    (!type || v.type === type) &&
    (!color || v.color === color) &&
    (!status || v.status === status)
  ), [data.vehicles, search, type, color, status])

  const openAdd = () => {
    setEditing(null)
    form.reset({ plate: '', ownerId: data.owners[0]?.id || '', type: 'Sedan', brand: '', model: '', color: 'White' })
    setModal('add')
  }

  const openEdit = (vehicle: Vehicle) => {
    setEditing(vehicle)
    form.reset({
      plate: vehicle.plate,
      ownerId: vehicle.ownerId,
      type: vehicle.type,
      brand: vehicle.brand || '',
      model: vehicle.model,
      color: vehicle.color,
    })
    setModal('edit')
  }

  const onSubmit = async (values: FormValues) => {
    try {
      const payload = {
        ownerId: values.ownerId,
        plateNumber: values.plate,
        type: values.type,
        brand: values.brand,
        model: values.model,
        color: values.color,
      }
      if (modal === 'edit' && editing) {
        await updateAdminVehicle(editing.id, payload)
        toast('Vehicle updated', 'success', `${values.plate.toUpperCase()} was updated.`)
      } else {
        await createAdminVehicle(payload, 'approved')
        toast('Vehicle registered', 'success', `${values.plate.toUpperCase()} was added to registered vehicles.`)
      }
      await refreshRegistrationData()
      setModal(null)
      setEditing(null)
    } catch (error: any) {
      toast('Unable to save vehicle', 'error', error?.message || 'Please try again.')
    }
  }

  const toggleSuspend = async (vehicle: Vehicle) => {
    setBusyId(vehicle.id)
    try {
      await applyVehicleAction(vehicle.id, vehicle.status === 'Suspended' ? 'restore' : 'suspend')
      await refreshRegistrationData()
      toast(
        vehicle.status === 'Suspended' ? 'Vehicle reactivated' : 'Vehicle suspended',
        'success',
        `${vehicle.plate} is now ${vehicle.status === 'Suspended' ? 'authorized' : 'suspended'}.`
      )
    } catch (error: any) {
      toast('Unable to update vehicle', 'error', error?.message || 'Please try again.')
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const vehicle = deleteTarget
    setDeleteTarget(null)
    try {
      await deleteAdminVehicle(vehicle.id)
      await refreshRegistrationData()
      toast('Vehicle deleted', 'success', `${vehicle.plate} was removed.`)
    } catch (error: any) {
      toast('Unable to delete vehicle', 'error', error?.message || 'Please try again.')
    }
  }

  const noOwners = data.owners.length === 0
  const ownerOptions = useMemo(() => {
    const options = data.owners.map(o => ({ value: o.id, label: `${o.name} · ${o.phone || o.email}` }))
    if (editing && !options.some(o => o.value === editing.ownerId)) {
      options.unshift({ value: editing.ownerId, label: `${editing.ownerName}${editing.contact ? ` · ${editing.contact}` : ''}` })
    }
    return options
  }, [data.owners, editing])

  return <div className="space-y-5">
    <PageHeader title="Registered Vehicles" description="Manage registered vehicles, owner linkage, authorization status, and vehicle records." actions={canManage ? <Button onClick={openAdd} disabled={noOwners} title={noOwners ? 'No active mobile users available' : undefined}><Plus className="h-4 w-4" />Add Vehicle</Button> : undefined} />
    <Card><CardContent className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by plate or owner..." className="pl-9" /></div>
        <Select value={type} onChange={e => setType(e.target.value)} options={[{ value: '', label: 'All types' }, ...vehicleTypes.map(v => ({ value: v, label: v }))]} className="lg:w-40" />
        <Select value={color} onChange={e => setColor(e.target.value)} options={[{ value: '', label: 'All colors' }, ...vehicleColors.map(v => ({ value: v, label: v }))]} className="lg:w-40" />
        <Select value={status} onChange={e => setStatus(e.target.value)} options={[{ value: '', label: 'All statuses' }, { value: 'Authorized', label: 'Authorized' }, { value: 'Suspended', label: 'Suspended' }]} className="lg:w-44" />
      </div>
      <DataTable data={filtered} loading={registrationLoading} onRowClick={v => navigate(`/vehicles/${v.id}`)} emptyTitle="No vehicles found" emptyDescription="Approved mobile vehicle registrations appear here." columns={[
        { key: 'plate', header: 'Plate', render: v => <span className="font-mono font-semibold text-slate-900">{v.plate}</span>, value: v => v.plate },
        { key: 'owner', header: 'Owner', render: v => <div><p className="font-medium text-slate-900">{v.ownerName}</p><p className="text-xs text-slate-500">{v.contact}</p></div>, value: v => v.ownerName },
        { key: 'type', header: 'Type', render: v => v.type, value: v => v.type },
        { key: 'model', header: 'Model', render: v => [v.brand, v.model].filter(Boolean).join(' '), value: v => `${v.brand} ${v.model}` },
        { key: 'color', header: 'Color', render: v => v.color, value: v => v.color },
        { key: 'registered', header: 'Registered', render: v => v.registrationDate, value: v => v.registrationDate },
        { key: 'status', header: 'Status', render: v => <Badge value={v.status} /> },
        { key: 'actions', header: 'Actions', sortable: false, render: v => (
          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
            {canManage && <Button size="sm" variant="outline" onClick={() => openEdit(v)}><Edit className="h-3.5 w-3.5" />Edit</Button>}
            <Dropdown
              trigger={
                <Button size="icon" variant="ghost" aria-label={`More actions for ${v.plate}`} title="More actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              }
            >
              <DropdownItem onSelect={() => navigate(`/vehicles/${v.id}`)}><Eye className="h-4 w-4" />View Details</DropdownItem>
              {canManage && <DropdownSeparator />}
              {canManage && <DropdownItem disabled={busyId === v.id} onSelect={() => void toggleSuspend(v)}>
                {v.status === 'Suspended' ? <Shield className="h-4 w-4" /> : <ShieldOff className="h-4 w-4" />}
                {v.status === 'Suspended' ? 'Reactivate Vehicle' : 'Suspend Vehicle'}
              </DropdownItem>}
              {canManage && <DropdownItem destructive onSelect={() => setDeleteTarget(v)}><Trash2 className="h-4 w-4" />Delete Vehicle</DropdownItem>}
            </Dropdown>
          </div>
        ) },
      ]} />
    </CardContent></Card>

    <Sheet open={modal !== null} onOpenChange={(open) => { if (!open) { setModal(null); setEditing(null) } }}>
      <SheetContent title={modal === 'edit' ? 'Edit Vehicle' : 'Add Vehicle'} description={modal === 'edit' ? 'Update the vehicle record and ownership details.' : 'Register an approved vehicle for an existing mobile user.'}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            <Field label="Plate Number" error={form.formState.errors.plate?.message}><Input {...form.register('plate')} placeholder="ABC 1234" /></Field>
            <Field label="Owner" error={form.formState.errors.ownerId?.message}>
              <Select
                {...form.register('ownerId')}
                options={ownerOptions}
                disabled={noOwners && !editing}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Vehicle Type" error={form.formState.errors.type?.message}><Select {...form.register('type')} options={vehicleTypes.map(v => ({ value: v, label: v }))} /></Field>
              <Field label="Vehicle Color" error={form.formState.errors.color?.message}><Select {...form.register('color')} options={vehicleColors.map(v => ({ value: v, label: v }))} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand" error={form.formState.errors.brand?.message}><Input {...form.register('brand')} placeholder="Toyota" /></Field>
              <Field label="Model" error={form.formState.errors.model?.message}><Input {...form.register('model')} placeholder="Vios" /></Field>
            </div>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => { setModal(null); setEditing(null) }}>Cancel</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>{modal === 'edit' ? 'Save Changes' : 'Add Vehicle'}</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>

    <ConfirmDialog
      open={!!deleteTarget}
      onOpenChange={(open) => { if (!open) setDeleteTarget(null) }}
      title="Delete vehicle"
      description={deleteTarget ? `Delete ${deleteTarget.plate} for ${deleteTarget.ownerName}? This cannot be undone.` : ''}
      destructive
      confirmLabel="Delete"
      onConfirm={() => void confirmDelete()}
    />
  </div>
}
