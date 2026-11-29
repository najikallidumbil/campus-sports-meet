import type {
  ScheduleData,
  ScheduleEntry,
  ProgrammeStatus,
  DeadlineStatus,
  ScheduleSettings,
  ScheduleImportSummary
} from './schedule-types'

export function getISTDateString(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date)
}

export function parseISTDate(isoOrDateStr: string | null): Date | null {
  if (!isoOrDateStr) return null
  const d = new Date(isoOrDateStr)
  return isNaN(d.getTime()) ? null : d
}

export function formatTimeIST(timeStr: string | null, isoStr: string | null = null): string {
  if (isoStr) {
    const d = new Date(isoStr)
    if (!isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(d)
    }
  }
  if (!timeStr) return 'Time TBA'
  const parts = timeStr.split(':')
  if (parts.length >= 2) {
    const hours = parseInt(parts[0], 10)
    const minutes = parts[1]
    const ampm = hours >= 12 ? 'PM' : 'AM'
    const h12 = hours % 12 || 12
    return minutes === '00' ? `${h12}:00 ${ampm}` : `${h12}:${minutes} ${ampm}`
  }
  return timeStr
}

export function formatDateIST(dateStr: string): string {
  const parts = dateStr.split('-')
  if (parts.length === 3) {
    const year = parseInt(parts[0], 10)
    const month = parseInt(parts[1], 10) - 1
    const day = parseInt(parts[2], 10)
    const d = new Date(Date.UTC(year, month, day, 12, 0, 0))
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d)
  }
  return dateStr
}

export function calculateEntryStatus(
  entry: ScheduleEntry,
  refDate: Date = new Date()
): ProgrammeStatus | DeadlineStatus {
  // Manual status override takes absolute priority
  if (entry.manual_status === 'cancelled') return 'cancelled'
  if (entry.manual_status === 'postponed') return 'postponed'
  if (entry.manual_status === 'delayed') return 'delayed'
  if (entry.manual_status === 'completed' || entry.manual_status === 'ended') return 'completed'
  if (entry.manual_status === 'live') return 'live_now'

  const todayIST = getISTDateString(refDate)
  const scheduledDateStr =
    (entry.scheduled_date as any) instanceof Date
      ? (entry.scheduled_date as any).toISOString().slice(0, 10)
      : String(entry.scheduled_date).slice(0, 10)

  // 1. Deadline entries
  if (entry.entry_type === 'deadline') {
    const deadline = parseISTDate(entry.deadline_at)
    if (!deadline) return 'upcoming_deadline'
    const diffMs = deadline.getTime() - refDate.getTime()
    if (diffMs <= 0) return 'deadline_reached'
    if (diffMs <= 24 * 3600 * 1000) return 'deadline_approaching'
    return 'upcoming_deadline'
  }

  // 2. Sports competition and General programme
  // Result published check: if all linked events are published
  if (entry.entry_type === 'sports_competition' && entry.events && entry.events.length > 0) {
    if (entry.events.every(e => e.result_published)) {
      return 'result_published'
    }
  }

  const start = parseISTDate(entry.start_at)
  if (!start) {
    // No confirmed starting time
    if (scheduledDateStr === todayIST) return 'scheduled_today_tba'
    if (scheduledDateStr > todayIST) return 'upcoming'
    return 'awaiting_completion'
  }

  const startMs = start.getTime()
  const nowMs = refDate.getTime()

  if (nowMs < startMs) {
    return 'upcoming'
  }

  // Programme has started
  const end = parseISTDate(entry.end_at)
  if (end) {
    const endMs = end.getTime()
    if (nowMs < endMs) {
      return 'live_now'
    }
    // Past scheduled end time
    if (scheduledDateStr === todayIST) {
      return 'scheduled_ended'
    }
    return 'awaiting_completion'
  }

  // No ending time configured:
  // Live for the scheduled calendar day, then transitions to awaiting_completion at midnight IST
  if (scheduledDateStr === todayIST) {
    return 'live_now'
  }
  return 'awaiting_completion'
}

export function enrichScheduleEntries(
  entries: ScheduleEntry[],
  refDate: Date = new Date()
): ScheduleEntry[] {
  return entries.map(entry => ({
    ...entry,
    computed_status: calculateEntryStatus(entry, refDate)
  }))
}

export function formatCountdown(target: Date, refDate: Date = new Date()): {
  text: string
  hours: number
  minutes: number
  seconds: number
  isExpired: boolean
} {
  const diff = target.getTime() - refDate.getTime()
  if (diff <= 0) {
    return { text: 'Started', hours: 0, minutes: 0, seconds: 0, isExpired: true }
  }
  const totalSeconds = Math.floor(diff / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (days > 0) {
    return {
      text: `${days}d ${hours}h ${minutes}m`,
      hours,
      minutes,
      seconds,
      isExpired: false
    }
  }
  if (hours > 0) {
    return {
      text: `${hours}h ${minutes}m ${seconds}s`,
      hours,
      minutes,
      seconds,
      isExpired: false
    }
  }
  return {
    text: `${minutes}m ${seconds}s`,
    hours,
    minutes,
    seconds,
    isExpired: false
  }
}

export function getScheduleImportSummary(entries: ScheduleEntry[]): ScheduleImportSummary {
  let matchedEvents = 0
  let generalProgrammes = 0
  let deadlines = 0
  let missingTiming = 0
  let unmatchedReferences = 0

  for (const e of entries) {
    if (e.entry_type === 'general_programme') generalProgrammes++
    else if (e.entry_type === 'deadline') deadlines++
    else if (e.entry_type === 'sports_competition') {
      if (e.events && e.events.length > 0) matchedEvents++
      if (e.flagged_review) unmatchedReferences++
    }
    if (!e.start_time && e.entry_type !== 'deadline') missingTiming++
  }

  return {
    total: entries.length,
    matchedEvents,
    generalProgrammes,
    deadlines,
    missingTiming,
    unmatchedReferences
  }
}
