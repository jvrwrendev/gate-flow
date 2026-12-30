import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, RefreshCw, Search } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import {
  fetchRegistrationRequests,
  formatIdType,
  type RegistrationRequest,
} from '@/services/registrationRequests'

function formatDate(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function statusVariant(status: RegistrationRequest['status']) {
  if (status === 'approved') return 'success' as const
  if (status === 'rejected') return 'destructive' as const
  if (status === 'suspended') return 'secondary' as const
  return 'warning' as const
}

function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('') || '?'
}

export function RegistrationRequests() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [items, setItems] = useState<RegistrationRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')

  const load = async () => {
    setLoading(true)
    try {
      const rows = await fetchRegistrationRequests()
      setItems(rows)
    } catch (e: any) {
      toast('Could not load registration requests', 'error', e?.message || 'Supabase error')
      setItems([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return items.filter((r) =>
      (!status || r.status === status) &&
      (!q || [r.fullName, r.email, r.contactNumber, r.gender, formatIdType(r.idType)].some((v) => String(v || '').toLowerCase().includes(q)))
    )
  }, [items, search, status])

  const openDetails = (row: RegistrationRequest) => navigate(`/system/registration-requests/${row.id}`)

  return (
    <div className="space-y-5">
      <PageHeader
        title="Registration Requests"
        description="Review mobile self-registration requests. Click a row or the View action to open the full applicant details page."
        actions={<Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>}
      />

      <Card>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="relative md:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone, gender..." className="pl-9" />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} options={[
              { value: '', label: 'All statuses' },
              { value: 'pending', label: 'Pending' },
              { value: 'approved', label: 'Approved' },
              { value: 'rejected', label: 'Rejected' },
              { value: 'suspended', label: 'Suspended' },
            ]} />
          </div>

          <DataTable<RegistrationRequest>
            data={filtered}
            loading={loading}
            onRowClick={openDetails}
            emptyTitle="No registration requests"
            emptyDescription="New mobile account requests will appear here for review."
            columns={[
              {
                key: 'profile',
                header: 'Profile',
                sortable: false,
                render: (r) => (
                  r.profileImageUrl ? (
                    <img
                      src={r.profileImageUrl}
                      alt={`${r.fullName} profile`}
                      className="h-11 w-11 rounded-full border border-slate-200 bg-slate-100 object-cover"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-semibold text-slate-500">
                      {initials(r.fullName)}
                    </div>
                  )
                ),
              },
              { key: 'name', header: 'Applicant', render: (r) => <div><p className="font-medium text-slate-900">{r.fullName}</p><p className="text-xs text-slate-500">{r.email}</p></div>, value: (r) => r.fullName },
              { key: 'gender', header: 'Gender', render: (r) => r.gender || '—', value: (r) => r.gender || '' },
              { key: 'idType', header: 'Valid ID', render: (r) => formatIdType(r.idType) },
              { key: 'status', header: 'Status', render: (r) => <Badge value={r.status} variant={statusVariant(r.status)} className="capitalize" /> },
              { key: 'createdAt', header: 'Submitted', render: (r) => formatDate(r.createdAt), value: (r) => r.createdAt },
              {
                key: 'actions',
                header: 'Actions',
                sortable: false,
                render: (r) => (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={(e) => {
                      e.stopPropagation()
                      openDetails(r)
                    }}
                  >
                    <Eye className="h-4 w-4" />View
                  </Button>
                ),
              },
            ]}
          />
          <p className="text-xs text-slate-400">Click any row or the View button to open the registration details page.</p>
        </CardContent>
      </Card>
    </div>
  )
}
