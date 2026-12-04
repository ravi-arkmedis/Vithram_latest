'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { CreditCard, Plus, Pencil, Trash2, Ban, Power, Check, X, AlertCircle, Loader2 } from 'lucide-react'

interface PaymentTerm {
  id: string
  name: string
  status: 'active' | 'inactive'
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json()
  if (!res.ok) throw new Error(json.error || 'Failed to load payment terms.')
  return json.paymentTerms as PaymentTerm[]
}

export function PaymentTermsMasterCard() {
  const { data, error: loadError, isLoading, mutate } = useSWR('/api/payment-terms', fetcher)
  const terms = data ?? []

  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function send(url: string, method: string, body?: unknown) {
    setBusy(true)
    setError(null)
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(json.error || 'Request failed.')
        return false
      }
      await mutate()
      return true
    } finally {
      setBusy(false)
    }
  }

  async function handleAdd() {
    if (!newName.trim()) return
    if (await send('/api/payment-terms', 'POST', { name: newName })) setNewName('')
  }

  async function handleSaveEdit() {
    if (!editingId) return
    if (await send(`/api/payment-terms/${editingId}`, 'PATCH', { name: editingName })) setEditingId(null)
  }

  async function handleToggle(term: PaymentTerm) {
    await send(`/api/payment-terms/${term.id}`, 'PATCH', {
      status: term.status === 'active' ? 'inactive' : 'active',
    })
  }

  async function handleDelete(term: PaymentTerm) {
    if (!window.confirm('Delete this payment term? Saved quotations are not affected.')) return
    await send(`/api/payment-terms/${term.id}`, 'DELETE')
  }

  const shownError = error || (loadError ? (loadError as Error).message : null)

  return (
    <Card className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <CreditCard className="w-6 h-6 text-indigo-600" />
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Payment Terms Master</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Standard payment term texts offered in the Sales Quotation dropdown.
          </p>
        </div>
        <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2.5 py-0.5 rounded-full">{terms.length}</span>
      </div>

      {shownError && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {shownError}
        </div>
      )}

      <div className="flex gap-2 mb-4">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleAdd()
          }}
          placeholder="e.g. 50% advance, balance against delivery"
          className="flex-1 border border-slate-300 rounded-md px-3 py-2 text-sm text-slate-900 bg-white"
        />
        <Button onClick={handleAdd} disabled={busy || !newName.trim()} className="bg-indigo-600 hover:bg-indigo-700 gap-2">
          <Plus className="w-4 h-4" /> Add Payment Term
        </Button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-100 border-b">
              <th className="px-4 py-3 text-left font-semibold text-slate-700 w-10">SL</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-700">Payment Term</th>
              <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
              <th className="px-4 py-3 text-center font-semibold text-slate-700">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center">
                  <Loader2 className="w-5 h-5 animate-spin inline text-slate-400" />
                </td>
              </tr>
            ) : terms.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-sm text-slate-500 italic">
                  No payment terms added yet.
                </td>
              </tr>
            ) : (
              terms.map((term, index) => (
                <tr key={term.id} className="border-b hover:bg-slate-50">
                  <td className="px-4 py-3 text-slate-500 text-xs font-medium">{index + 1}</td>
                  <td className="px-4 py-3 text-slate-900">
                    {editingId === term.id ? (
                      <input
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing) handleSaveEdit()
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                        className="w-full border border-slate-300 rounded-md px-2 py-1 text-sm text-slate-900 bg-white"
                        autoFocus
                      />
                    ) : (
                      term.name
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-semibold px-2 py-1 rounded ${
                        term.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {term.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-center gap-1">
                      {editingId === term.id ? (
                        <>
                          <button
                            onClick={handleSaveEdit}
                            disabled={busy}
                            className="text-green-600 hover:text-green-700 p-1 rounded hover:bg-green-50"
                            title="Save"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => setEditingId(null)}
                            className="text-slate-500 hover:text-slate-700 p-1 rounded hover:bg-slate-100"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => {
                              setEditingId(term.id)
                              setEditingName(term.name)
                            }}
                            className="text-blue-500 hover:text-blue-700 p-1 rounded hover:bg-blue-50"
                            title="Edit payment term"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleToggle(term)}
                            disabled={busy}
                            className={`p-1 rounded ${
                              term.status === 'active'
                                ? 'text-amber-600 hover:bg-amber-50'
                                : 'text-green-600 hover:bg-green-50'
                            }`}
                            title={term.status === 'active' ? 'Deactivate' : 'Reactivate'}
                          >
                            {term.status === 'active' ? <Ban className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                          </button>
                          <button
                            onClick={() => handleDelete(term)}
                            disabled={busy}
                            className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50"
                            title="Delete payment term"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
