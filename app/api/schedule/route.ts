import {NextRequest, NextResponse} from 'next/server'
import {getSchedule} from '@/lib/schedule-server'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const {searchParams} = new URL(req.url)
    const teamParam = searchParams.get('team')
    const team = teamParam ? parseInt(teamParam, 10) : null

    const data = await getSchedule(false, team)

    if (!data.visible) {
      return NextResponse.json(
        {error: 'Public schedule is currently disabled'},
        {status: 404}
      )
    }

    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60'
      }
    })
  } catch (err: any) {
    return NextResponse.json(
      {error: err.message || 'Failed to fetch schedule'},
      {status: err.status || 500}
    )
  }
}
