'use client'

import React from 'react'
import Link from 'next/link'
import { useUser } from '@/context/UserContext'
import { Card } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Users, Lock, Bell, HelpCircle, LogOut } from 'lucide-react'

export default function SettingsPage() {
  const { currentUser } = useUser()

  const isAdmin = currentUser.role === 'owner'

  const settingsSections = [
    {
      title: 'User & Department Management',
      description: 'Manage users, departments, and role assignments',
      icon: Users,
      href: '/dashboard/settings/admin',
      roles: ['owner'],
      comingSoon: false
    },
    // {
    //   title: 'Security & Permissions',
    //   description: 'Configure security settings and access control',
    //   icon: Lock,
    //   href: '#',
    //   roles: ['owner'],
    //   comingSoon: true
    // },
    // {
    //   title: 'Notifications',
    //   description: 'Manage notification preferences and alerts',
    //   icon: Bell,
    //   href: '#',
    //   roles: ['owner', 'sales', 'finance', 'engineering'],
    //   comingSoon: true
    // },
    // {
    //   title: 'Help & Support',
    //   description: 'Access documentation and support resources',
    //   icon: HelpCircle,
    //   href: '#',
    //   roles: ['owner', 'sales', 'finance', 'engineering', 'planning'],
    //   comingSoon: true
    // }
  ]

  const visibleSections = settingsSections.filter(section =>
    section.roles.includes(currentUser.role)
  )

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-slate-900 mb-2">Settings</h1>
          <p className="text-slate-600">Manage your account, system configuration, and preferences</p>
        </div>

        {/* Current User Info */}
        <Card className="mb-8 p-6 bg-gradient-to-r from-blue-600 to-blue-700 text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm opacity-90">Logged in as</p>
              <h2 className="text-2xl font-bold">{currentUser.name}</h2>
              <p className="text-sm opacity-75 mt-1">{currentUser.email} • {currentUser.role}</p>
            </div>
            <div className="text-right">
              <p className="text-sm opacity-90">Department</p>
              <p className="text-xl font-bold capitalize">{currentUser.department}</p>
            </div>
          </div>
        </Card>

        {/* Settings Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          {settingsSections.map((section, idx) => {
            const IconComponent = section.icon
            const isEnabled = !section.comingSoon

            return (
              <Card
                key={idx}
                className={`p-6 transition-all hover:shadow-lg ${isEnabled ? 'cursor-pointer hover:border-blue-300' : 'opacity-50 cursor-not-allowed'
                  }`}
              >
                <Link
                  href={isEnabled ? section.href : '#'}
                  className={isEnabled ? '' : 'pointer-events-none'}
                >
                  <div className="flex items-start justify-between mb-4">
                    <div className="p-3 bg-blue-100 rounded-lg">
                      <IconComponent className="w-6 h-6 text-blue-600" />
                    </div>
                    {section.comingSoon && (
                      <span className="text-xs font-bold bg-amber-100 text-amber-700 px-2.5 py-1 rounded-full">
                        Coming Soon
                      </span>
                    )}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 mb-1">{section.title}</h3>
                  <p className="text-sm text-slate-600">{section.description}</p>
                </Link>
              </Card>
            )
          })}
        </div>

        {/* Info Box for Admin */}
        {isAdmin && (
          <Card className="p-6 bg-green-50 border-green-200">
            <h3 className="font-bold text-slate-900 mb-2">Administrator</h3>
            <p className="text-sm text-slate-600">
              You have full access to all system settings and can manage users, departments, and system configuration.
              Changes you make will affect all team members.
            </p>
          </Card>
        )}

        {/* Info Box for Non-Admin */}
        {!isAdmin && (
          <Card className="p-6 bg-blue-50 border-blue-200">
            <h3 className="font-bold text-slate-900 mb-2">Limited Settings</h3>
            <p className="text-sm text-slate-600">
              You can only manage your personal preferences. For system administration, user management,
              and department configuration, please contact your administrator.
            </p>
          </Card>
        )}
      </div>
    </div>
  )
}
