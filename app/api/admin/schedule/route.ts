import {NextRequest, NextResponse} from 'next/server'
import {revalidateTag} from 'next/cache'
import {session, service, SportsError} from '@/lib/sports'
import {getSchedule} from '@/lib/schedule-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const ctx = await session()
    if (ctx.staff.role !== 'admin') {
      return NextResponse.json({error: 'Super Admin access required'}, {status: 403})
    }

    const data = await getSchedule(true)
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'no-store, private'
      }
    })
  } catch (err: any) {
    return NextResponse.json(
      {error: err.message || 'Failed to fetch admin schedule'},
      {status: err.status || 500}
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await session()
    if (ctx.staff.role !== 'admin') {
      return NextResponse.json({error: 'Super Admin access required'}, {status: 403})
    }

    const body = await req.json().catch(() => ({}))
    const {action, payload} = body

    if (!action) {
      return NextResponse.json({error: 'Action is required'}, {status: 400})
    }

    const result = await ctx.db(
      'rpc/schedule_command',
      'POST',
      {
        action,
        payload: payload ?? {}
      }
    )

    revalidateTag('schedule', {expire: 0})
    revalidateTag('public-schedule', {expire: 0})
    revalidateTag('official-board', {expire: 0})

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json(
      {error: err.message || 'Schedule operation failed'},
      {status: err.status || 500}
    )
  }
}
