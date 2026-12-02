import type {Dashboard,SportEvent,RegistrationControl,RegistrationStatus} from './types'

export function timeWindowOpen(c:RegistrationControl,now=Date.now()) {
  return (!c.opens_at || Date.parse(c.opens_at)<=now) && (!c.closes_at || now<Date.parse(c.closes_at))
}

export function windowOpen(c:RegistrationControl,now=Date.now()) {
  return c.registration_open && timeWindowOpen(c,now)
}

export type BlockingReason =
  | 'none'
  | 'global'
  | 'category'
  | 'individual'
  | 'deadline'
  | 'scheduled_future'
  | 'multiple'

export interface EffectiveRegistrationStatus {
  isOpen: boolean
  isReplacementOnly: boolean
  lifecycleStatus: RegistrationStatus
  lifecycleLabel: string
  individualStoredOpen: boolean
  categoryStoredOpen: boolean
  globalStoredOpen: boolean
  individualWindowOpen: boolean
  categoryWindowOpen: boolean
  globalWindowOpen: boolean
  statusText: 'Accepting Entries' | 'Registration Closed' | 'Blocked'
  blockingReason: BlockingReason
  reasonMessage: string
  adminNotice: string | null
  teamNotice: string | null
}

const LIFECYCLE_LABELS: Record<RegistrationStatus, string> = {
  coming_soon: 'Coming Soon',
  registration_open: 'Registration Open',
  registration_closed: 'Registration Closed',
  replacement_open: 'Replacement Open',
  replacement_closed: 'Replacement Closed',
  event_completed: 'Event Completed'
}

export function getEffectiveRegistrationStatus(
  data: { controls: RegistrationControl[] },
  event: SportEvent,
  now = Date.now()
): EffectiveRegistrationStatus {
  const globControl = data.controls.find(c => c.scope === 'global')
  const catControl = data.controls.find(c => c.scope === 'category' && c.target === event.category)
  const eventControl = data.controls.find(c => c.scope === 'event' && c.target === event.id)

  const individualStoredOpen = eventControl ? eventControl.registration_open : (event.registration_open ?? false)
  const rawStatus = eventControl?.registration_status ?? event.registration_status
  const lifecycleStatus: RegistrationStatus =
    individualStoredOpen
      ? rawStatus === 'replacement_open'
        ? 'replacement_open'
        : 'registration_open'
      : rawStatus && rawStatus !== 'registration_open' && rawStatus !== 'replacement_open'
      ? rawStatus
      : 'registration_closed'
  const lifecycleLabel = LIFECYCLE_LABELS[lifecycleStatus]

  const categoryStoredOpen = catControl ? catControl.registration_open : true
  const globalStoredOpen = globControl ? globControl.registration_open : true

  const individualWindowOpen = eventControl ? windowOpen(eventControl, now) : individualStoredOpen
  const categoryWindowOpen = catControl ? windowOpen(catControl, now) : categoryStoredOpen
  const globalWindowOpen = globControl ? windowOpen(globControl, now) : globalStoredOpen

  const isOpen = individualWindowOpen && categoryWindowOpen && globalWindowOpen

  if (isOpen) {
    const isReplacementOnly = lifecycleStatus === 'replacement_open'
    return {
      isOpen: true,
      isReplacementOnly,
      lifecycleStatus,
      lifecycleLabel,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Accepting Entries',
      blockingReason: 'none',
      reasonMessage: isReplacementOnly ? 'Replacement window open for existing participants' : 'Accepting entries',
      adminNotice: null,
      teamNotice: null
    }
  }

  // If individually closed (stored switch off)
  if (!individualStoredOpen) {
    const closedMsg =
      lifecycleStatus === 'event_completed'
        ? 'This event has been marked as completed. Further registrations and replacements are disabled.'
        : lifecycleStatus === 'coming_soon'
        ? 'Registration is coming soon for this event.'
        : lifecycleStatus === 'replacement_closed'
        ? 'Replacement window is closed for this event.'
        : 'Registration is closed for this event.'
    return {
      isOpen: false,
      isReplacementOnly: false,
      lifecycleStatus,
      lifecycleLabel,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Registration Closed',
      blockingReason: 'individual',
      reasonMessage: closedMsg,
      adminNotice: null,
      teamNotice: closedMsg
    }
  }

  // Check higher-level closures (stored switches)
  if (!globalStoredOpen || !categoryStoredOpen) {
    const blockingReason: BlockingReason =
      !globalStoredOpen && !categoryStoredOpen ? 'multiple' : !globalStoredOpen ? 'global' : 'category'

    const specificReason =
      !globalStoredOpen && !categoryStoredOpen
        ? 'Blocked by Global and Category ' + event.category + ' Registration'
        : !globalStoredOpen
        ? 'Blocked by Global Registration'
        : 'Blocked by Category ' + event.category + ' Registration'

    return {
      isOpen: false,
      isReplacementOnly: false,
      lifecycleStatus,
      lifecycleLabel,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Blocked',
      blockingReason,
      reasonMessage: specificReason,
      adminNotice: 'Individual registration is open, but registration is currently blocked by the category or global registration setting.',
      teamNotice: 'Registration is currently blocked by the Super Admin.'
    }
  }

  // Check schedule windows / deadlines
  const expiredControl =
    (eventControl && eventControl.closes_at && Date.parse(eventControl.closes_at) <= now) ||
    (catControl && catControl.closes_at && Date.parse(catControl.closes_at) <= now) ||
    (globControl && globControl.closes_at && Date.parse(globControl.closes_at) <= now)

  if (expiredControl) {
    return {
      isOpen: false,
      isReplacementOnly: false,
      lifecycleStatus,
      lifecycleLabel,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Blocked',
      blockingReason: 'deadline',
      reasonMessage: 'Blocked by Registration Deadline',
      adminNotice: 'Registration deadline has passed.',
      teamNotice: 'Registration is currently closed by the Super Admin.'
    }
  }

  const futureControl =
    (eventControl && eventControl.opens_at && Date.parse(eventControl.opens_at) > now) ||
    (catControl && catControl.opens_at && Date.parse(catControl.opens_at) > now) ||
    (globControl && globControl.opens_at && Date.parse(globControl.opens_at) > now)

  if (futureControl) {
    return {
      isOpen: false,
      isReplacementOnly: false,
      lifecycleStatus,
      lifecycleLabel,
      individualStoredOpen,
      categoryStoredOpen,
      globalStoredOpen,
      individualWindowOpen,
      categoryWindowOpen,
      globalWindowOpen,
      statusText: 'Blocked',
      blockingReason: 'scheduled_future',
      reasonMessage: 'Registration scheduled to open in the future',
      adminNotice: 'Registration is scheduled to open in the future.',
      teamNotice: 'Registration is currently closed by the Super Admin.'
    }
  }

  return {
    isOpen: false,
    isReplacementOnly: false,
    lifecycleStatus,
    lifecycleLabel,
    individualStoredOpen,
    categoryStoredOpen,
    globalStoredOpen,
    individualWindowOpen,
    categoryWindowOpen,
    globalWindowOpen,
    statusText: 'Registration Closed',
    blockingReason: 'individual',
    reasonMessage: 'Registration is closed for this event.',
    adminNotice: null,
    teamNotice: 'Registration is closed for this event.'
  }
}

export function registrationOpen(data: { controls: RegistrationControl[] }, event: SportEvent, now = Date.now()) {
  return getEffectiveRegistrationStatus(data, event, now).isOpen
}
