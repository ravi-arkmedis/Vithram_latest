'use client'

import { useEffect, useRef } from 'react'
import { downloadElementAsPdf } from '@/lib/download-pdf'
import { OcDocumentSheet } from './OcDocumentSheet'
import type { OcOrder } from './ocListHelpers'

/**
 * Renders one OC version off-screen, downloads it as a PDF with the shared
 * `downloadElementAsPdf` helper (no print window), then calls `onDone`.
 */
export function OcPdfCapture({ order, onDone }: { order: OcOrder; onDone: (error?: string) => void }) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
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
        await downloadElementAsPdf(
          ref.current,
          `OC-${order.order_number || order.id}-Amd-${order.oc_amendment_number ?? 0}.pdf`,
        )
        if (!cancelled) onDone()
      } catch (err) {
        console.error('OC PDF failed:', err)
        if (!cancelled) onDone('Could not generate the PDF. Please try again.')
      }
    }, 400)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [order, onDone])

  return (
    <div aria-hidden="true" style={{ position: 'fixed', top: 0, left: -99999, width: 1100, pointerEvents: 'none' }}>
      <div ref={ref} className="bg-white">
        <OcDocumentSheet order={order} />
      </div>
    </div>
  )
}
