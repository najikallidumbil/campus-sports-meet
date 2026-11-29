import {NextRequest} from 'next/server'
import {respond} from '@/lib/api'
import {individualBoard} from '@/lib/admin'
import {SportsError} from '@/lib/sports'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const mode = req.nextUrl.searchParams.get('mode') === 'internal' ? 'internal' : 'official'
  const isInternal = mode === 'internal'

  if (!req.nextUrl.searchParams.has('export')) {
    return respond(async () => {
      const data = await individualBoard(isInternal)
      return {
        mode,
        public_leaderboard: data.public_leaderboard,
        published_contributing: data.published_contributing,
        leaderboard_updated_at: data.leaderboard_updated_at,
        candidate: data.candidate,
        tied: data.tied,
        cutoff_tied: data.cutoff_tied,
        rows: data.rows
      }
    })
  }

  try {
    const data = await individualBoard(isInternal)
    const rows: (string | number)[][] = [
      [
        'Rank',
        'Student name',
        'Chest number',
        'Team',
        'Category A points',
        'Category B tie-breaking points',
        'Category C tie-breaking points',
        'Combined tie-breaking points',
        'First place',
        'Second place',
        'Third place'
      ],
      ...data.rows.map(r => [
        r.rank,
        r.name,
        r.chest_number ?? '—',
        r.team,
        r.a,
        r.b,
        r.c,
        r.tie_break,
        r.firsts,
        r.seconds,
        r.thirds
      ])
    ]

    const cell = (v: string | number) =>
      '"' +
      String(typeof v === 'string' && /^[\s]*[=+@-]/.test(v) ? "'" + v : v).replaceAll('"', '""') +
      '"'

    const header = isInternal
      ? 'INTERNAL INDIVIDUAL CHAMPIONSHIP STANDINGS (INCLUDES DRAFTS)'
      : 'OFFICIAL INDIVIDUAL CHAMPIONSHIP STANDINGS (PUBLISHED RESULTS ONLY)'

    const content = [[header], ...rows].map(r => r.map(cell).join(',')).join('\r\n')

    return new Response('\uFEFF' + content, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'Content-Disposition': `attachment; filename="individual-${mode}-leaderboard.csv"`
      }
    })
  } catch (e) {
    return new Response(e instanceof SportsError ? e.message : 'Leaderboard unavailable.', {
      status: e instanceof SportsError ? e.status : 500,
      headers: {'Cache-Control': 'private, no-store'}
    })
  }
}
