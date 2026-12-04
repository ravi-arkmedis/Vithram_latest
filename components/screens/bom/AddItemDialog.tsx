'use client'

import React, { useMemo, useState } from 'react'
import { ArrowLeft, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { BomInventoryItem } from '@/lib/bom-excel'

const ITEM_TYPE_GROUPS = [
  'Raw Material',
  'In-House Component',
  'Bought-Out Component',
  'Consumable',
  'Packing Material',
] as const

function key(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * Temporary selection popup. Step 1: pick an Inventory Item Type group. Step 2: tick one or
 * more Active Items of that group (search by Item Code or Item Name) and "Add selected".
 * `single` is used to replace one existing row's Item. Nothing is saved by selecting.
 */
export function AddItemDialog({
  items,
  loading,
  single = false,
  onCancel,
  onAdd,
}: {
  items: BomInventoryItem[]
  loading: boolean
  single?: boolean
  onCancel: () => void
  onAdd: (selected: BomInventoryItem[]) => void
}) {
  const [group, setGroup] = useState<(typeof ITEM_TYPE_GROUPS)[number] | null>(null)
  const [query, setQuery] = useState('')
  const [checked, setChecked] = useState<string[]>([])

  const activeByGroup = useMemo(() => {
    const map = new Map<string, BomInventoryItem[]>()
    for (const g of ITEM_TYPE_GROUPS) map.set(g, [])
    for (const it of items) {
      if (it.status.trim().toLowerCase() !== 'active') continue
      const g = ITEM_TYPE_GROUPS.find((name) => key(name) === key(it.item_type_name))
      if (g) map.get(g)!.push(it)
    }
    return map
  }, [items])

  const groupItems = group ? (activeByGroup.get(group) ?? []) : []
  const q = query.trim().toLowerCase()
  const visible = q
    ? groupItems.filter((it) => it.item_code.toLowerCase().includes(q) || it.item_name.toLowerCase().includes(q))
    : groupItems

  function toggle(id: string) {
    setChecked((prev) => {
      if (single) return prev.includes(id) ? [] : [id]
      return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    })
  }

  function chooseGroup(g: (typeof ITEM_TYPE_GROUPS)[number]) {
    setGroup(g)
    setQuery('')
    setChecked([])
  }

  const selectedItems = groupItems.filter((it) => checked.includes(it.id))

  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-3xl p-6 gap-4">
        <DialogHeader>
          <DialogTitle className="text-base">{single ? 'Change Inventory Item' : 'Add Item'}</DialogTitle>
          <DialogDescription>
            {group
              ? `Active ${group} items. Tick ${single ? 'the item to use' : 'the items to add'}, then confirm.`
              : 'Choose an Item Type to see its active Inventory Items.'}
          </DialogDescription>
        </DialogHeader>

        {!group ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {ITEM_TYPE_GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => chooseGroup(g)}
                disabled={loading}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-4 text-left hover:border-blue-500 hover:bg-blue-50 transition-colors disabled:opacity-60"
              >
                <span className="text-sm font-semibold text-slate-900">{g}</span>
                <span className="text-xs text-slate-500">
                  {loading ? '…' : `${activeByGroup.get(g)?.length ?? 0} active`}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => setGroup(null)}>
                <ArrowLeft className="w-3.5 h-3.5" />
                Item Types
              </Button>
              <span className="text-sm font-semibold text-slate-800">{group}</span>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by Item Code or Item Name"
                autoFocus
                className="w-full border border-slate-300 rounded-md pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
            <div className="max-h-[50vh] overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
              {visible.length === 0 ? (
                <p className="px-4 py-6 text-sm text-center text-slate-500">No active items found in this group.</p>
              ) : (
                visible.map((it) => (
                  <label
                    key={it.id}
                    className="flex items-start gap-3 px-4 py-2.5 cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type={single ? 'radio' : 'checkbox'}
                      checked={checked.includes(it.id)}
                      onChange={() => toggle(it.id)}
                      className="mt-1"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-slate-900 whitespace-nowrap">{it.item_code}</span>
                      <span className="block text-sm text-slate-600 break-words">{it.item_name}</span>
                    </span>
                    <span className="text-xs text-slate-400 flex-shrink-0 mt-1">{it.uom}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          {group && (
            <Button type="button" disabled={selectedItems.length === 0} onClick={() => onAdd(selectedItems)}>
              {single ? 'Use selected' : `Add selected${selectedItems.length > 0 ? ` (${selectedItems.length})` : ''}`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
