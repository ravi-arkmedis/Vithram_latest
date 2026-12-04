'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { Loader2, MapPin, Pencil, Plus, Star, Trash2 } from 'lucide-react'

interface SupplierAddress {
  id: string
  label: string
  address_line1: string
  address_line2: string | null
  city: string | null
  state: string | null
  pincode: string | null
  country: string | null
  is_default: boolean
}

const emptyForm = {
  label: '', address_line1: '', address_line2: '',
  city: '', state: '', pincode: '', country: 'India',
}

const fetcher = async (url: string) => {
  const res = await fetch(url)
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error ?? 'Failed to load addresses.')
  return json.addresses as SupplierAddress[]
}

const inputCls =
  'w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent text-sm'

export function SupplierAddressManager({ supplierId }: { supplierId: string }) {
  const url = `/api/admin/supplier-vendors/${supplierId}/addresses`
  const { data: addresses, error: loadError, isLoading, mutate } = useSWR(url, fetcher)

  const [editingId, setEditingId] = useState<string | 'new' | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [makeDefault, setMakeDefault] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function openNew() {
    setForm(emptyForm)
    setMakeDefault(false)
    setError(null)
    setEditingId('new')
  }

  function openEdit(a: SupplierAddress) {
    setForm({
      label: a.label,
      address_line1: a.address_line1,
      address_line2: a.address_line2 ?? '',
      city: a.city ?? '',
      state: a.state ?? '',
      pincode: a.pincode ?? '',
      country: a.country ?? 'India',
    })
    setMakeDefault(a.is_default)
    setError(null)
    setEditingId(a.id)
  }

  async function call(method: 'POST' | 'PATCH' | 'DELETE', body?: object, query = '') {
    const res = await fetch(`${url}${query}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    const json = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(json.error ?? 'Request failed.')
    return json
  }

  async function handleSave() {
    if (!form.label.trim()) { setError('Location name is required.'); return }
    if (!form.address_line1.trim()) { setError('Address line 1 is required.'); return }
    setBusy(true)
    setError(null)
    try {
      if (editingId === 'new') {
        await call('POST', { ...form, is_default: makeDefault })
      } else {
        await call('PATCH', { address_id: editingId, ...form, ...(makeDefault ? { is_default: true } : {}) })
      }
      setEditingId(null)
      await mutate()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleSetDefault(a: SupplierAddress) {
    setBusy(true)
    setError(null)
    try {
      await call('PATCH', { address_id: a.id, is_default: true })
      await mutate()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleDelete(a: SupplierAddress) {
    if (!confirm(`Delete the address "${a.label}"?`)) return
    setBusy(true)
    setError(null)
    try {
      await call('DELETE', undefined, `?address_id=${encodeURIComponent(a.id)}`)
      await mutate()
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const field = (key: keyof typeof emptyForm, label: string, required = false, className = '') => (
    <div className={className}>
      <label className="block text-xs font-medium text-slate-600 mb-1">
        {label}{required ? ' *' : ''}
      </label>
      <input
        type="text"
        value={form[key]}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
        className={inputCls}
      />
    </div>
  )

  return (
    <div className="border border-slate-200 rounded-lg p-4 bg-slate-50/60">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-amber-600" />
          <h3 className="text-sm font-semibold text-slate-800">Addresses</h3>
        </div>
        {editingId === null && (
          <button
            type="button"
            onClick={openNew}
            className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-800"
          >
            <Plus className="w-3.5 h-3.5" /> Add address
          </button>
        )}
      </div>

      {isLoading && <p className="text-xs text-slate-500">Loading addresses…</p>}
      {loadError && <p className="text-xs text-red-600">{loadError.message}</p>}

      {!isLoading && !loadError && (addresses?.length ?? 0) === 0 && editingId === null && (
        <p className="text-xs text-slate-500">
          No addresses yet. Add one so it can be selected on Purchase Orders.
        </p>
      )}

      <ul className="space-y-2">
        {addresses?.map(a => (
          <li key={a.id} className="flex items-start gap-3 bg-white border border-slate-200 rounded-lg px-3 py-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-slate-800 flex items-center gap-2">
                {a.label}
                {a.is_default && (
                  <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
                    Default
                  </span>
                )}
              </p>
              <p className="text-xs text-slate-500 text-pretty">
                {[a.address_line1, a.address_line2, a.city, a.state, a.pincode, a.country].filter(Boolean).join(', ')}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {!a.is_default && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSetDefault(a)}
                  title="Set as default"
                  aria-label={`Set ${a.label} as default`}
                  className="p-1 text-slate-400 hover:text-amber-600 disabled:opacity-50"
                >
                  <Star className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => openEdit(a)}
                title="Edit"
                aria-label={`Edit ${a.label}`}
                className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-50"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDelete(a)}
                title="Delete"
                aria-label={`Delete ${a.label}`}
                className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      {editingId !== null && (
        <div className="mt-3 bg-white border border-slate-200 rounded-lg p-3 space-y-3">
          <p className="text-xs font-semibold text-slate-700">
            {editingId === 'new' ? 'New address' : 'Edit address'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {field('label', 'Location name', true, 'col-span-2')}
            {field('address_line1', 'Address line 1', true, 'col-span-2')}
            {field('address_line2', 'Address line 2', false, 'col-span-2')}
            {field('city', 'City')}
            {field('state', 'State')}
            {field('pincode', 'Pincode')}
            {field('country', 'Country')}
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={makeDefault}
              disabled={editingId !== 'new' && makeDefault && addresses?.find(a => a.id === editingId)?.is_default}
              onChange={e => setMakeDefault(e.target.checked)}
            />
            Set as default address
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium disabled:opacity-50 inline-flex items-center gap-1"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save address
            </button>
            <button
              type="button"
              onClick={() => { setEditingId(null); setError(null) }}
              disabled={busy}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {editingId === null && error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  )
}
