import { useState } from 'react'
import { RotateCcw, Save, ShieldCheck } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Checkbox } from '@/components/ui/Checkbox'
import { PageHeader } from '@/components/shared/PageHeader'
import { ALL_ROLES } from '@/auth/permissions'
import type { Permission, UserRole } from '@/types'

type ActionType = 'view' | 'create' | 'edit' | 'delete' | 'operate'

interface ModuleDef {
  key: string
  label: string
  actions: Partial<Record<ActionType, Permission[]>>
}

const MODULES: ModuleDef[] = [
  { key: 'dashboard', label: 'Dashboard', actions: { view: ['dashboard:view'] } },
  { key: 'monitoring', label: 'Live Monitoring', actions: { view: ['monitoring:view'] } },
  { key: 'vehicles', label: 'Vehicle Records', actions: { view: ['vehicles:view'], create: ['vehicles:manage'], edit: ['vehicles:manage'], delete: ['vehicles:manage'] } },
  { key: 'applications', label: 'Vehicle Applications', actions: { view: ['applications:view'], create: ['applications:manage'], edit: ['applications:verify', 'applications:approve', 'applications:reject', 'applications:manage'], delete: ['applications:manage'] } },
  { key: 'visitorApplications', label: 'Visitor Applications', actions: { view: ['visitorApplications:view'], create: ['visitorApplications:manage'], edit: ['visitorApplications:verify', 'visitorApplications:approve', 'visitorApplications:reject', 'visitorApplications:manage'], delete: ['visitorApplications:manage'] } },
  { key: 'owners', label: 'Vehicle Owners', actions: { view: ['owners:view'], create: ['owners:manage'], edit: ['owners:manage'], delete: ['owners:manage'] } },
  { key: 'gates', label: 'Gate Control', actions: { view: ['gates:view'], edit: ['gates:manage'], operate: ['gateControl:operate', 'gateControl:manualEntry'] } },
  { key: 'cameras', label: 'Camera Management', actions: { view: ['cameras:view'], create: ['cameras:manage'], edit: ['cameras:manage'], delete: ['cameras:manage'] } },
  { key: 'accessRules', label: 'Access Rules', actions: { view: ['accessRules:view'], create: ['accessRules:manage'], edit: ['accessRules:manage'], delete: ['accessRules:manage'] } },
  { key: 'models', label: 'AI Models', actions: { view: ['models:view'], create: ['models:manage'], edit: ['models:manage'], delete: ['models:manage'] } },
  { key: 'logs', label: 'Recognition Logs', actions: { view: ['recognitionLogs:view'] } },
  { key: 'reports', label: 'Reports', actions: { view: ['reports:view'] } },
  { key: 'incidents', label: 'Security Incidents', actions: { view: ['incidents:view'], create: ['incidents:report', 'incidents:manage'], edit: ['incidents:manage'], delete: ['incidents:manage'] } },
  { key: 'audit', label: 'Audit Logs', actions: { view: ['auditLogs:view'] } },
  { key: 'users', label: 'User Management', actions: { view: ['users:view'], create: ['users:manage'], edit: ['users:manage', 'users:assignRoles'], delete: ['users:manage'] } },
  { key: 'roles', label: 'Roles & Permissions', actions: { view: ['roles:view'], create: ['roles:manage'], edit: ['roles:manage'], delete: ['roles:manage'] } },
  { key: 'settings', label: 'System Settings', actions: { view: ['settings:view'], edit: ['settings:manage'] } },
]

const ACTION_LABELS: { key: ActionType; label: string }[] = [
  { key: 'view', label: 'View' },
  { key: 'create', label: 'Create' },
  { key: 'edit', label: 'Edit' },
  { key: 'delete', label: 'Delete' },
  { key: 'operate', label: 'Operate' },
]

function hasAction(perms: Permission[], module: ModuleDef, action: ActionType) {
  const required = module.actions[action]
  if (!required || required.length === 0) return null
  return required.every(p => perms.includes(p))
}

export function RolesPermissions() {
  const { data } = useApp()
  const [selectedRole, setSelectedRole] = useState<UserRole>('Super Admin')
  const currentPerms = data.rolePermissions[selectedRole] || []

  return (
    <div className="space-y-5">
      <PageHeader
        title="Roles & Permissions"
        description="View module-level permissions for each role. Permissions are read-only until role-management backend persistence is connected."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" disabled title="Role permission editing is not available in this client."><RotateCcw className="h-4 w-4" />Reset</Button>
            <Button disabled title="Role permission editing is not available in this client."><Save className="h-4 w-4" />Save Changes</Button>
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[280px_1fr]">
        <Card>
          <CardHeader><CardTitle>Roles</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {ALL_ROLES.map(role => (
              <button
                key={role}
                onClick={() => setSelectedRole(role)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2.5 text-left text-sm transition-colors ${selectedRole === role ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
              >
                <span className="font-medium">{role}</span>
                {selectedRole === role && <ShieldCheck className="h-4 w-4" />}
              </button>
            ))}
            <p className="pt-2 text-xs text-slate-500">Permissions are static client defaults and cannot be edited until a role-management backend is connected.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Permission Matrix</CardTitle>
              <p className="mt-1 text-xs text-slate-500">Role: <span className="font-medium text-slate-700">{selectedRole}</span></p>
            </div>
            <Badge value="Read-only" variant="secondary" />
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-slate-50/80 text-[11px] uppercase tracking-[0.08em] text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Module</th>
                    {ACTION_LABELS.map(a => <th key={a.key} className="px-4 py-3 text-center">{a.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {MODULES.map(module => (
                    <tr key={module.key} className="border-t border-slate-100">
                      <td className="px-5 py-3 font-medium text-slate-900">{module.label}</td>
                      {ACTION_LABELS.map(action => {
                        const state = hasAction(currentPerms, module, action.key)
                        return (
                          <td key={action.key} className="px-4 py-3 text-center">
                            {state === null ? (
                              <span className="text-slate-300">—</span>
                            ) : (
                              <Checkbox
                                checked={state}
                                disabled
                                onCheckedChange={() => {}}
                                aria-label={`${module.label} ${action.label} for ${selectedRole}`}
                              />
                            )}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

    </div>
  )
}
