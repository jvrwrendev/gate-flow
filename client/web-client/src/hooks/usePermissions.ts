import { useEffect, useMemo, useState } from 'react'
import { useApp } from '@/context/AppContext'
import { SESSION_EVENT, getCurrentSessionUser } from '@/auth/session'
import type { Permission, UserRole } from '@/types'
import { canAssignRole, canManageRolePermissions, canManageUser, getRolePermissions, hasPermission } from '@/auth/permissions'

export function usePermissions() {
  const { data } = useApp()
  const [user, setUser] = useState(getCurrentSessionUser)

  useEffect(() => {
    const sync = () => setUser(getCurrentSessionUser())
    window.addEventListener(SESSION_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(SESSION_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const role = user?.role
  return useMemo(() => ({
    user,
    role,
    permissions: getRolePermissions(data, role),
    hasPermission: (permission: Permission) => hasPermission(data, role, permission),
    can: (permission: Permission) => hasPermission(data, role, permission),
    canManageUser: (targetRole: UserRole) => canManageUser(role, targetRole),
    canAssignRole: (targetRole: UserRole) => canAssignRole(role, targetRole),
    canManageRolePermissions: () => canManageRolePermissions(role),
  }), [data, role, user])
}
