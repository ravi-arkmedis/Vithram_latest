'use client'

import React, { useState } from 'react'
import useSWR from 'swr'
import { Card } from '@/components/ui/card'
import { Search, CheckCircle, XCircle, AlertCircle as AlertIcon } from 'lucide-react'

const fetcher = (url: string) => fetch(url).then(r => r.json())

interface Verification {
  id: string
  verification_number: string
  project_number: string
  verification_date: string
  verification_method: string
  conformance_status: string
  test_results: string
  verified_by: string
}

export default function DesignVerificationReference() {
  const { data, isLoading } = useSWR('/api/documents/design/verifications', fetcher)
  const [searchTerm, setSearchTerm] = useState('')

  const verifications = data?.verifications || []
  const filtered = verifications.filter(v =>
    v.verification_number?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    v.project_number?.toLowerCase().includes(searchTerm.toLowerCase())
  )

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="flex-1 relative">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />
          <input
            type="text"
            placeholder="Search verifications..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div className="text-sm text-gray-600 px-4 py-2 bg-gray-50 rounded-lg border border-gray-300">
          {filtered.length} / {verifications.length}
        </div>
      </div>

      {isLoading ? (
        <div className="text-center py-8 text-gray-500">Loading verifications...</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map(verification => (
            <Card key={verification.id} className={`p-4 hover:shadow-lg transition ${
              verification.conformance_status === 'conforming'
                ? 'border-l-4 border-l-green-500'
                : verification.conformance_status === 'non_conforming'
                ? 'border-l-4 border-l-red-500'
                : 'border-l-4 border-l-yellow-500'
            }`}>
              <div className="flex gap-3">
                {verification.conformance_status === 'conforming' ? (
                  <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-1" />
                ) : verification.conformance_status === 'non_conforming' ? (
                  <XCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-1" />
                ) : (
                  <AlertIcon className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-1" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900">{verification.verification_number}</p>
                  <p className="text-sm text-gray-600">Project: {verification.project_number}</p>
                  <div className="mt-2 space-y-1 text-xs text-gray-600">
                    <p>Method: {verification.verification_method}</p>
                    <p>Date: {verification.verification_date}</p>
                    {verification.verified_by && <p>By: {verification.verified_by}</p>}
                  </div>
                  {verification.test_results && (
                    <div className="mt-2 pt-2 border-t border-gray-200">
                      <p className="text-xs font-medium text-gray-700">Results:</p>
                      <p className="text-xs text-gray-600 line-clamp-2">{verification.test_results}</p>
                    </div>
                  )}
                  <p className={`text-xs font-medium mt-2 ${
                    verification.conformance_status === 'conforming'
                      ? 'text-green-700'
                      : 'text-red-700'
                  }`}>
                    {verification.conformance_status.replace('_', ' ').toUpperCase()}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
