export type ScheduleEntryType = 'sports_competition' | 'general_programme' | 'deadline'

export type ProgrammeStatus =
  | 'upcoming'
  | 'scheduled_today_tba'
  | 'live_now'
  | 'scheduled_ended'
  | 'awaiting_completion'
  | 'completed'
  | 'delayed'
  | 'postponed'
  | 'cancelled'
  | 'result_published'

export type DeadlineStatus =
  | 'upcoming_deadline'
  | 'deadline_approaching'
  | 'deadline_reached'
  | 'extended'
  | 'cancelled'

export interface ScheduleLinkedEvent {
  id: string
  name: string
  category: 'A' | 'B' | 'C'
  kind: 'individual' | 'team'
  result_published: boolean
  my_team_registered?: boolean
  has_fixtures?: boolean
}

export interface ScheduleEntry {
  id: string
  title: string
  entry_type: ScheduleEntryType
  scheduled_date: string // 'YYYY-MM-DD'
  start_time: string | null
  end_time: string | null
  start_at: string | null
  end_at: string | null
  deadline_at: string | null
  expected_duration_minutes: number | null
  venue: string | null
  round_session: string | null
  notes: string | null
  is_published: boolean
  manual_status: 'live' | 'delayed' | 'postponed' | 'cancelled' | 'completed' | 'ended' | null
  actual_start_at: string | null
  actual_end_at: string | null
  import_key: string | null
  flagged_review: boolean
  review_notes: string | null
  draft_changes?: Record<string, unknown> | null
  created_at: string
  updated_at: string
  events: ScheduleLinkedEvent[]
  computed_status?: ProgrammeStatus | DeadlineStatus
}

export interface ScheduleSettings {
  show_public_schedule: boolean
  show_schedule_live: boolean
  show_schedule_next: boolean
  show_schedule_deadlines: boolean
}

export interface ScheduleData {
  visible: boolean
  settings: ScheduleSettings
  server_time: string
  entries: ScheduleEntry[]
}

export interface ScheduleImportSummary {
  total: number
  matchedEvents: number
  generalProgrammes: number
  deadlines: number
  missingTiming: number
  unmatchedReferences: number
}
