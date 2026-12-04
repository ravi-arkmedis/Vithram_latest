// Shared client-side types for the STOP Meetings module.
// Mirrors the shape returned by /api/stop-meetings/* routes.

export interface StopMeetingProfile {
  id: string
  name: string
  email: string
  department: string
  role: string
}

export interface StopMeetingDepartment {
  id: string
  name: string
  display_name: string
}

export type CompletionWord = 'breakdown' | 'breakthrough'
export type MeetingMode = 'offline' | 'online'
export type MeetingStatus = 'draft' | 'in_progress' | 'completed'
export type TaskStatus = 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
export type AgendaSection = 'completion' | 'clarity' | 'collaboration' | 'closure' | 'action'

export interface StopMeeting {
  id: string
  team_name: string
  department: string | null
  meeting_date: string
  frequency: string
  duration_minutes: number
  mode: MeetingMode
  meeting_link: string | null
  facilitator_id: string
  facilitator_name: string
  status: MeetingStatus
  closure_note: string | null
  created_by: string
  created_at: string
  updated_at: string
  completed_at: string | null
}

export interface StopMeetingListItem extends StopMeeting {
  participant_count: number
  breakdown_count: number
  breakthrough_count: number
  open_action_items: number
  total_action_items: number
}

export interface StopMeetingParticipant {
  id: string
  meeting_id: string
  profile_id: string
  attended: boolean
  completion_word: CompletionWord | null
  completion_note: string | null
  name: string
  email: string
  department: string
}

export interface StopMeetingOutcome {
  id: string
  meeting_id: string
  participant_id: string
  outcome_text: string
  sort_order: number
}

export interface StopMeetingActionItem {
  id: string
  meeting_id: string
  agenda_section: AgendaSection
  description: string
  highlight: string | null
  requested_by: string | null
  requested_by_name: string | null
  assigned_to: string | null
  assigned_to_name: string | null
  department: string | null
  due_date: string | null
  custom_task_id: string | null
  status: TaskStatus
  created_at: string
}

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pending',
  in_progress: 'In Progress',
  awaiting_information: 'Awaiting Information',
  approved: 'Approved',
}

export const TASK_STATUS_COLORS: Record<TaskStatus, string> = {
  pending: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-blue-100 text-blue-700',
  awaiting_information: 'bg-amber-100 text-amber-700',
  approved: 'bg-emerald-100 text-emerald-700',
}

export function todayISO() {
  return new Date().toISOString().split('T')[0]
}
