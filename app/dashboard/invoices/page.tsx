import { Suspense } from 'react'
import { InvoiceListScreen } from '@/components/screens/invoices/InvoiceListScreen'

export default function InvoicesPage() {
  return (
    <Suspense fallback={null}>
      <InvoiceListScreen />
    </Suspense>
  )
}
