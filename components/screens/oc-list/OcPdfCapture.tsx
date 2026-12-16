'use client'

import { useEffect } from 'react'
import { downloadOcTextPdf } from '@/lib/oc-text-pdf'
import type { OcOrder } from './ocListHelpers'

/** Export the exact saved OC amendment as searchable PDF text, not a screenshot. */
export function OcPdfCapture({ order, onDone }: { order: OcOrder; onDone: (error?: string) => void }) {
  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      if (cancelled) return
      try {
        await downloadOcTextPdf(order, `OC-${order.order_number || order.id}-Amd-${order.oc_amendment_number ?? 0}.pdf`)
        if (!cancelled) onDone()
      } catch (error) {
        console.error('OC text PDF export failed:', error)
        if (!cancelled) onDone('Could not generate the PDF. Please try again.')
      }
    }, 0)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [order, onDone])
  return null
}
