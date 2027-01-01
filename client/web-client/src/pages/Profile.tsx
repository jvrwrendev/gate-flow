import { useEffect, useMemo, useState } from 'react'
import { KeyRound, Save } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { usePermissions } from '@/hooks/usePermissions'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { SkeletonProfile } from '@/components/ui/Skeleton'
import { getSession, setSession } from '@/auth/session'
import { requestPasswordReset, updateOwnProfile } from '@/services/users'

function initials(name?: string) {
  if (!name) return 'U'
  return name.split(' ').filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('') || 'U'
}

function formatDate(value?: string) {
  if (!value || value === '—') return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function Profile() {
  const { data, setData, audit, refreshProfiles, profilesLoading } = useApp()
  const { user } = usePermissions()
  const { toast } = useToast()
  const admin = useMemo(() => data.admins.find(item => item.id === user?.id), [data.admins, user?.id])

  const [name, setName] = useState(admin?.name || user?.name || '')
  const [email] = useState(admin?.email || user?.email || '')
  const [phone, setPhone] = useState(admin?.contactNumber || '')
  const [saving, setSaving] = useState(false)
  const [sendingReset, setSendingReset] = useState(false)

  useEffect(() => {
    setName(admin?.name || user?.name || '')
    setPhone(admin?.contactNumber || '')
  }, [admin?.name, admin?.contactNumber, user?.name])

  const save = async () => {
    const trimmedName = name.trim()
    const trimmedPhone = phone.trim()
    if (trimmedName.length < 2) {
      toast('Invalid name', 'error', 'Full name must be at least 2 characters.')
      return
    }
    if (trimmedPhone.length < 7) {
      toast('Invalid contact number', 'error', 'Enter a valid contact number.')
      return
    }
    setSaving(true)
    try {
      const updated = await updateOwnProfile(trimmedName, trimmedPhone)
      setData(prev => ({
        ...prev,
        admins: prev.admins.some(item => item.id === updated.id)
          ? prev.admins.map(item => item.id === updated.id ? updated : item)
          : [updated, ...prev.admins],
      }))
      if (user) {
        const currentSession = getSession()
        setSession({
          id: updated.id,
          name: updated.name,
          email: updated.email,
          role: updated.role,
          status: updated.status,
        }, currentSession?.remember)
      }
      audit('Updated profile', 'Profile', 'Updated current administrator profile')
      toast('Profile updated', 'success')
      void refreshProfiles()
    } catch (error: any) {
      toast('Profile update failed', 'error', error?.message || 'Unable to update profile.')
    } finally {
      setSaving(false)
    }
  }

  const sendPasswordReset = async () => {
    if (!email) return
    setSendingReset(true)
    try {
      await requestPasswordReset(email)
      toast('Reset email sent', 'success', `Check ${email} for a password reset link.`)
    } catch (error: any) {
      toast('Reset email failed', 'error', error?.message || 'Unable to send the password reset email.')
    } finally {
      setSendingReset(false)
    }
  }

  if (profilesLoading && !admin) {
    return (
      <div className="space-y-5">
        <PageHeader title="Profile" description="Manage your GATEGUARD administrator profile." />
        <SkeletonProfile className="animate-fade-in" />
      </div>
    )
  }

  return <div className="space-y-5">
    <PageHeader title="Profile" description="Manage your GATEGUARD administrator profile." />
    <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
      <Card><CardContent className="flex flex-col items-center p-6 text-center">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-blue-600 text-2xl font-bold text-white">{initials(name)}</div>
        <h2 className="mt-4 font-display text-xl font-bold text-slate-950">{name || 'Unnamed user'}</h2>
        <p className="text-sm text-slate-500">{admin?.role || user?.role || 'No role'}</p>
        <p className="mt-1 text-xs text-slate-400">Last login: {formatDate(admin?.lastLogin)}</p>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Profile Information</CardTitle></CardHeader><CardContent className="space-y-4">
        <Field label="Full Name"><Input value={name} onChange={e => setName(e.target.value)} /></Field>
        <Field label="Email"><Input value={email} readOnly disabled /></Field>
        <Field label="Phone"><Input value={phone} onChange={e => setPhone(e.target.value)} /></Field>
        <Field label="Role"><Input value={admin?.role || user?.role || ''} disabled /></Field>
        <Field label="Password" hint="Passwords are managed securely by Supabase Auth.">
          <Button type="button" variant="outline" loading={sendingReset} onClick={() => void sendPasswordReset()} disabled={!email}>
            <KeyRound className="h-4 w-4" />Send Password Reset Email
          </Button>
        </Field>
        <div className="flex justify-end"><Button loading={saving} onClick={() => void save()}><Save className="h-4 w-4" />Save Profile</Button></div>
      </CardContent></Card>
    </div>
  </div>
}
