import AssemblyCompletion from '@/components/screens/assembly/AssemblyCompletion'

export const metadata = {
  title: 'Assembly Completion | Vithram',
  description: 'View and manage assembly completion records',
}

export default function AssemblyCompletionPage() {
  return (
    <div className="flex flex-col h-full w-full">
      <AssemblyCompletion />
    </div>
  )
}
