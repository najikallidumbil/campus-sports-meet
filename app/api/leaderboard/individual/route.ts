import {respond} from '@/lib/api'
import {publicIndividualAwards, SportsError} from '@/lib/sports'

export const dynamic = 'force-dynamic'

export function GET() {
  return respond(async () => {
    const data = await publicIndividualAwards(false)
    if (!data.public_leaderboard) {
      throw new SportsError(404, 'Public individual championship leaderboard is currently disabled.')
    }
    return {
      visible: true,
      updated_at: data.leaderboard_updated_at,
      contributing_events: data.published_contributing,
      cutoff_tied: data.cutoff_tied,
      top_three: data.top_three ?? data.rows ?? []
    }
  })
}
