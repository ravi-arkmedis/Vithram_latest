'use client'

import { useEffect, useRef } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useSearchParams } from 'next/navigation'
import useSWR from 'swr'
import { fetcher } from '@/lib/crm/client'
import { EMPTY_SALES_QUOTATION_ROW, type SalesQuotationData } from '@/components/screens/production/SalesQuotationSheet'

interface Props {
  setForm: Dispatch<SetStateAction<SalesQuotationData>>
}

/** Prefills the new-quotation form from a CRM visit when the page is opened with ?crmVisit=<id>. Renders nothing otherwise. */
export function QuotationPrefill({ setForm }: Props) {
  const visitId = useSearchParams().get('crmVisit')
  const applied = useRef(false)
  const { data, error } = useSWR(visitId ? `/api/crm/quotation-prefill?visitId=${encodeURIComponent(visitId)}` : null, fetcher, {
    revalidateOnFocus: false,
  })

  useEffect(() => {
    if (!data || applied.current) return
    applied.current = true
    setForm((prev) => ({
      ...prev,
      ...data.buyer,
      rows: data.rows?.length ? data.rows.map((r: Partial<typeof EMPTY_SALES_QUOTATION_ROW>) => ({ ...EMPTY_SALES_QUOTATION_ROW, ...r })) : prev.rows,
    }))
  }, [data, setForm])

  if (error) {
    return (
      <p role="alert" className="mx-6 mt-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
        Could not prefill from the CRM visit: {error.message}. You can still fill in the quotation manually.
      </p>
    )
  }
  return null
}
