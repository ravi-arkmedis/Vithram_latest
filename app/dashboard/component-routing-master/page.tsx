import { ComponentRoutingMasterScreen } from '@/components/screens/Phase2/ComponentRoutingMasterScreen'
import { ComponentRoutingListScreen } from '@/components/screens/Phase2/ComponentRoutingListScreen'
import { PageTransition } from '@/components/shared/PageTransition'

// Without ?routing_id the page is the routing list; with it, the existing detail view for that revision
// (also used by "View Routing" on a Work Order).
export default async function ComponentRoutingMasterPage({
  searchParams,
}: {
  searchParams: Promise<{ routing_id?: string | string[] }>
}) {
  const { routing_id } = await searchParams
  const hasRouting = Array.isArray(routing_id) ? routing_id.length > 0 : !!routing_id

  return (
    <PageTransition>
      {hasRouting ? <ComponentRoutingMasterScreen /> : <ComponentRoutingListScreen />}
    </PageTransition>
  )
}
