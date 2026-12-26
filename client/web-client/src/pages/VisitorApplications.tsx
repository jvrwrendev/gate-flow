import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Clock3, Eye, MoreVertical, Search, XCircle } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { usePermissions } from '@/hooks/usePermissions'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import type { VisitorApplication, VisitorApplicationStatus } from '@/types'

const STATUS_TABS: VisitorApplicationStatus[] = ['Pending', 'Under Review', 'Approved', 'Rejected', 'Completed', 'Expired']
const TABS = ['All', ...STATUS_TABS] as const
type TabValue = typeof TABS[number]

export function VisitorApplications() {
  const navigate = useNavigate()
  const { data } = useApp()
  const { toast } = useToast()
  const { can } = usePermissions()
  const canManageAny = can('visitorApplications:manage') || can('visitorApplications:verify') || can('visitorApplications:approve') || can('visitorApplications:reject')
  const canReview = can('visitorApplications:manage') || can('visitorApplications:verify')
  const canApprove = can('visitorApplications:manage') || can('visitorApplications:approve')
  const canReject = can('visitorApplications:manage') || can('visitorApplications:reject')
  const canManage = canManageAny
  const [tab, setTab] = useState<TabValue>('All')
  const [search, setSearch] = useState('')
  const [confirm, setConfirm] = useState<{ id: string; action: 'approve' | 'reject' | 'review' | 'complete' } | null>(null)
  const [remarks, setRemarks] = useState('')

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return data.visitorApplications.filter(a =>
      (tab === 'All' || a.status === tab) &&
      (!q || a.reference.toLowerCase().includes(q) || a.visitorName.toLowerCase().includes(q) || a.requestedByName.toLowerCase().includes(q) || a.vehiclePlate.toLowerCase().includes(q))
    )
  }, [data.visitorApplications, tab, search])

  const counts = useMemo(() => {
    const map = { All: data.visitorApplications.length } as Record<TabValue, number>
    for (const t of STATUS_TABS) map[t] = data.visitorApplications.filter(a => a.status === t).length
    return map
  }, [data.visitorApplications])

  const markUnderReview = (app: VisitorApplication, _note: string) => {
    if (!canReview) { toast('Permission denied', 'error'); return }
    toast('Not available in this client', 'info', `Visitor application ${app.reference} was not marked under review: no visitor-applications backend API is connected.`)
  }

  const approve = (app: VisitorApplication, _note: string) => {
    if (!canApprove) { toast('Permission denied', 'error'); return }
    toast('Not available in this client', 'info', `Visitor application ${app.reference} was not approved: no visitor-applications backend API is connected.`)
  }

  const reject = (app: VisitorApplication, _reason: string) => {
    if (!canReject) { toast('Permission denied', 'error'); return }
    toast('Not available in this client', 'info', `Visitor application ${app.reference} was not rejected: no visitor-applications backend API is connected.`)
  }

  const complete = (app: VisitorApplication, _note: string) => {
    if (!canManage) { toast('Permission denied', 'error'); return }
    toast('Not available in this client', 'info', `Visitor application ${app.reference} was not marked completed: no visitor-applications backend API is connected.`)
  }

  const confirmAction = () => {
    if (!confirm) return
    const app = data.visitorApplications.find(a => a.id === confirm.id)
    if (!app) { setConfirm(null); return }
    if (confirm.action === 'approve') approve(app, remarks)
    if (confirm.action === 'reject') reject(app, remarks)
    if (confirm.action === 'review') markUnderReview(app, remarks)
    if (confirm.action === 'complete') complete(app, remarks)
    setConfirm(null)
    setRemarks('')
  }

  const actionLabel = { approve: 'Approve', reject: 'Reject', review: 'Mark Under Review', complete: 'Mark Completed' } as const
  const actionVariant = { approve: 'success', reject: 'destructive', review: 'default', complete: 'default' } as const

  return <div className="space-y-5">
    <PageHeader title="Visitor Applications" description="Visitor access requests submitted from the GATEGUARD mobile application (read-only until the backend API is connected)." />
    <Card><CardContent className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:w-56">
          <Select
            value={tab}
            onChange={e => setTab(e.target.value as TabValue)}
            options={TABS.map(t => ({ value: t, label: `${t} (${counts[t] ?? 0})` }))}
            aria-label="Filter by status"
          />
        </div>
        <div className="relative w-full max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search visitor, reference, plate..." className="pl-9" /></div>
      </div>
      <DataTable data={filtered} onRowClick={a => navigate(`/visitor-applications/${a.id}`)} emptyTitle="No visitor applications found" emptyDescription="Visitor applications are read-only until a visitor-applications backend API is connected." columns={[
        { key: 'reference', header: 'Reference', render: a => <span className="font-mono font-semibold">{a.reference}</span>, value: a => a.reference },
        { key: 'visitor', header: 'Visitor', render: a => <div><p className="font-medium">{a.visitorName}</p><p className="text-xs text-slate-500">{a.visitorPhone || a.visitorEmail || '—'}</p></div>, value: a => a.visitorName },
        { key: 'requestedBy', header: 'Requested By', render: a => <div><p className="font-medium">{a.requestedByName}</p><p className="text-xs text-slate-500">{a.requestedByEmail}</p></div>, value: a => a.requestedByName },
        { key: 'vehicle', header: 'Vehicle', render: a => <div><p className="font-mono text-xs font-semibold">{a.vehiclePlate}</p><p className="text-xs text-slate-500">{a.vehicleType}</p></div>, value: a => a.vehiclePlate },
        { key: 'purpose', header: 'Purpose', render: a => <span className="line-clamp-2 max-w-[220px] text-sm">{a.purpose}</span>, value: a => a.purpose },
        { key: 'schedule', header: 'Visit Schedule', render: a => <div className="text-xs text-slate-600"><div>{new Date(a.visitStart).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div><div className="text-slate-400">to {new Date(a.visitEnd).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</div></div>, value: a => a.visitStart },
        { key: 'status', header: 'Status', render: a => <Badge value={a.status} /> },
        { key: 'actions', header: 'Actions', sortable: false, render: a => {
          const isReviewable = a.status === 'Pending' || a.status === 'Under Review'
          const showReviewAction = canReview && a.status === 'Pending'
          const showCompleteAction = canManage && a.status === 'Approved'
          const hasSecondaryAction = showReviewAction || showCompleteAction
          return <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
            <Button
              size="sm"
              variant="success"
              disabled={!canApprove || !isReviewable}
              onClick={() => setConfirm({ id: a.id, action: 'approve' })}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />Approve
            </Button>
            <Button
              size="sm"
              variant="destructive"
              disabled={!canReject || !isReviewable}
              onClick={() => setConfirm({ id: a.id, action: 'reject' })}
            >
              <XCircle className="h-3.5 w-3.5" />Reject
            </Button>
            <Dropdown
              trigger={
                <Button size="icon" variant="ghost" aria-label={`More actions for ${a.reference}`} title="More actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              }
            >
              {showReviewAction && <DropdownItem onSelect={() => setConfirm({ id: a.id, action: 'review' })}><Clock3 className="h-4 w-4" />Mark Under Review</DropdownItem>}
              {showCompleteAction && <DropdownItem onSelect={() => setConfirm({ id: a.id, action: 'complete' })}><CheckCircle2 className="h-4 w-4" />Mark Completed</DropdownItem>}
              {hasSecondaryAction && <DropdownSeparator />}
              <DropdownItem onSelect={() => navigate(`/visitor-applications/${a.id}`)}><Eye className="h-4 w-4" />View Details</DropdownItem>
            </Dropdown>
          </div>
        } },
      ]} />
    </CardContent></Card>

    <Dialog open={!!confirm} onOpenChange={() => setConfirm(null)}>
      <DialogContent title={confirm ? actionLabel[confirm.action] : 'Update application'} description={confirm?.action === 'reject' ? 'Provide an optional rejection reason.' : 'Add remarks before confirming this action.'}>
        <div className="space-y-4 p-6">
          <Field label={confirm?.action === 'reject' ? 'Rejection reason (optional)' : 'Remarks'}>
            <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder={confirm?.action === 'reject' ? 'Enter rejection reason...' : 'Enter remarks...'} />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant={confirm ? actionVariant[confirm.action] as any : 'default'} onClick={confirmAction}>{confirm ? actionLabel[confirm.action] : 'Confirm'}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  </div>
}