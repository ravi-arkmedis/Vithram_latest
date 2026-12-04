'use client'

import React, { createContext, useContext, useState, useEffect } from 'react'
import { User, UserRole } from '@/lib/types'
import { MOCK_USERS } from '@/lib/constants/mockData'
import { createClient } from '@/lib/supabase/client'

interface UserContextType {
  currentUser: User
  setCurrentUser: (user: User) => void
  switchRole: (role: UserRole) => void
  allUsers: User[]
  // True until the real session/profile lookup below has settled (success,
  // failure, or no session). Purely additive — existing consumers that don't
  // read this field are unaffected. Lets the sidebar avoid flashing an
  // unrestricted link list before the real role/access is known.
  isUserLoading: boolean
}

const UserContext = createContext<UserContextType | undefined>(undefined)

export function UserProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User>(MOCK_USERS[0])
  const [isUserLoading, setIsUserLoading] = useState(true)

  useEffect(() => {
    const supabase = createClient()

    async function loadFromSession() {
      try {
        const { data: { user }, error } = await supabase.auth.getUser()
        if (error || !user) return // isUserLoading still cleared in finally below

        // Derive display name: prefer user_metadata.full_name, then email prefix
        const metaName: string =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          ''
        const emailPrefix = user.email ? user.email.split('@')[0] : ''
        const displayName = metaName || emailPrefix || user.email || ''

        // Start with auth data — always works even without a profiles row.
        // IMPORTANT: do NOT keep prev.role here. `prev` is MOCK_USERS[0]
        // ('owner') on first load, and if the profiles fetch below fails or
        // is slow, that 'owner' role would otherwise stick around forever —
        // silently bypassing every per-user screen-access restriction (the
        // sidebar treats owners as unrestricted). Fall back to the same
        // low-privilege default the DB uses ('sales') until the real role
        // is confirmed, so restricted users are never accidentally granted
        // full access.
        setCurrentUser(prev => ({
          ...prev,
          id: user.id,
          name: displayName || prev.name,
          email: user.email || prev.email,
          role: 'sales',
        }))

        // Also try profiles table for role/department — non-blocking
        const { data: profile } = await supabase
          .from('profiles')
          .select('name, email, role, department')
          .eq('id', user.id)
          .single()

        if (profile) {
          setCurrentUser(prev => ({
            ...prev,
            name: profile.name || prev.name,
            email: profile.email || prev.email,
            role: (profile.role as UserRole) || prev.role,
            department: profile.department || prev.department,
          }))
        }
      } catch {
        // silently fall back to mock user if auth is not available
      } finally {
        setIsUserLoading(false)
      }
    }
    loadFromSession()

    // UserProvider lives in the root layout, so it does NOT remount when
    // the login page does `router.push('/dashboard')` after a successful
    // sign-in — the effect above already ran once (with no session) before
    // the user typed their credentials, and `currentUser` would otherwise be
    // stuck at that pre-login default until a full page refresh remounts
    // this provider. Re-run the exact same load logic whenever Supabase
    // reports a fresh sign-in, so the real role is picked up immediately.
    // SIGNED_OUT / other events are intentionally left untouched here to
    // avoid changing any existing logout or session-refresh behavior.
    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        setIsUserLoading(true)
        loadFromSession()
      }
    })

    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [])

  const switchRole = (role: UserRole) => {
    const user = MOCK_USERS.find(u => u.role === role)
    if (user) {
      setCurrentUser(user)
    }
  }

  return (
    <UserContext.Provider 
      value={{ 
        currentUser, 
        setCurrentUser, 
        switchRole, 
        allUsers: MOCK_USERS,
        isUserLoading,
      }}
    >
      {children}
    </UserContext.Provider>
  )
}

export function useUser() {
  const context = useContext(UserContext)
  if (!context) {
    throw new Error('useUser must be used within UserProvider')
  }
  return context
}
