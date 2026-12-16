'use client'

import { useEffect, useRef } from 'react'
import { SalesQuotationSheet, type SalesQuotationData } from './SalesQuotationSheet'
import { downloadSalesQuotationTextPdf } from '@/lib/sales-quotation-text-pdf'

/**
 * Renders one saved quotation version off-screen, downloads it as a PDF using
 * the same sheet and helper as the quotation view page, then calls `onDone`.
 */
export function SalesQuotationPdfCapture({
  quotation,
  onDone,
}: {
  quotation: SalesQuotationData & { id: string }
  onDone: (error?: string) => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    // Give the sheet a moment to lay out, then wait for the logo image before capturing.
    const timer = window.setTimeout(async () => {
      if (cancelled || !ref.current) return
      try {
        const images = Array.from(ref.current.querySelectorAll('img'))
        await Promise.all(
          images.map((img) =>
            img.complete
              ? Promise.resolve()
              : new Promise<void>((resolve) => {
                  img.addEventListener('load', () => resolve(), { once: true })
                  img.addEventListener('error', () => resolve(), { once: true })
                }),
          ),
        )
        if (cancelled || !ref.current) return
        await downloadSalesQuotationTextPdf(
          quotation,
          `Sales-Quotation-${quotation.sq_number || quotation.id}-Amd-${quotation.amendment || '0'}.pdf`,
        )
        if (!cancelled) onDone()
      } catch (err) {
        console.error('Sales quotation PDF failed:', err)
        if (!cancelled) onDone('Could not generate the PDF. Open the quotation and try again.')
      }
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [quotation, onDone])

  return (
    <div
      aria-hidden="true"
      style={{ position: 'fixed', top: 0, left: -99999, width: 1100, pointerEvents: 'none' }}
    >
      <div ref={ref} className="bg-white">
        <SalesQuotationSheet data={quotation} editable={false} />
      </div>
    </div>
  )
}
