import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, RefreshCw, Trash2, UserX, XCircle } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Field, Textarea } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { ImagePreviewDialog } from '@/components/shared/ImagePreviewDialog'
import { DetailWithImagesSkeleton } from '@/components/shared/PageSkeletons'
import {
  deleteRegistrationRequest,
  fetchRegistrationRequest,
  formatIdType,
  reviewRegistrationRequest,
  suspendRegistrationRequest,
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

export function RegistrationRequestDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { audit, refreshProfiles } = useApp()
  const { toast } = useToast()
  const [request, setRequest] = useState<RegistrationRequest | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState('')
  const [preview, setPreview] = useState<{ url: string; title: string } | null>(null)
  const [approveOpen, setApproveOpen] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [suspendOpen, setSuspendOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const row = await fetchRegistrationRequest(id)
      if (!row) {
        setRequest(null)
        setError('This registration request was not found.')
      } else {
        setRequest(row)
        setError(null)
      }
    } catch (e: any) {
      setRequest(null)
      setError(e?.message || 'Failed to load registration request.')
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { void load() }, [load])

  const doReview = async (decision: 'approved' | 'rejected') => {
    if (!request) return
    if (decision === 'rejected' && !reason.trim()) {
      toast('Rejection reason required', 'error', 'Please provide a reason before rejecting.')
      return
    }
    setBusy(true)
    try {
      await reviewRegistrationRequest(request.id, decision, reason)
      audit(decision === 'approved' ? 'Approved registration request' : 'Rejected registration request', 'User Management', `${request.fullName} (${request.email})`, 'Success', request.userId)
      toast(decision === 'approved' ? 'Registration approved' : 'Registration rejected', 'success', request.fullName)
      setApproveOpen(false)
      setRejectOpen(false)
      setReason('')
      await load()
      void refreshProfiles()
    } catch (e: any) {
      toast('Review failed', 'error', e?.message || 'Unable to update request.')
    } finally {
      setBusy(false)
    }
  }

  const doSuspend = async () => {
    if (!request) return
    setBusy(true)
    try {
      await suspendRegistrationRequest(request.id)
      audit('Suspended registration', 'User Management', `${request.fullName} (${request.email})`, 'Success', request.userId)
      toast('User suspended', 'success', `${request.fullName} can no longer sign in.`)
      setSuspendOpen(false)
      await load()
      void refreshProfiles()
    } catch (e: any) {
      toast('Suspend failed', 'error', e?.message || 'Unable to suspend user.')
    } finally {
      setBusy(false)
    }
  }

  const doDelete = async () => {
    if (!request) return
    setBusy(true)
    try {
      await deleteRegistrationRequest(request)
      audit('Deleted registration', 'User Management', `${request.fullName} (${request.email})`, 'Success', request.userId)
      toast('Registration deleted', 'success', `${request.fullName} was permanently deleted.`)
      setDeleteOpen(false)
      void refreshProfiles()
      navigate('/system/registration-requests')
    } catch (e: any) {
      toast('Delete failed', 'error', e?.message || 'Unable to delete registration.')
    } finally {
      setBusy(false)
    }
  }

  if (!request) {
    if (loading) return <DetailWithImagesSkeleton images={3} />
    return (
      <div className="space-y-5">
        <PageHeader
          title="Registration Request"
          description={id ? `Request ID: ${id}` : 'Request'}
          actions={<Button variant="outline" onClick={() => navigate('/system/registration-requests')}><ArrowLeft className="h-4 w-4" />Back to Registration Requests</Button>}
        />
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-slate-500">
            <p>{error || 'Registration request not available.'}</p>
            {error && <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="h-4 w-4" />Retry</Button>}
          </CardContent>
        </Card>
      </div>
    )
  }

  const canSuspend = request.status === 'approved'
  const canDelete = request.status === 'approved' || request.status === 'suspended'

  return (
    <div className="space-y-5">
      <PageHeader
        title={request.fullName}
        description={`${request.email} · Request ID: ${request.id}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge value={request.status} variant={statusVariant(request.status)} className="capitalize" />
            <Button variant="outline" onClick={() => navigate('/system/registration-requests')}>
              <ArrowLeft className="h-4 w-4" />Back
            </Button>
          </div>
        }
      />

      <Card>
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base">Applicant Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <DetailItem label="Full name" value={request.fullName} />
            <DetailItem label="Email address" value={request.email} />
            <DetailItem label="Phone" value={request.contactNumber || '—'} />
            <DetailItem label="Gender" value={request.gender || '—'} />
            <DetailItem label="Valid ID type" value={formatIdType(request.idType)} />
            <DetailItem label="Submitted" value={formatDate(request.createdAt)} />
          </div>

          {request.status === 'rejected' && request.rejectionReason ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              <span className="font-medium">Rejection reason: </span>{request.rejectionReason}
            </div>
          ) : null}

          {request.status === 'suspended' ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              This user is suspended and cannot sign in.
            </div>
          ) : null}

          <div>
            <p className="mb-3 text-sm font-medium text-slate-700">Verification images</p>
            <div className="grid gap-4 sm:grid-cols-3">
              <PreviewField
                label="Profile image"
                url={request.profileImageUrl}
                alt="Profile"
                onPreview={() => request.profileImageUrl && setPreview({ url: request.profileImageUrl, title: `${request.fullName} — Profile image` })}
              />
              <PreviewField
                label="Valid ID front image"
                url={request.idImageUrl}
                alt="Valid ID front"
                onPreview={() => request.idImageUrl && setPreview({ url: request.idImageUrl, title: `${request.fullName} — Valid ID front` })}
              />
              <PreviewField
                label="Valid ID back image"
                url={request.idBackImageUrl}
                alt="Valid ID back"
                onPreview={() => request.idBackImageUrl && setPreview({ url: request.idBackImageUrl, title: `${request.fullName} — Valid ID back` })}
              />
            </div>
            <p className="mt-2 text-xs text-slate-400">Click an image to view it full screen.</p>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            {request.status === 'pending' ? (
              <>
                <Button disabled={busy} onClick={() => setApproveOpen(true)}>
                  <CheckCircle2 className="h-4 w-4" />Approve
                </Button>
                <Button variant="destructive" disabled={busy} onClick={() => setRejectOpen(true)}>
                  <XCircle className="h-4 w-4" />Reject
                </Button>
              </>
            ) : null}

            {canSuspend ? (
              <Button variant="outline" disabled={busy} onClick={() => setSuspendOpen(true)}>
                <UserX className="h-4 w-4" />Suspend
              </Button>
            ) : null}

            {canDelete ? (
              <Button variant="destructive" disabled={busy} onClick={() => setDeleteOpen(true)}>
                <Trash2 className="h-4 w-4" />Delete
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve registration?"
        description={`Approve ${request.fullName}? This will activate their account and allow them to sign in.`}
        confirmLabel={busy ? 'Approving...' : 'Approve'}
        onConfirm={() => { if (!busy) void doReview('approved') }}
      />

      <ConfirmDialog
        open={suspendOpen}
        onOpenChange={setSuspendOpen}
        title="Suspend user?"
        description={`Suspend ${request.fullName}? Their account will be deactivated and they will no longer be able to sign in until reactivated by an administrator.`}
        confirmLabel={busy ? 'Suspending...' : 'Suspend user'}
        destructive
        onConfirm={() => { if (!busy) void doSuspend() }}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete registration?"
        description={`Permanently delete ${request.fullName} (${request.email})? This removes the user account, profile, registration request, and uploaded ID/profile images. This cannot be undone.`}
        confirmLabel={busy ? 'Deleting...' : 'Delete permanently'}
        destructive
        onConfirm={() => { if (!busy) void doDelete() }}
      />

      {rejectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Reject registration</h3>
              <p className="mt-1 text-sm text-slate-500">Provide a reason. The request will be marked rejected.</p>
            </div>
            <Field label="Rejection reason"><Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="Reason for rejection..." /></Field>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => { setRejectOpen(false); setReason('') }} disabled={busy}>Cancel</Button>
              <Button variant="destructive" onClick={() => void doReview('rejected')} disabled={busy || !reason.trim()}>{busy ? 'Rejecting...' : 'Reject request'}</Button>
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

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-0.5 text-sm text-slate-900">{value}</p>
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
