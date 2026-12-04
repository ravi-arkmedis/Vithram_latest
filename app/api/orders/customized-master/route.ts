import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'

// Read-only: only Customer Orders create identities; only BOM Master creates BOMs.
export async function GET() {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()
  if (authError || !user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  type Config = { id: string; customized_item_id: string; description: string | null;
    source_product_code: string | null; source_product_name: string | null }
  const configs: Config[] = []
  const size = 500
  for (let offset = 0; ; offset += size) {
    const { data, error } = await service.from('customized_item_configs')
      .select('id, customized_item_id, description, source_product_code, source_product_name')
      .order('created_at', { ascending: false })
      .range(offset, offset + size - 1)
    if (error) {
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return NextResponse.json({ error: 'Customized Product setup missing. Run script 143.' }, { status: 503 })
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    configs.push(...(data ?? []))
    if ((data ?? []).length < size) break
  }

  const bomConfigIds = new Set<string>()
  const bomItemIds = new Set<string>()
  for (let offset = 0; ; offset += size) {
    const { data, error } = await service.from('bom_master')
      .select('id, customized_item_config_id, customized_item_id')
      .eq('bom_kind', 'customized')
      .order('id', { ascending: true })
      .range(offset, offset + size - 1)
    if (error) {
      if (error.code === '42703' || error.code === 'PGRST204') {
        return NextResponse.json({ error: 'Customized BOM setup missing. Run script 195.' }, { status: 503 })
      }
      return NextResponse.json({ error: error.message }, { status: 500 })
    }
    for (const bom of data ?? []) {
      if (bom.customized_item_config_id) bomConfigIds.add(bom.customized_item_config_id)
      if (bom.customized_item_id) bomItemIds.add(String(bom.customized_item_id).trim().toUpperCase())
    }
    if ((data ?? []).length < size) break
  }

  return NextResponse.json({
    products: configs.map(config => ({
      ...config,
      bom_saved: bomConfigIds.has(config.id) || bomItemIds.has(config.customized_item_id.trim().toUpperCase()),
    })),
  })
}
