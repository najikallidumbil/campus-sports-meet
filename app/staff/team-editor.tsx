'use client'
import { useState } from 'react'
import { Registration } from './registration'
import { useStaffForm } from './use-staff-form'
import { registrationOpen } from '@/lib/registration-policy'
import type { Dashboard, SportEvent } from '@/lib/types'

export default function TeamEditor({
  data,
  event,
  team,
  logout
}: {
  data?: Dashboard
  event?: SportEvent
  team?: number
  logout?: boolean
}) {
  const { submit, notice, busy } = useStaffForm(data?.controls)
  const [activeGroup, setActiveGroup] = useState<'A' | 'B'>('A')

  if (logout) return <form onSubmit={e => submit(e, 'logout')}><button disabled={busy}>Sign out</button>{notice}</form>
  if (!data || !event || !team) return null

  const entries = data.entries.filter(r => r.event_id === event.id)
  return (
    <fieldset className="competition" disabled={busy}>
      {notice && <p role="status">{notice}</p>}
      <Registration
        key={`${event.id}:${team}`}
        data={data}
        event={event}
        team={team}
        submit={submit}
        notice={notice}
        activeGroup={activeGroup}
        onGroupChange={setActiveGroup}
      />
      {registrationOpen(data, event) &&
        entries.map(r => (
          <form className="inline" key={r.id} onSubmit={e => submit(e, 'withdraw')}>
            <input type="hidden" name="id" value={r.id} />
            <button>
              Withdraw{' '}
              {data.students.find(s => s.id === r.student_id)?.name ??
                ((event.max_groups ?? 1) > 1 && r.group_label ? `Group ${r.group_label}` : 'group')}
            </button>
          </form>
        ))}
    </fieldset>
  )
}
