import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { AdminSettings } from '@/components/screens'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'

async function getCallerRole(userId: string) {
  const service = createServiceClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  )
  const { data } = await service
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .single()
  return data?.role ?? null
}

export default async function AdminSettingsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) redirect('/auth/login')

  const role = await getCallerRole(user.id)
  if (role !== 'owner') redirect('/dashboard')

  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'Settings', href: '/dashboard/settings' }, { label: 'Admin' }]} />
      <AdminSettings />
    </PageTransition>
  )
}
