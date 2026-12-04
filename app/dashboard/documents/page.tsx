import DocumentsHub from '@/components/screens/DocumentsHub'
import { Breadcrumb } from '@/components/shared/Breadcrumb'
import { PageTransition } from '@/components/shared/PageTransition'

export default function DocumentsPage() {
  return (
    <PageTransition>
      <Breadcrumb items={[{ label: 'Documents & Forms' }]} />
      <DocumentsHub />
    </PageTransition>
  )
}
