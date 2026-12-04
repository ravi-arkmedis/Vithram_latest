'use client'

import React, { useState } from 'react'
import { AlertTriangle, Plus, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

interface Material {
  id: string
  name: string
  code: string
  in_stock: number
  reserved: number
  available: number
  min_level: number
  status: 'ok' | 'low' | 'out'
  heat_numbers: string[]
}

export function InventoryDashboard() {
  const [materials] = useState<Material[]>([
    {
      id: '1',
      name: 'Steel Rod 10mm',
      code: 'MAT-001',
      in_stock: 150,
      reserved: 100,
      available: 50,
      min_level: 80,
      status: 'low',
      heat_numbers: ['HT-2026-001', 'HT-2026-002'],
    },
    {
      id: '2',
      name: 'Washer M10',
      code: 'MAT-002',
      in_stock: 500,
      reserved: 350,
      available: 150,
      min_level: 100,
      status: 'ok',
      heat_numbers: [],
    },
    {
      id: '3',
      name: 'Bearing 6205',
      code: 'MAT-003',
      in_stock: 0,
      reserved: 25,
      available: 0,
      min_level: 50,
      status: 'out',
      heat_numbers: [],
    },
  ])

  const [reservations] = useState([
    { wo: 'WO-001', material: 'Steel Rod 10mm', qty: 100, date: '6/18', status: 'Allocated' },
    { wo: 'WO-003', material: 'Steel Rod 10mm', qty: 50, date: '6/18', status: 'Waiting' },
    { wo: 'WO-002', material: 'Bearing 6205', qty: 25, date: '6/18', status: 'On Order' },
  ])

  const getTotalStats = () => {
    const totalStock = materials.reduce((sum, m) => sum + m.in_stock, 0)
    const totalReserved = materials.reduce((sum, m) => sum + m.reserved, 0)
    const totalAvailable = materials.reduce((sum, m) => sum + m.available, 0)
    return { totalStock, totalReserved, totalAvailable }
  }

  const stats = getTotalStats()
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ok':
        return 'bg-green-100 text-green-700'
      case 'low':
        return 'bg-orange-100 text-orange-700'
      case 'out':
        return 'bg-red-100 text-red-700'
      default:
        return 'bg-slate-100 text-slate-700'
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Inventory & Material Management</h2>
          <p className="text-sm text-slate-600 mt-1">Track material availability, reservations, and heat numbers</p>
        </div>
        <Button className="bg-blue-600 hover:bg-blue-700">
          <Plus className="w-4 h-4 mr-2" />
          New Material
        </Button>
      </div>

      {/* Material Availability Summary */}
      <div className="grid grid-cols-4 gap-4">
        <Card className="p-4 bg-blue-50 border-blue-200">
          <p className="text-sm text-slate-600">Total in Stock</p>
          <p className="text-3xl font-bold text-blue-700 mt-2">{stats.totalStock}</p>
          <p className="text-xs text-slate-500 mt-1">units</p>
        </Card>
        <Card className="p-4 bg-orange-50 border-orange-200">
          <p className="text-sm text-slate-600">Total Reserved</p>
          <p className="text-3xl font-bold text-orange-700 mt-2">{stats.totalReserved}</p>
          <p className="text-xs text-slate-500 mt-1">units</p>
        </Card>
        <Card className="p-4 bg-green-50 border-green-200">
          <p className="text-sm text-slate-600">Available</p>
          <p className="text-3xl font-bold text-green-700 mt-2">{stats.totalAvailable}</p>
          <p className="text-xs text-slate-500 mt-1">units</p>
        </Card>
        <Card className="p-4 bg-red-50 border-red-200">
          <p className="text-sm text-slate-600">Critical Alerts</p>
          <p className="text-3xl font-bold text-red-700 mt-2">{materials.filter((m) => m.status !== 'ok').length}</p>
          <p className="text-xs text-slate-500 mt-1">materials</p>
        </Card>
      </div>

      {/* Materials Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Material</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Code</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">In Stock</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Reserved</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Available</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Min Level</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Status</th>
                <th className="px-4 py-3 text-left font-semibold text-slate-700">Heat Numbers</th>
                <th className="px-4 py-3 text-right font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {materials.map((mat, idx) => (
                <tr
                  key={mat.id}
                  className={`border-t border-slate-100 hover:bg-blue-50 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}
                >
                  <td className="px-4 py-3 font-medium text-slate-900">{mat.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{mat.code}</td>
                  <td className="px-4 py-3 font-bold text-slate-900">{mat.in_stock}</td>
                  <td className="px-4 py-3 font-semibold text-orange-600">{mat.reserved}</td>
                  <td className="px-4 py-3 font-bold text-green-600">{mat.available}</td>
                  <td className="px-4 py-3 text-slate-700">{mat.min_level}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-bold ${getStatusColor(mat.status)}`}>
                      {mat.status === 'ok'
                        ? '✓ OK'
                        : mat.status === 'low'
                          ? '⚠️ LOW'
                          : '❌ OUT'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {mat.heat_numbers.length > 0 ? (
                      <div className="text-xs space-y-1">
                        {mat.heat_numbers.map((hn) => (
                          <div key={hn} className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">
                            {hn}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline">
                      View
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Reservations Tracker */}
      <Card className="p-6">
        <h3 className="font-bold text-slate-900 mb-4">Material Reservations</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Work Order</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Material</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Reserved Qty</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Reserved Date</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Allocation</th>
                <th className="px-3 py-2 text-left font-semibold text-slate-700">Status</th>
                <th className="px-3 py-2 text-right font-semibold text-slate-700">Actions</th>
              </tr>
            </thead>
            <tbody>
              {reservations.map((res, idx) => (
                <tr key={idx} className={`border-t border-slate-100 ${idx % 2 === 0 ? 'bg-white' : 'bg-slate-50'}`}>
                  <td className="px-3 py-2 font-mono font-bold text-blue-600">{res.wo}</td>
                  <td className="px-3 py-2">{res.material}</td>
                  <td className="px-3 py-2 font-bold">{res.qty}</td>
                  <td className="px-3 py-2">{res.date}</td>
                  <td className="px-3 py-2 text-slate-700">
                    {res.wo === 'WO-001' && 'For Op 1-3'}
                    {res.wo === 'WO-003' && 'For Op 1-2'}
                    {res.wo === 'WO-002' && 'For Final Assembly'}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`px-2 py-1 rounded text-xs font-bold ${
                        res.status === 'Allocated'
                          ? 'bg-green-100 text-green-700'
                          : res.status === 'Waiting'
                            ? 'bg-orange-100 text-orange-700'
                            : 'bg-blue-100 text-blue-700'
                      }`}
                    >
                      {res.status === 'Allocated'
                        ? '✓ ' + res.status
                        : res.status === 'Waiting'
                          ? '⏳ ' + res.status
                          : res.status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="outline">
                      View
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Shortage List & Purchase Requisitions */}
      <Card className="p-6 bg-red-50 border-l-4 border-l-red-500">
        <h3 className="font-bold text-slate-900 mb-4 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-red-600" />
          Material Shortages & Purchase Requisitions
        </h3>
        <div className="space-y-2">
          {[
            { material: 'Steel Rod 10mm', required: 250, stock: 150, short: 100, pr: 'PR-015', status: 'Order Placed' },
            { material: 'Bearing 6205', required: 75, stock: 0, short: 75, pr: 'PR-016', status: 'Supplier Quoted' },
          ].map((item) => (
            <div key={item.material} className="bg-white p-3 rounded border border-red-200 flex items-center justify-between">
              <div className="flex-1">
                <p className="font-semibold text-slate-900">{item.material}</p>
                <p className="text-sm text-slate-600">
                  Required: {item.required} | Stock: {item.stock} | <span className="font-bold text-red-600">Short: {item.short}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="font-mono font-bold text-blue-600 text-sm">{item.pr}</p>
                <p className="text-xs text-slate-600">{item.status}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
