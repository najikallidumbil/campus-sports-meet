import 'server-only'
import {unstable_cache} from 'next/cache'
import {service, session} from './sports'
import type {ScheduleData} from './schedule-types'
import {enrichScheduleEntries, parseISTDate} from './schedule'

async function loadRawSchedule(isAdmin: boolean = false, filterTeam: number | null = null): Promise<ScheduleData> {
  const ctx = await session().catch(() => null)
  const isSuperAdmin = ctx?.staff?.role === 'admin'
  const effectiveAdmin = isAdmin && isSuperAdmin

  const res = ctx
    ? await ctx.db<ScheduleData>('rpc/get_schedule', 'POST', {
        p_admin: effectiveAdmin,
        p_team: filterTeam
      })
    : await service<ScheduleData>(
        '/rest/v1/rpc/get_schedule',
        undefined,
        'POST',
        {
          p_admin: false,
          p_team: filterTeam
        }
      )

  const serverTime = parseISTDate(res.server_time) ?? new Date()
  return {
    ...res,
    entries: enrichScheduleEntries(res.entries, serverTime)
  }
}

export async function getSchedule(isAdmin: boolean = false, filterTeam: number | null = null): Promise<ScheduleData> {
  if (isAdmin) {
    // Admin calls are not cached
    return loadRawSchedule(true, filterTeam)
  }
  // Public/team calls use tag caching
  return unstable_cache(
    async () => loadRawSchedule(false, filterTeam),
    ['public-schedule', String(filterTeam ?? 'all')],
    {
      tags: ['schedule', 'public-schedule'],
      revalidate: 30
    }
  )()
}
