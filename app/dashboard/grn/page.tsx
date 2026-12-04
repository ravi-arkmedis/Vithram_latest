import GRNScreen from '@/components/screens/Phase2/GRNScreen'

export const metadata = { title: 'Goods Receipt Notes | Vithram ERP' }

type SearchParams = Record<string, string | string[] | undefined>

export default async function GRNPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams
  const pick = (key: string) => {
    const value = sp[key]
    return typeof value === 'string' && value ? value : undefined
  }
  return (
    <GRNScreen
      filterPoId={pick('po_id')}
      filterPoRef={pick('po_ref')}
      createForPoId={pick('new_for_po')}
      openGrnId={pick('open')}
    />
  )
}
