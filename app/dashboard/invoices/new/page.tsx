import Link from 'next/link'
import { InvoicePrepareForm } from '@/components/screens/invoices/InvoicePrepareForm'

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ orderId?: string; mode?: string }>
}) {
  const { orderId, mode } = await searchParams

  if (!orderId) {
    return (
      <div className="max-w-xl mx-auto mt-10 px-6">
        <p role="alert" className="text-sm text-gray-700 bg-white border border-gray-200 rounded-lg px-4 py-3">
          Every Invoice is prepared from a saved OC. Choose an OC from the Invoice list to start.
        </p>
        <Link href="/dashboard/invoices" className="inline-block mt-4 text-sm text-blue-600 hover:underline">
          Back to Invoices
        </Link>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <InvoicePrepareForm orderId={orderId} mode={mode === 'partial' ? 'partial' : 'full'} />
    </div>
  )
}
