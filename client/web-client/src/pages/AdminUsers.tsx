import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertCircle, Edit, Eye, KeyRound, MoreVertical, Plus, RefreshCw, Search, Shield, ShieldOff, Trash2, UserCog } from 'lucide-react'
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
import { PageHeader } from '@/components/shared/PageHeader'
import { ALL_ROLES, canAssignRole, canManageUser } from '@/auth/permissions'
import { usePermissions } from '@/hooks/usePermissions'
import { requestPasswordReset, updateAdminProfile } from '@/services/users'
import type { AdminUser, UserRole } from '@/types'

const schema = z.object({
  name: z.string().min(2, 'Full name is required'),
  email: z.string().email('Valid email is required'),
  contactNumber: z.string().min(9, 'Contact number is required'),
  role: z.string().min(1),
  status: z.string().min(1),
})

type FormValues = z.infer<typeof schema>

function formatDate(value?: string) {
  if (!value || value === '—') return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function AdminUsers() {
  const navigate = useNavigate()
  const { data, setData, audit, profilesLoading, profilesError, refreshProfiles } = useApp()
  const { toast } = useToast()
  const { role: actorRole, hasPermission } = usePermissions()

  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [modal, setModal] = useState<'edit' | null>(null)
  const [selected, setSelected] = useState<AdminUser | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [resetTarget, setResetTarget] = useState<AdminUser | null>(null)
  const [sendingReset, setSendingReset] = useState(false)

  const canManageUsers = hasPermission('users:manage')

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', contactNumber: '', role: 'Viewer', status: 'Active' },
  })

  const assignableRoles = useMemo(() => {
    const currentRole = selected?.role
    return ALL_ROLES.filter(role => (selected && role === currentRole) || canAssignRole(actorRole, role))
  }, [actorRole, selected])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return data.admins.filter(user =>
      (!q || user.name.toLowerCase().includes(q) || user.email.toLowerCase().includes(q) || user.role.toLowerCase().includes(q)) &&
      (!roleFilter || user.role === roleFilter) &&
      (!statusFilter || user.status === statusFilter)
    )
  }, [data.admins, search, roleFilter, statusFilter])

  const activeSuperAdmins = data.admins.filter(u => u.role === 'Super Admin' && u.status === 'Active')

  const isLastActiveSuperAdmin = (user: AdminUser) => user.role === 'Super Admin' && user.status === 'Active' && activeSuperAdmins.length <= 1

  const openEdit = (user: AdminUser) => {
    if (!canManageUser(actorRole, user.role)) {
      toast('Permission denied', 'error', 'You cannot manage this account.')
      return
    }
    setSelected(user)
    form.reset({ name: user.name, email: user.email, contactNumber: user.contactNumber, role: user.role, status: user.status })
    setModal('edit')
  }

  const onSubmit = async (values: FormValues) => {
    const role = values.role as UserRole
    const status = values.status as AdminUser['status']

    if (!canManageUsers) {
      toast('Permission denied', 'error', 'You are not authorized to manage users.')
      return
    }
    if (!canAssignRole(actorRole, role)) {
      toast('Permission denied', 'error', 'You cannot assign this role.')
      return
    }
    if (!selected) return
    if (!canManageUser(actorRole, selected.role)) {
      toast('Permission denied', 'error', 'You cannot modify this account.')
      return
    }
    if (isLastActiveSuperAdmin(selected) && (role !== 'Super Admin' || status !== 'Active')) {
      toast('Action blocked', 'error', 'The last active Super Admin cannot be demoted or deactivated.')
      return
    }

    try {
      const updated = await updateAdminProfile(selected.id, {
        name: values.name,
        contactNumber: values.contactNumber,
        role,
        status,
      })
      setData(prev => ({
        ...prev,
        admins: prev.admins.map(u => u.id === updated.id ? updated : u),
      }))
      audit('Updated user account', 'User Management', `${updated.name} (${updated.role})`, 'Success', updated.id)
      toast('User updated', 'success', updated.name)
      setModal(null)
      void refreshProfiles()
    } catch (error: any) {
      toast('User update failed', 'error', error?.message || 'Unable to update the user profile.')
    }
  }

  const toggleStatus = async (user: AdminUser) => {
    if (!canManageUsers || !canManageUser(actorRole, user.role)) {
      toast('Permission denied', 'error', 'You cannot manage this account.')
      return
    }
    if (isLastActiveSuperAdmin(user)) {
      toast('Action blocked', 'error', 'The last active Super Admin cannot be deactivated.')
      return
    }
    const next = user.status === 'Active' ? 'Inactive' : 'Active'
    setBusyId(user.id)
    try {
      const updated = await updateAdminProfile(user.id, {
        name: user.name,
        contactNumber: user.contactNumber,
        role: user.role,
        status: next,
      })
      setData(prev => ({
        ...prev,
        admins: prev.admins.map(u => u.id === updated.id ? updated : u),
      }))
      audit('Changed account status', 'User Management', `${updated.name} set to ${updated.status}`, 'Success', updated.id)
      toast('Status updated', 'success', `${updated.name} is now ${updated.status}.`)
      void refreshProfiles()
    } catch (error: any) {
      toast('Status update failed', 'error', error?.message || 'Unable to update account status.')
    } finally {
      setBusyId(null)
    }
  }

  const sendResetEmail = async () => {
    if (!resetTarget) return
    if (!canManageUsers || !canManageUser(actorRole, resetTarget.role)) {
      toast('Permission denied', 'error', 'You cannot manage this account.')
      return
    }
    setSendingReset(true)
    try {
      await requestPasswordReset(resetTarget.email)
      audit('Requested password reset', 'User Management', `${resetTarget.name} (${resetTarget.email})`, 'Success', resetTarget.id)
      toast('Reset email sent', 'success', `A password reset link was sent to ${resetTarget.email}.`)
      setResetTarget(null)
    } catch (error: any) {
      toast('Reset email failed', 'error', error?.message || 'Unable to send the password reset email.')
    } finally {
      setSendingReset(false)
    }
  }

  const showCreateUnavailable = () => {
    if (!canManageUsers) {
      toast('Permission denied', 'error', 'You are not authorized to manage users.')
      return
    }
    toast('Not available in this client', 'info', 'Create accounts in Supabase Auth or run the user seed script. Browser clients do not receive the service-role key.')
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="User Management"
        description="View administrator profiles from Supabase Auth, update roles and account status, and send password reset emails."
        actions={canManageUsers ? <Button onClick={showCreateUnavailable}><Plus className="h-4 w-4" />Add User</Button> : undefined}
      />
      <Card>
        <CardContent className="space-y-4">
          {profilesError && (
            <div className="flex flex-wrap items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1">{profilesError}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void refreshProfiles()}>
                <RefreshCw className="h-3.5 w-3.5" />Retry
              </Button>
            </div>
          )}
          <div className="grid gap-3 md:grid-cols-4">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name, email, or role..." className="pl-9" />
            </div>
            <Select value={roleFilter} onChange={e => setRoleFilter(e.target.value)} options={[{ value: '', label: 'All roles' }, ...ALL_ROLES.map(r => ({ value: r, label: r }))]} />
            <Select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} options={[{ value: '', label: 'All statuses' }, { value: 'Active', label: 'Active' }, { value: 'Inactive', label: 'Inactive' }]} />
          </div>

          <DataTable<AdminUser>
            data={filtered}
            loading={profilesLoading}
            onRowClick={user => navigate(`/system/admins/${user.id}`)}
            emptyTitle="No user profiles found"
            emptyDescription="Apply the Supabase profiles migration and seed users, or adjust your filters."
            columns={[
              { key: 'name', header: 'Full Name', render: user => (
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"><UserCog className="h-4 w-4" /></div>
                  <div><p className="font-medium text-slate-900">{user.name}</p><p className="text-xs text-slate-500">{user.contactNumber || '—'}</p></div>
                </div>
              ), value: user => user.name },
              { key: 'email', header: 'Email Address', render: user => user.email, value: user => user.email },
              { key: 'role', header: 'Role', render: user => <Badge value={user.role} variant="blue" />, value: user => user.role },
              { key: 'status', header: 'Account Status', render: user => <Badge value={user.status} />, value: user => user.status },
              { key: 'lastLogin', header: 'Last Login', render: user => formatDate(user.lastLogin), value: user => user.lastLogin },
              { key: 'createdAt', header: 'Date Created', render: user => formatDate(user.createdAt), value: user => user.createdAt },
              { key: 'actions', header: 'Actions', sortable: false, render: user => {
                const manageable = canManageUsers && canManageUser(actorRole, user.role)
                return (
                  <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <Button size="sm" variant="outline" disabled={!manageable} onClick={() => openEdit(user)}>
                      <Edit className="h-3.5 w-3.5" />Edit
                    </Button>
                    <Dropdown
                      trigger={
                        <Button size="icon" variant="ghost" aria-label={`More actions for ${user.name}`} title="More actions">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      }
                    >
                      <DropdownItem onSelect={() => navigate(`/system/admins/${user.id}`)}>
                        <Eye className="h-4 w-4" />View Details
                      </DropdownItem>
                      <DropdownSeparator />
                      <DropdownItem disabled={!manageable || busyId === user.id || isLastActiveSuperAdmin(user)} onSelect={() => void toggleStatus(user)}>
                        {user.status === 'Active' ? <ShieldOff className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
                        {user.status === 'Active' ? 'Deactivate Account' : 'Activate Account'}
                      </DropdownItem>
                      <DropdownItem disabled={!manageable} onSelect={() => setResetTarget(user)}>
                        <KeyRound className="h-4 w-4" />Send Password Reset Email
                      </DropdownItem>
                      <DropdownItem
                        disabled={!manageable}
                        title={manageable ? 'Account deletion is not supported by this client.' : 'You cannot manage this account.'}
                        onSelect={() => toast('Not available in this client', 'info', 'Account deletion requires the Supabase service role and is disabled in the browser.')}
                      >
                        <Trash2 className="h-4 w-4" />Delete Account
                      </DropdownItem>
                    </Dropdown>
                  </div>
                )
              } },
            ]}
          />
        </CardContent>
      </Card>

      <Dialog open={modal === 'edit'} onOpenChange={(open) => !open && setModal(null)}>
        <DialogContent title="Edit User" className="max-w-xl">
          <form onSubmit={form.handleSubmit(onSubmit)}>
            <div className="space-y-4 p-6">
              <Field layout="inline" label="Full Name" error={form.formState.errors.name?.message}><Input {...form.register('name')} /></Field>
              <Field layout="inline" label="Email" error={form.formState.errors.email?.message} hint="Email changes are managed in Supabase Auth."><Input {...form.register('email')} type="email" disabled readOnly /></Field>
              <Field layout="inline" label="Contact Number" error={form.formState.errors.contactNumber?.message}><Input {...form.register('contactNumber')} /></Field>
              <Field layout="inline" label="Role">
                <Select {...form.register('role')} options={assignableRoles.map(role => ({ value: role, label: role }))} />
              </Field>
              <Field layout="inline" label="Status">
                <Select {...form.register('status')} options={['Active', 'Inactive'].map(v => ({ value: v, label: v }))} />
              </Field>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModal(null)}>Cancel</Button>
              <Button type="submit" loading={form.formState.isSubmitting}>Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!resetTarget} onOpenChange={() => setResetTarget(null)}>
        <DialogContent title="Send Password Reset Email" description={resetTarget ? `Send a Supabase password reset link to ${resetTarget.email}.` : undefined}>
          <div className="space-y-4 p-6">
            <p className="text-sm leading-6 text-slate-600">
              The user will receive a secure, time-limited link to set a new password. Passwords are never viewed or set by administrators in this client.
            </p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>Cancel</Button>
              <Button loading={sendingReset} onClick={() => void sendResetEmail()}><KeyRound className="h-4 w-4" />Send Reset Email</Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
