import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, RefreshCw, Search, XCircle } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { DataTable } from '@/components/shared/DataTable'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { ImagePreviewDialog } from '@/components/shared/ImagePreviewDialog'
import { fetchRegistrationRequests, formatIdType, reviewRegistrationRequest, type RegistrationRequest } from '@/services/registrationRequests'

function formatDate(value?: string | null) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

function statusVariant(status: RegistrationRequest['status']) {
  if (status === 'approved') return 'success' as const
  if (status === 'rejected') return 'destructive' as const
  return 'warning' as const
}

export function RegistrationRequests() {
  const { audit, refreshProfiles } = useApp()
  const { toast } = useToast()
  const [items, setItems] = useState<RegistrationRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const [selected, setSelected] = useState<RegistrationRequest | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [approveOpen, setApproveOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const rows = await fetchRegistrationRequests()
      setItems(rows)
      setSelected((prev) => prev ? rows.find((r) => r.id === prev.id) ?? rows[0] ?? null : rows[0] ?? null)
    } catch (e: any) {
      toast('Could not load registration requests', 'error', e?.message || 'Supabase error')
      setItems([])
      setSelected(null)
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

  const doReview = async (decision: 'approved' | 'rejected') => {
    if (!selected) return
    if (decision === 'rejected' && !reason.trim()) {
      toast('Rejection reason required', 'error', 'Please provide a reason before rejecting.')
      return
    }
    setBusyId(selected.id)
    try {
      await reviewRegistrationRequest(selected.id, decision, reason)
      audit(decision === 'approved' ? 'Approved registration request' : 'Rejected registration request', 'User Management', `${selected.fullName} (${selected.email})`, 'Success', selected.userId)
      toast(decision === 'approved' ? 'Registration approved' : 'Registration rejected', 'success', selected.fullName)
      setApproveOpen(false)
      setRejectOpen(false)
      setReason('')
      await load()
      void refreshProfiles()
    } catch (e: any) {
      toast('Review failed', 'error', e?.message || 'Unable to update request.')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Registration Requests"
        description="Review mobile self-registration requests. Approve valid accounts or reject with a reason before access is granted."
        actions={<Button variant="outline" onClick={() => void load()} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>}
      />

      <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardContent className="space-y-4">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="relative md:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, email, phone..." className="pl-9" />
              </div>
              <Select value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: 'All statuses' }, { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }]} />
            </div>

            <DataTable<RegistrationRequest>
              data={filtered}
              loading={loading}
              onRowClick={(row) => setSelected(row)}
              rowClassName={(row) => selected?.id === row.id ? 'bg-blue-50/60' : ''}
              emptyTitle="No registration requests"
              emptyDescription="New mobile account requests will appear here for review."
              columns={[
                { key: 'name', header: 'Applicant', render: (r) => <div><p className="font-medium text-slate-900">{r.fullName}</p><p className="text-xs text-slate-500">{r.email}</p></div>, value: (r) => r.fullName },
                { key: 'idType', header: 'Valid ID', render: (r) => formatIdType(r.idType) },
                { key: 'status', header: 'Status', render: (r) => <Badge value={r.status} variant={statusVariant(r.status)} className="capitalize" /> },
                { key: 'createdAt', header: 'Submitted', render: (r) => formatDate(r.createdAt), value: (r) => r.createdAt },
              ]}
            />
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-4">
            {!selected ? (
              <div className="py-12 text-center text-sm text-slate-500">Select a request to review.</div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{selected.fullName}</h3>
                    <p className="text-sm text-slate-500">{selected.email}</p>
                  </div>
                  <Badge value={selected.status} variant={statusVariant(selected.status)} className="capitalize" />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div><p className="text-xs font-medium text-slate-500">Phone</p><p className="text-sm text-slate-900">{selected.contactNumber || '—'}</p></div>
                  <div><p className="text-xs font-medium text-slate-500">Gender</p><p className="text-sm text-slate-900">{selected.gender || '—'}</p></div>
                  <div><p className="text-xs font-medium text-slate-500">Valid ID type</p><p className="text-sm text-slate-900">{formatIdType(selected.idType)}</p></div>
                  <div><p className="text-xs font-medium text-slate-500">Submitted</p><p className="text-sm text-slate-900">{formatDate(selected.createdAt)}</p></div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <PreviewField
                    label="Profile image"
                    url={selected.profileImageUrl}
                    alt="Profile"
                    onPreview={() => selected.profileImageUrl && setPreview({ url: selected.profileImageUrl, title: `${selected.fullName} — Profile image` })}
                  />
                  <PreviewField
                    label="Valid ID front image"
                    url={selected.idImageUrl}
                    alt="Valid ID front"
                    onPreview={() => selected.idImageUrl && setPreview({ url: selected.idImageUrl, title: `${selected.fullName} — Valid ID front` })}
                  />
                  <PreviewField
                    label="Valid ID back image"
                    url={selected.idBackImageUrl}
                    alt="Valid ID back"
                    onPreview={() => selected.idBackImageUrl && setPreview({ url: selected.idBackImageUrl, title: `${selected.fullName} — Valid ID back` })}
                  />
                </div>
                <p className="text-xs text-slate-400">Click an image to view it full screen.</p>

                {selected.status === 'rejected' && selected.rejectionReason ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    <span className="font-medium">Rejection reason: </span>{selected.rejectionReason}
                  </div>
                ) : null}

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button disabled={selected.status !== 'pending' || busyId === selected.id} onClick={() => setApproveOpen(true)}>
                    <CheckCircle2 className="h-4 w-4" />Approve
                  </Button>
                  <Button variant="destructive" disabled={selected.status !== 'pending' || busyId === selected.id} onClick={() => setRejectOpen(true)}>
                    <XCircle className="h-4 w-4" />Reject
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve registration?"
        description={selected ? `Approve ${selected.fullName}? This will activate their account and allow them to sign in.` : ''}
        confirmLabel={busyId ? 'Approving...' : 'Approve'}
        onConfirm={() => { if (!busyId) void doReview('approved') }}
      />

      {rejectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Reject registration</h3>
              <p className="mt-1 text-sm text-slate-500">Provide a reason. The request will be marked rejected.</p>
            </div>
            <Field label="Rejection reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="Reason for rejection..." /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setRejectOpen(false); setReason('') }} disabled={!!busyId}>Cancel</Button>
              <Button variant="destructive" onClick={() => void doReview('rejected')} disabled={!!busyId || !reason.trim()}>{busyId ? 'Rejecting...' : 'Reject request'}</Button>
            </div>
          </div>
        </div>
      )}
      <ImagePreviewDialog
        open={!!preview}
        onOpenChange={(open) => { if (!open) setPreview(null) }}
        src={preview?.url ?? null}
        title={preview?.title}
      />
    </div>
  )
}

function PreviewField({
  label,
  url,
  alt,
  onPreview,
}: {
  label: string
  url: string | null
  alt: string
  onPreview: () => void
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      {url ? (
        <button
          type="button"
          onClick={onPreview}
          className="group block w-full cursor-zoom-in overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
          aria-label={`View ${label} full screen`}
        >
          <img
            src={url}
            alt={alt}
            className="h-44 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
        </button>
      ) : (
        <div className="flex h-44 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-400">
          No image
        </div>
      )}
    </div>
  )
}
