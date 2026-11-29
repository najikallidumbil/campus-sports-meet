import {notFound} from 'next/navigation'
import {getSchedule} from '@/lib/schedule-server'
import ScheduleView from './schedule-view'

export const dynamic = 'force-dynamic'

export default async function SchedulePage() {
  const data = await getSchedule(false).catch(() => null)
  if (!data || !data.visible) {
    notFound()
  }
  return <ScheduleView initialData={data} />
}
