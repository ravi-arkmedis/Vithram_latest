'use client'

import { useState } from 'react'
import { TeamMember, DepartmentType } from '@/lib/types'
import { TEAM_MEMBERS, createTeamMembersForDepartment } from '@/lib/constants/activitiesAndTasks'

export function useTeamMembers() {
  const [teamMembers, setTeamMembers] = useState<Record<DepartmentType, TeamMember[]>>(TEAM_MEMBERS)

  const getTeamByDepartment = (department: DepartmentType) => {
    return teamMembers[department] || []
  }

  const getTeamMemberById = (memberId: string): TeamMember | undefined => {
    for (const team of Object.values(teamMembers)) {
      const member = team.find(m => m.id === memberId)
      if (member) return member
    }
    return undefined
  }

  const updateTeamMemberStats = (memberId: string, updates: Partial<Pick<TeamMember, 'tasksAssigned' | 'tasksCompleted'>>) => {
    const updatedTeamMembers = { ...teamMembers }
    for (const dept of Object.keys(updatedTeamMembers) as DepartmentType[]) {
      updatedTeamMembers[dept] = updatedTeamMembers[dept].map(m =>
        m.id === memberId ? { ...m, ...updates } : m
      )
    }
    setTeamMembers(updatedTeamMembers)
  }

  return {
    teamMembers,
    getTeamByDepartment,
    getTeamMemberById,
    updateTeamMemberStats,
  }
}
