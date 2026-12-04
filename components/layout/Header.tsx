'use client'

import React from 'react'
import { useUser } from '@/context/UserContext'
import { Button } from '@/components/ui/button'
import { ChevronDown, LogOut, Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

export function Header() {
  const { currentUser, switchRole, allUsers } = useUser()
  const [dropdownOpen, setDropdownOpen] = React.useState(false)
  const router = useRouter()

  const handleLogout = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <header className="sticky top-0 bg-white border-b border-slate-200 z-40">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {currentUser.role === 'owner' ? 'Control Tower' : `${currentUser.department} Dashboard`}
          </h1>
          <p className="text-sm text-slate-500">Welcome, {currentUser.name}</p>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-4">
          <Button
            onClick={() => router.push('/dashboard/orders/new')}
            className="bg-blue-600 hover:bg-blue-700 gap-2 text-sm"
            size="sm"
          >
            <Plus className="w-4 h-4" />
            Create Order
          </Button>

          {/* Role Switcher */}
          {/* <div className="relative">
            <Button
              variant="outline"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              className="flex items-center gap-2"
            >
              <span className="text-sm">{currentUser.role}</span>
              <ChevronDown className="w-4 h-4" />
            </Button>

            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-lg shadow-lg z-50">
                <div className="p-2 max-h-64 overflow-y-auto">
                  {allUsers.map(user => (
                    <button
                      key={user.id}
                      onClick={() => {
                        switchRole(user.role)
                        setDropdownOpen(false)
                      }}
                      className={`w-full text-left px-3 py-2 rounded text-sm transition-colors ${
                        currentUser.id === user.id
                          ? 'bg-blue-100 text-blue-900'
                          : 'hover:bg-slate-100'
                      }`}
                    >
                      <div className="font-medium">{user.name}</div>
                      <div className="text-xs text-slate-500">{user.role}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div> */}

          <Button variant="ghost" size="sm" className="gap-2" onClick={handleLogout}>
            <LogOut className="w-4 h-4" />
            Logout
          </Button>
        </div>
      </div>
    </header>
  )
}
