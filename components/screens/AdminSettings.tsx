'use client'

import React, { useEffect, useState, useCallback, useRef } from 'react'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  Users, Building2, Plus, Trash2, X, AlertCircle, CheckSquare, Loader2, RefreshCw,
  Pencil, GripVertical, MonitorPlay,
} from 'lucide-react'
import { SCREEN_GROUPS, SCREENS } from '@/lib/constants/screens'

// ─── Types ────────────────────────────────────────────────────────────────────

interface Profile {
  id: string
  name: string
  email: string
  role: string
  department: string
}

interface Department {
  id: string
  name: string
  display_name: string
}

interface ChecklistItem {
  id: string
  department: string
  item: string
  mandatory: boolean
  sequence: number
  eta_value?: number | null
  eta_unit?: 'minutes' | 'hours' | 'days' | null
}

const AVAILABLE_ROLES = [
  'owner', 'sales', 'finance', 'engineering', 'planning', 'stores', 'purchase',
  'accounts', 'grn', 'incoming_qc', 'work_order', 'assembly', 'final_qc',
  'dispatch', 'qms', 'testing',
]

// ─── Sub-components ───────────────────────────────────────────────────────────

function LoadingRow({ cols }: { cols: number }) {
  return (
    <tr>
      <td colSpan={cols} className="px-4 py-6 text-center text-sm text-slate-500">
        <span className="flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading...
        </span>
      </td>
    </tr>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

export function AdminSettings() {
  // ── Users state
  const [users, setUsers] = useState<Profile[]>([])
  const [usersLoading, setUsersLoading] = useState(true)
  const [usersError, setUsersError] = useState<string | null>(null)

  // ── Departments state
  const [departments, setDepartments] = useState<Department[]>([])
  const [deptsLoading, setDeptsLoading] = useState(true)
  const [deptsError, setDeptsError] = useState<string | null>(null)

  // ── Checklist state
  const [checklistItems, setChecklistItems] = useState<ChecklistItem[]>([])
  const [checklistLoading, setChecklistLoading] = useState(false)
  const [selectedDept, setSelectedDept] = useState<string | null>(null)

  // ── Edit user state
  const [editingUser, setEditingUser] = useState<Profile | null>(null)
  const [editUserForm, setEditUserForm] = useState({ name: '', email: '', role: '', department: '' })
  const [editUserError, setEditUserError] = useState<string | null>(null)
  const [editUserLoading, setEditUserLoading] = useState(false)

  // ── Modal state
  const [showAddUserModal, setShowAddUserModal] = useState(false)
  const [showAddDeptModal, setShowAddDeptModal] = useState(false)
  const [showAddChecklistModal, setShowAddChecklistModal] = useState(false)
  const [editingItem, setEditingItem] = useState<ChecklistItem | null>(null)

  // ── Form state
  const [newUser, setNewUser] = useState({ name: '', email: '', password: '', role: 'sales', department: 'sales' })
  const [newDept, setNewDept] = useState({ name: '', display_name: '' })
  const [newChecklistItem, setNewChecklistItem] = useState('')
  const [newChecklistMandatory, setNewChecklistMandatory] = useState(false)
  const [newChecklistSequence, setNewChecklistSequence] = useState<number>(1)
  const [newChecklistEtaValue, setNewChecklistEtaValue] = useState<string>('')
  const [newChecklistEtaUnit, setNewChecklistEtaUnit] = useState<'minutes' | 'hours' | 'days'>('hours')

  // ── Edit form state
  const [editItem, setEditItem] = useState('')
  const [editMandatory, setEditMandatory] = useState(false)
  const [editSequence, setEditSequence] = useState<number>(1)
  const [editEtaValue, setEditEtaValue] = useState<string>('')
  const [editEtaUnit, setEditEtaUnit] = useState<'minutes' | 'hours' | 'days'>('hours')

  // ── Action loading
  const [actionLoading, setActionLoading] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  // ── Drag state
  const dragItemIndex = useRef<number | null>(null)
  const dragOverItemIndex = useRef<number | null>(null)

  // ── Screen Access state
  const [screenAccessMap, setScreenAccessMap] = useState<Record<string, string[]>>({})
  const [showAccessModal, setShowAccessModal] = useState(false)
  const [accessUser, setAccessUser] = useState<Profile | null>(null)
  const [accessSelectedKeys, setAccessSelectedKeys] = useState<Set<string>>(new Set())
  const [accessSaving, setAccessSaving] = useState(false)
  const [accessError, setAccessError] = useState<string | null>(null)

  // ─── Fetch helpers ─────────────────────────────────────────────────────────

  const fetchUsers = useCallback(async () => {
    setUsersLoading(true)
    setUsersError(null)
    try {
      const res = await fetch('/api/admin/users')
      const json = await res.json()
      if (!res.ok) { setUsersError(json.error); return }
      setUsers(json.users)
    } catch {
      setUsersError('Failed to load users.')
    } finally {
      setUsersLoading(false)
    }
  }, [])

  const fetchDepartments = useCallback(async () => {
    setDeptsLoading(true)
    setDeptsError(null)
    try {
      const res = await fetch('/api/admin/departments')
      const json = await res.json()
      if (!res.ok) { setDeptsError(json.error); return }
      setDepartments(json.departments)
    } catch {
      setDeptsError('Failed to load departments.')
    } finally {
      setDeptsLoading(false)
    }
  }, [])

  const fetchChecklistItems = useCallback(async (dept: string) => {
    setChecklistLoading(true)
    try {
      const res = await fetch(`/api/admin/checklist-items?department=${dept}`)
      const json = await res.json()
      if (!res.ok) return
      setChecklistItems(json.items)
    } finally {
      setChecklistLoading(false)
    }
  }, [])

  const fetchScreenAccess = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/screen-access')
      const json = await res.json()
      if (!res.ok) return
      const map: Record<string, string[]> = {}
      for (const row of json.access ?? []) {
        if (!map[row.user_id]) map[row.user_id] = []
        map[row.user_id].push(row.screen_key)
      }
      setScreenAccessMap(map)
    } catch {
      // Table may not exist yet if the migration script hasn't been run — ignore.
    }
  }, [])

  useEffect(() => {
    fetchUsers()
    fetchDepartments()
    fetchScreenAccess()
  }, [fetchUsers, fetchDepartments, fetchScreenAccess])

  useEffect(() => {
    if (selectedDept) fetchChecklistItems(selectedDept)
  }, [selectedDept, fetchChecklistItems])

  // Auto-suggest next sequence number when opening Add modal
  useEffect(() => {
    if (showAddChecklistModal) {
      const maxSeq = checklistItems.length > 0
        ? Math.max(...checklistItems.map(i => i.sequence))
        : 0
      setNewChecklistSequence(maxSeq + 1)
    }
  }, [showAddChecklistModal, checklistItems])

  // ─── User actions ────────────��────────────────────���────────────────────────

  const handleAddUser = async () => {
    setActionError(null)
    if (!newUser.name || !newUser.email || !newUser.password) {
      setActionError('Name, email and password are required.')
      return
    }
    if (newUser.password.length < 8) {
      setActionError('Password must be at least 8 characters.')
      return
    }
    setActionLoading(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newUser),
      })
      const json = await res.json()
      if (!res.ok) { setActionError(json.error); return }
      setShowAddUserModal(false)
      setNewUser({ name: '', email: '', password: '', role: 'sales', department: 'sales' })
      await fetchUsers()
    } catch {
      setActionError('Failed to add user.')
    } finally {
      setActionLoading(false)
    }
  }

  const handleOpenEditUser = (user: Profile) => {
    setEditingUser(user)
    setEditUserForm({ name: user.name, email: user.email, role: user.role, department: user.department })
    setEditUserError(null)
  }

  const handleSaveUser = async () => {
    if (!editingUser) return
    setEditUserError(null)
    if (!editUserForm.name.trim()) { setEditUserError('Name is required.'); return }
    setEditUserLoading(true)
    try {
      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingUser.id,
          name: editUserForm.name,
          role: editUserForm.role,
          department: editUserForm.department,
        }),
      })
      const json = await res.json()
      if (!res.ok) { setEditUserError(json.error); return }
      setEditingUser(null)
      await fetchUsers()
    } catch {
      setEditUserError('Failed to save user.')
    } finally {
      setEditUserLoading(false)
    }
  }

  const handleDeleteUser = async (userId: string) => {
    if (!confirm('Delete this user? This cannot be undone.')) return
    setActionLoading(true)
    try {
      const res = await fetch(`/api/admin/users?id=${userId}`, { method: 'DELETE' })
      const json = await res.json()
      if (!res.ok) { alert(json.error); return }
      await fetchUsers()
    } finally {
      setActionLoading(false)
    }
  }

  const handleUpdateUserDepartment = async (userId: string, dept: string) => {
    // Optimistic update
    setUsers(prev => prev.map(u => u.id === userId ? { ...u, department: dept } : u))
    await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: userId, department: dept }),
    })
  }

  // ─── Department actions ──���─────────────────────────────────────────────────

  const handleAddDept = async () => {
    setActionError(null)
    if (!newDept.display_name.trim()) {
      setActionError('Department name is required.')
      return
    }
    const name = newDept.display_name.toLowerCase().replace(/\s+/g, '_')
    setActionLoading(true)
    try {
      const res = await fetch('/api/admin/departments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, display_name: newDept.display_name }),
      })
      const json = await res.json()
      if (!res.ok) { setActionError(json.error); return }
      setShowAddDeptModal(false)
      setNewDept({ name: '', display_name: '' })
      await fetchDepartments()
    } catch {
      setActionError('Failed to add department.')
    } finally {
      setActionLoading(false)
    }
  }

  const handleDeleteDept = async (id: string) => {
    if (!confirm('Delete this department?')) return
    const res = await fetch(`/api/admin/departments?id=${id}`, { method: 'DELETE' })
    if (res.ok) await fetchDepartments()
  }

  // ─── Screen Access actions ─────────────────────────────────────────────────

  const handleOpenAccess = (user: Profile) => {
    setAccessUser(user)
    setAccessSelectedKeys(new Set(screenAccessMap[user.id] || []))
    setAccessError(null)
    setShowAccessModal(true)
  }

  const toggleAccessKey = (key: string) => {
    setAccessSelectedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const handleSaveAccess = async () => {
    if (!accessUser) return
    setAccessError(null)
    setAccessSaving(true)
    try {
      const res = await fetch('/api/admin/screen-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: accessUser.id, screenKeys: Array.from(accessSelectedKeys) }),
      })
      const json = await res.json()
      if (!res.ok) { setAccessError(json.error); return }
      setShowAccessModal(false)
      await fetchScreenAccess()
    } catch {
      setAccessError('Failed to save screen access.')
    } finally {
      setAccessSaving(false)
    }
  }

  // ─── Checklist actions ─────────────────────────────────────────────────────

  const handleAddChecklistItem = async () => {
    setActionError(null)
    if (!newChecklistItem.trim() || !selectedDept) return
    setActionLoading(true)
    try {
      const res = await fetch('/api/admin/checklist-items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          department: selectedDept,
          item: newChecklistItem,
          mandatory: newChecklistMandatory,
          sequence: newChecklistSequence,
          eta_value: newChecklistEtaValue === '' ? null : Number(newChecklistEtaValue),
          eta_unit: newChecklistEtaValue === '' ? null : newChecklistEtaUnit,
        }),
      })
      const json = await res.json()
      if (!res.ok) { setActionError(json.error); return }
      setShowAddChecklistModal(false)
      setNewChecklistItem('')
      setNewChecklistMandatory(false)
      setNewChecklistEtaValue('')
      setNewChecklistEtaUnit('hours')
      await fetchChecklistItems(selectedDept)
    } catch {
      setActionError('Failed to add item.')
    } finally {
      setActionLoading(false)
    }
  }

  const handleDeleteChecklistItem = async (id: string) => {
    const res = await fetch(`/api/admin/checklist-items?id=${id}`, { method: 'DELETE' })
    if (res.ok && selectedDept) await fetchChecklistItems(selectedDept)
  }

  const handleOpenEdit = (item: ChecklistItem) => {
    setEditingItem(item)
    setEditItem(item.item)
    setEditMandatory(item.mandatory)
    setEditSequence(item.sequence)
    setEditEtaValue(item.eta_value != null ? String(item.eta_value) : '')
    setEditEtaUnit(item.eta_unit ?? 'hours')
    setActionError(null)
  }

  const handleSaveEdit = async () => {
    if (!editingItem || !editItem.trim()) return
    setActionError(null)
    setActionLoading(true)
    try {
      const res = await fetch('/api/admin/checklist-items', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingItem.id,
          item: editItem,
          mandatory: editMandatory,
          sequence: editSequence,
          eta_value: editEtaValue === '' ? null : Number(editEtaValue),
          eta_unit: editEtaValue === '' ? null : editEtaUnit,
        }),
      })
      const json = await res.json()
      if (!res.ok) { setActionError(json.error); return }
      setEditingItem(null)
      if (selectedDept) await fetchChecklistItems(selectedDept)
    } catch {
      setActionError('Failed to update item.')
    } finally {
      setActionLoading(false)
    }
  }

  // ─── Drag & drop handlers ───────────────────────────���──────────────────────

  const handleDragStart = (index: number) => {
    dragItemIndex.current = index
  }

  const handleDragEnter = (index: number) => {
    dragOverItemIndex.current = index
    // Visual feedback: reorder optimistically in state
    if (dragItemIndex.current === null || dragItemIndex.current === index) return
    setChecklistItems(prev => {
      const updated = [...prev]
      const dragged = updated.splice(dragItemIndex.current!, 1)[0]
      updated.splice(index, 0, dragged)
      dragItemIndex.current = index
      return updated
    })
  }

  const handleDragEnd = async () => {
    dragOverItemIndex.current = null
    dragItemIndex.current = null
    // Persist new order: assign sequential sequence numbers based on current visual order
    const reordered = checklistItems.map((item, idx) => ({ id: item.id, sequence: idx + 1 }))
    // Optimistic update local state
    setChecklistItems(prev => prev.map((item, idx) => ({ ...item, sequence: idx + 1 })))
    await fetch('/api/admin/checklist-items', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reorder: reordered }),
    })
  }

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto space-y-8">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-slate-900 mb-2">Admin Settings</h1>
          <p className="text-slate-600">Manage users, departments, checklists, and screen access</p>
        </div>

        {/* ── Users + Departments Grid ── */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">

          {/* Users */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <Users className="w-6 h-6 text-blue-600" />
                <h2 className="text-2xl font-bold text-slate-900">Users</h2>
                <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{users.length}</span>
              </div>
              <div className="flex gap-2">
                <button onClick={fetchUsers} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
                  <RefreshCw className="w-4 h-4" />
                </button>
                <Button onClick={() => { setActionError(null); setShowAddUserModal(true) }} className="bg-blue-600 hover:bg-blue-700 gap-2">
                  <Plus className="w-4 h-4" /> Add User
                </Button>
              </div>
            </div>

            {usersError && (
              <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" /> {usersError}
              </div>
            )}

            <Card className="overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b">
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Name</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Role</th>
                      <th className="px-4 py-3 text-left font-semibold text-slate-700">Dept</th>
                      <th className="px-4 py-3 text-center font-semibold text-slate-700">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usersLoading ? (
                      <LoadingRow cols={4} />
                    ) : users.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">No users found.</td>
                      </tr>
                    ) : (
                      users.map(user => (
                        <tr key={user.id} className="border-b hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">{user.name}</div>
                            <div className="text-xs text-slate-500">{user.email}</div>
                          </td>
                          <td className="px-4 py-3">
                            <span className="bg-purple-100 text-purple-700 text-xs font-semibold px-2 py-1 rounded">{user.role}</span>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              value={user.department}
                              onChange={e => handleUpdateUserDepartment(user.id, e.target.value)}
                              className="px-2 py-1 border border-slate-300 rounded text-xs font-medium"
                            >
                              {departments.map(d => (
                                <option key={d.id} value={d.name}>{d.display_name}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                onClick={() => handleOpenEditUser(user)}
                                className="text-slate-400 hover:text-blue-600 p-1"
                                title="Edit user"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDeleteUser(user.id)}
                                className="text-red-500 hover:text-red-700 p-1"
                                disabled={actionLoading}
                                title="Delete user"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {/* Departments */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <Building2 className="w-6 h-6 text-green-600" />
                <h2 className="text-2xl font-bold text-slate-900">Departments</h2>
                <span className="bg-green-100 text-green-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{departments.length}</span>
              </div>
              <Button onClick={() => { setActionError(null); setShowAddDeptModal(true) }} className="bg-green-600 hover:bg-green-700 gap-2">
                <Plus className="w-4 h-4" /> Add Dept
              </Button>
            </div>

            {deptsError && (
              <div className="mb-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" /> {deptsError}
              </div>
            )}

            <Card className="p-4">
              {deptsLoading ? (
                <div className="flex items-center justify-center py-8 gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                  {departments.map(dept => {
                    const count = users.filter(u => u.department === dept.name).length
                    return (
                      <div key={dept.id} className="p-3 bg-gradient-to-br from-slate-50 to-slate-100 rounded-lg border border-slate-200 flex items-start justify-between">
                        <div>
                          <h3 className="font-semibold text-slate-900 text-sm">{dept.display_name}</h3>
                          <p className="text-xs text-slate-500 mt-0.5">{count} user{count !== 1 ? 's' : ''}</p>
                        </div>
                        <button
                          onClick={() => handleDeleteDept(dept.id)}
                          className="text-slate-400 hover:text-red-600 p-0.5 flex-shrink-0"
                          title="Delete department"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </Card>
          </div>
        </div>

        {/* ── Checklist Management ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <CheckSquare className="w-6 h-6 text-blue-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Checklist Management</h2>
                <p className="text-sm text-slate-600 mt-1">Add custom checklist items per department. Drag to reorder.</p>
              </div>
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-semibold text-slate-700 mb-3">Select Department</label>
            <div className="flex flex-wrap gap-2">
              {departments.map(dept => (
                <button
                  key={dept.id}
                  onClick={() => setSelectedDept(dept.name)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium transition-all ${selectedDept === dept.name ? 'bg-blue-600 text-white shadow-md' : 'bg-slate-200 text-slate-700 hover:bg-slate-300'}`}
                >
                  {dept.display_name}
                </button>
              ))}
            </div>
          </div>

          {selectedDept && (
            <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900">
                  Items: {departments.find(d => d.name === selectedDept)?.display_name}
                </h3>
                <Button
                  onClick={() => { setActionError(null); setShowAddChecklistModal(true) }}
                  className="bg-blue-600 hover:bg-blue-700 gap-2"
                  size="sm"
                >
                  <Plus className="w-4 h-4" /> Add Item
                </Button>
              </div>

              {checklistLoading ? (
                <div className="flex items-center justify-center py-6 gap-2 text-slate-500 text-sm">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                </div>
              ) : checklistItems.length === 0 ? (
                <p className="text-sm text-slate-500 italic p-3 bg-white rounded-lg">No items added yet</p>
              ) : (
                <div className="space-y-2">
                  {checklistItems.map((item, index) => (
                    <div
                      key={item.id}
                      draggable
                      onDragStart={() => handleDragStart(index)}
                      onDragEnter={() => handleDragEnter(index)}
                      onDragEnd={handleDragEnd}
                      onDragOver={e => e.preventDefault()}
                      className="flex items-center justify-between p-3 bg-white rounded-lg border border-slate-200 cursor-grab active:cursor-grabbing select-none hover:border-slate-300 hover:shadow-sm transition-all"
                    >
                      {/* Drag handle + sequence badge */}
                      <div className="flex items-center gap-2 flex-shrink-0 mr-2">
                        <GripVertical className="w-4 h-4 text-slate-400" />
                        <span className="text-xs font-bold text-slate-400 w-5 text-center">{item.sequence}</span>
                      </div>

                      {/* Item text */}
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="w-5 h-5 rounded border-2 border-slate-300 flex-shrink-0" />
                        <span className="text-sm text-slate-700 truncate">{item.item}</span>
                        {item.mandatory && (
                          <span className="text-xs bg-red-100 text-red-700 px-2 py-0.5 rounded font-semibold flex-shrink-0">Required</span>
                        )}
                        {item.eta_value != null && item.eta_unit && (
                          <span className="text-xs bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded font-semibold flex-shrink-0">
                            ETA: {item.eta_value} {item.eta_unit}
                          </span>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1 flex-shrink-0 ml-2">
                        <button
                          onClick={() => handleOpenEdit(item)}
                          className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                          title="Edit item"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDeleteChecklistItem(item.id)}
                          className="text-red-600 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                          title="Delete item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="mt-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-xs text-blue-700">
                  <strong>Note:</strong> Items marked as Required cannot be skipped during execution. Drag rows to reorder — sequence is saved automatically.
                </p>
              </div>
            </div>
          )}
        </Card>

        {/* ── Screen Access ── */}
        <Card className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <MonitorPlay className="w-6 h-6 text-teal-600" />
              <div>
                <h2 className="text-2xl font-bold text-slate-900">Screen Access</h2>
                <p className="text-sm text-slate-600 mt-0.5">
                  Restrict which screens appear in a user&apos;s sidebar. Leave a user with no screens
                  selected to keep their normal role-based access.
                </p>
              </div>
            </div>
            <button onClick={fetchScreenAccess} className="p-2 text-slate-400 hover:text-slate-600" title="Refresh">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-100 border-b">
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Name</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Role</th>
                  <th className="px-4 py-3 text-left font-semibold text-slate-700">Sidebar Access</th>
                  <th className="px-4 py-3 text-center font-semibold text-slate-700">Action</th>
                </tr>
              </thead>
              <tbody>
                {usersLoading ? (
                  <LoadingRow cols={4} />
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-sm text-slate-500">No users found.</td>
                  </tr>
                ) : (
                  users.map(user => {
                    const assignedCount = screenAccessMap[user.id]?.length ?? 0
                    return (
                      <tr key={user.id} className="border-b hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-900">{user.name}</div>
                          <div className="text-xs text-slate-500">{user.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className="bg-purple-100 text-purple-700 text-xs font-semibold px-2 py-1 rounded">{user.role}</span>
                        </td>
                        <td className="px-4 py-3">
                          {assignedCount > 0 ? (
                            <span className="bg-teal-100 text-teal-700 text-xs font-semibold px-2 py-1 rounded">
                              {assignedCount} screen{assignedCount !== 1 ? 's' : ''} assigned
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 italic">Default (role-based)</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => handleOpenAccess(user)}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50 transition-colors"
                            title="Manage screen access"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      {/* ── Add User Modal ── */}
      {showAddUserModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Add New User</h2>
                <button onClick={() => { setShowAddUserModal(false); setActionError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={newUser.name}
                    onChange={e => setNewUser(p => ({ ...p, name: e.target.value }))}
                    placeholder="Enter full name"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>
                  <input
                    type="email"
                    value={newUser.email}
                    onChange={e => setNewUser(p => ({ ...p, email: e.target.value }))}
                    placeholder="user@vithram.com"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
                  <input
                    type="password"
                    value={newUser.password}
                    onChange={e => setNewUser(p => ({ ...p, password: e.target.value }))}
                    placeholder="Min. 8 characters"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Role *</label>
                  <select
                    value={newUser.role}
                    onChange={e => setNewUser(p => ({ ...p, role: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  >
                    {AVAILABLE_ROLES.map(role => (
                      <option key={role} value={role}>{role}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Department *</label>
                  <select
                    value={newUser.department}
                    onChange={e => setNewUser(p => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.display_name}</option>
                    ))}
                  </select>
                </div>
                {actionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{actionError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleAddUser} className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={actionLoading}>
                    {actionLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Add User'}
                  </Button>
                  <Button onClick={() => { setShowAddUserModal(false); setActionError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add Department Modal ── */}
      {showAddDeptModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Add Department</h2>
                <button onClick={() => { setShowAddDeptModal(false); setActionError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Display Name *</label>
                  <input
                    type="text"
                    value={newDept.display_name}
                    onChange={e => setNewDept(p => ({ ...p, display_name: e.target.value }))}
                    placeholder="e.g., Quality Assurance"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-green-500 focus:border-transparent text-sm"
                  />
                  <p className="text-xs text-slate-500 mt-1">Internal key will be auto-generated from the name.</p>
                </div>
                {actionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{actionError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleAddDept} className="flex-1 bg-green-600 hover:bg-green-700" disabled={actionLoading}>
                    {actionLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Add'}
                  </Button>
                  <Button onClick={() => { setShowAddDeptModal(false); setActionError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Add Checklist Item Modal ── */}
      {showAddChecklistModal && selectedDept && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Add Checklist Item</h2>
                <button onClick={() => { setShowAddChecklistModal(false); setActionError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Item Description *</label>
                  <textarea
                    value={newChecklistItem}
                    onChange={e => setNewChecklistItem(e.target.value)}
                    placeholder="Enter the checklist item description"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm h-20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Sequence Number</label>
                  <input
                    type="number"
                    min={1}
                    value={newChecklistSequence}
                    onChange={e => setNewChecklistSequence(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                  <p className="text-xs text-slate-500 mt-1">Controls the display order. You can also drag items to reorder after adding.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">ETA (from order creation)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={newChecklistEtaValue}
                      onChange={e => setNewChecklistEtaValue(e.target.value)}
                      placeholder="e.g. 2"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                    />
                    <select
                      value={newChecklistEtaUnit}
                      onChange={e => setNewChecklistEtaUnit(e.target.value as 'minutes' | 'hours' | 'days')}
                      className="px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white"
                    >
                      <option value="minutes">Minutes</option>
                      <option value="hours">Hours</option>
                      <option value="days">Days</option>
                    </select>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Optional. On department order pages, this item's due time is counted from when the order was created and turns red once crossed.</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="mandatory"
                    checked={newChecklistMandatory}
                    onChange={e => setNewChecklistMandatory(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <label htmlFor="mandatory" className="text-sm font-medium text-slate-700">Make this item mandatory</label>
                </div>
                {actionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{actionError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleAddChecklistItem} className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={actionLoading}>
                    {actionLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Add Item'}
                  </Button>
                  <Button onClick={() => { setShowAddChecklistModal(false); setActionError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Edit User Modal ── */}
      {editingUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="text-lg font-bold text-slate-900">Edit User</h2>
                <button onClick={() => { setEditingUser(null); setEditUserError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Name *</label>
                  <input
                    type="text"
                    value={editUserForm.name}
                    onChange={e => setEditUserForm(p => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={editUserForm.email}
                    disabled
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-50 text-slate-400 text-sm cursor-not-allowed"
                  />
                  <p className="text-xs text-slate-400 mt-1">Email cannot be changed here.</p>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Role</label>
                  <select
                    value={editUserForm.role}
                    onChange={e => setEditUserForm(p => ({ ...p, role: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  >
                    {AVAILABLE_ROLES.map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Department</label>
                  <select
                    value={editUserForm.department}
                    onChange={e => setEditUserForm(p => ({ ...p, department: e.target.value }))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.display_name}</option>
                    ))}
                  </select>
                </div>
                {editUserError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{editUserError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleSaveUser} className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={editUserLoading}>
                    {editUserLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Changes'}
                  </Button>
                  <Button onClick={() => { setEditingUser(null); setEditUserError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Edit Checklist Item Modal ── */}
      {editingItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-md">
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Edit Checklist Item</h2>
                <button onClick={() => { setEditingItem(null); setActionError(null) }} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Item Description *</label>
                  <textarea
                    value={editItem}
                    onChange={e => setEditItem(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm h-20"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Sequence Number</label>
                  <input
                    type="number"
                    min={1}
                    value={editSequence}
                    onChange={e => setEditSequence(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">ETA (from order creation)</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={0}
                      value={editEtaValue}
                      onChange={e => setEditEtaValue(e.target.value)}
                      placeholder="e.g. 2"
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                    />
                    <select
                      value={editEtaUnit}
                      onChange={e => setEditEtaUnit(e.target.value as 'minutes' | 'hours' | 'days')}
                      className="px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm bg-white"
                    >
                      <option value="minutes">Minutes</option>
                      <option value="hours">Hours</option>
                      <option value="days">Days</option>
                    </select>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Leave the number empty to remove the ETA from this item.</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="edit-mandatory"
                    checked={editMandatory}
                    onChange={e => setEditMandatory(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300"
                  />
                  <label htmlFor="edit-mandatory" className="text-sm font-medium text-slate-700">Make this item mandatory</label>
                </div>
                {actionError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{actionError}</div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button onClick={handleSaveEdit} className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={actionLoading}>
                    {actionLoading ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Changes'}
                  </Button>
                  <Button onClick={() => { setEditingItem(null); setActionError(null) }} variant="outline" className="flex-1">Cancel</Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ── Screen Access Modal ── */}
      {showAccessModal && accessUser && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <Card className="w-full max-w-2xl max-h-[85vh] flex flex-col">
            <div className="p-6 flex flex-col overflow-hidden flex-1">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-lg font-bold text-slate-900">Screen Access — {accessUser.name}</h2>
                <button
                  onClick={() => { setShowAccessModal(false); setAccessError(null) }}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Select the screens this user is allowed to see in the sidebar. If none are selected,
                the user keeps their normal role-based access.
              </p>

              <div className="flex items-center gap-3 mb-3">
                <button
                  onClick={() => setAccessSelectedKeys(new Set(SCREENS.map(s => s.key)))}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700"
                >
                  Select all
                </button>
                <span className="text-slate-300">|</span>
                <button
                  onClick={() => setAccessSelectedKeys(new Set())}
                  className="text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  Clear all
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-5 pr-1">
                {SCREEN_GROUPS.map(group => (
                  <div key={group.label}>
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">{group.label}</h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      {group.screens.map(screen => (
                        <label
                          key={screen.key}
                          className="flex items-center gap-2 text-sm text-slate-700 p-1.5 rounded hover:bg-slate-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={accessSelectedKeys.has(screen.key)}
                            onChange={() => toggleAccessKey(screen.key)}
                            className="w-4 h-4 rounded border-slate-300 flex-shrink-0"
                          />
                          <span className="truncate">{screen.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}

                {/* Departments group — built dynamically from the live departments
                    list (not in SCREEN_GROUPS since departments are DB records,
                    not static screens). Assigning specific departments here only
                    takes effect for a user once at least one department box is
                    checked for them; until then everyone with "Departments" access
                    keeps seeing every department, exactly as before this change. */}
                {departments.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Departments</h3>
                    <div className="grid grid-cols-2 gap-1.5">
                      {departments.map(dept => {
                        const key = `/dashboard/departments/${dept.name}`
                        return (
                          <label
                            key={key}
                            className="flex items-center gap-2 text-sm text-slate-700 p-1.5 rounded hover:bg-slate-50 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={accessSelectedKeys.has(key)}
                              onChange={() => toggleAccessKey(key)}
                              className="w-4 h-4 rounded border-slate-300 flex-shrink-0"
                            />
                            <span className="truncate">{dept.display_name}</span>
                          </label>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>

              {accessError && (
                <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm">{accessError}</div>
              )}

              <div className="flex gap-2 pt-4 mt-3 border-t border-slate-100">
                <Button onClick={handleSaveAccess} className="flex-1 bg-blue-600 hover:bg-blue-700" disabled={accessSaving}>
                  {accessSaving ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : 'Save Access'}
                </Button>
                <Button
                  onClick={() => { setShowAccessModal(false); setAccessError(null) }}
                  variant="outline"
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
