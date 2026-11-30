import { requireAdmin } from '@/lib/admin'
import { type Params, moduleData } from '@/lib/admin-data'
import { missingSchema } from '@/lib/sports'
import type { SportEvent, Team, Entry, Member, RegistrationControl, Student } from '@/lib/types'
import { Management } from './management'
import RegistrationChecker from './registration-checker'

export default async function RegistrationList({ q }: { q: Params }) {
  const { db } = await requireAdmin()

  async function paged<T>(path: string) {
    const list: T[] = []
    for (;;) {
      const part = await db<T[]>(path + '&limit=250&offset=' + list.length)
      list.push(...part)
      if (part.length < 250) return list
    }
  }

  try {
    const [events, teams, controls, entries, members] = await Promise.all([
      db<SportEvent[]>('events?select=id,name,kind,category,team_limit,group_size,max_groups,registration_open,catalog_name&order=name'),
      db<Team[]>('teams?order=id'),
      db<RegistrationControl[]>('registration_controls?select=scope,target,registration_open,opens_at,closes_at'),
      paged<Entry>('entries?select=id,event_id,team_id,kind,student_id,is_draft,group_label&order=id'),
      paged<Member>('entry_members?select=entry_id,student_id,event_id,team_id&order=event_id,student_id')
    ])

    const studentIds = [...new Set(members.map(m => m.student_id))]
    const students: Student[] = []
    for (let i = 0; i < studentIds.length; i += 100) {
      const chunk = studentIds.slice(i, i + 100).join(',')
      const part = await db<Student[]>(`students?id=in.(${chunk})`)
      students.push(
        ...part.map(s => ({
          ...s,
          photo_url: s.photo_url || s.profile_photo_url || s.image_link
        }))
      )
    }

    return (
      <RegistrationChecker
        events={events}
        teams={teams}
        entries={entries}
        members={members}
        students={students}
        controls={controls}
        initialTeam={/^[123]$/.test(q.team ?? '') ? q.team : ''}
        initialCategory={q.category ?? ''}
        initialQuery={q.q ?? ''}
      />
    )
  } catch (error) {
    if (!missingSchema(error)) throw error
    return <Management data={await moduleData('registrations', q)} section="registrations" q={q} />
  }
}
